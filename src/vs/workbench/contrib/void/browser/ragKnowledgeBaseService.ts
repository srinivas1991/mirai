/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Glass Devtools, Inc. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { IWorkspaceContextService, IWorkspaceFoldersChangeEvent } from '../../../../platform/workspace/common/workspace.js';
import { IFileService, FileChangeType } from '../../../../platform/files/common/files.js';
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { URI } from '../../../../base/common/uri.js';
import { ThrottledDelayer } from '../../../../base/common/async.js';
import { IGlobalAuthService } from '../common/globalAuthService.js';
import { IMainProcessService } from '../../../../platform/ipc/common/mainProcessService.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';

export const IRAGKnowledgeBaseService = createDecorator<IRAGKnowledgeBaseService>('ragKnowledgeBaseService');

export interface IRAGKnowledgeBaseService {
	readonly _serviceBrand: undefined;
	getKnowledgeBaseForWorkspace(workspaceUri: URI): Promise<string | null>;
	getAllKnowledgeBases(): Promise<Array<{ id: string, name: string, path: string }>>;
}

interface KnowledgeBaseMapping {
	workspaceUri: string;
	knowledgeBaseId: string;
	name: string;
}

export class RAGKnowledgeBaseService extends Disposable implements IRAGKnowledgeBaseService {
	readonly _serviceBrand: undefined;

	private readonly _knowledgeBases = new Map<string, KnowledgeBaseMapping>();
	private readonly _indexingDelayer: ThrottledDelayer<void>;
	private _backendEndpoint: string = 'http://localhost:5173';
	private _channel: any;

	constructor(
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@IFileService private readonly fileService: IFileService,
		@IGlobalAuthService private readonly globalAuthService: IGlobalAuthService,
		@IMainProcessService mainProcessService: IMainProcessService,
		@IStorageService private readonly storageService: IStorageService
	) {
		super();

		this._channel = mainProcessService.getChannel('void-channel-llmMessage');
		this._indexingDelayer = new ThrottledDelayer<void>(2000); // 2 second delay for batching changes

		// Initialize existing workspaces
		this._initialize();

		// Watch for workspace folder changes
		this._register(this.workspaceContextService.onDidChangeWorkspaceFolders(e => this._onDidChangeWorkspaceFolders(e)));

		// Watch for file changes in workspaces
		this._setupFileWatching();
	}

	private async _initialize(): Promise<void> {
		console.log('🔧 [RAG KB Service] Initializing...');

		// Load persisted mappings from storage
		const persistedMappings = this.storageService.get('ragKnowledgeBaseMappings', StorageScope.WORKSPACE, '{}');
		try {
			const mappings = JSON.parse(persistedMappings) as Record<string, KnowledgeBaseMapping>;
			for (const [key, value] of Object.entries(mappings)) {
				this._knowledgeBases.set(key, value);
			}
			console.log(`📂 [RAG KB Service] Loaded ${Object.keys(mappings).length} persisted KB mappings`);
		} catch (error) {
			console.error('❌ [RAG KB Service] Failed to load persisted mappings:', error);
		}

		const folders = this.workspaceContextService.getWorkspace().folders;

		for (const folder of folders) {
			// Only create if not already in persisted mappings
			if (!this._knowledgeBases.has(folder.uri.toString())) {
				await this._createKnowledgeBaseForWorkspace(folder.uri, folder.name);
			} else {
				console.log(`✅ [RAG KB Service] Using persisted KB for workspace "${folder.name}"`);
			}
		}

		console.log(`✅ [RAG KB Service] Initialized with ${folders.length} workspace(s)`);
	}

	private async _onDidChangeWorkspaceFolders(event: IWorkspaceFoldersChangeEvent): Promise<void> {
		console.log('📂 [RAG KB Service] Workspace folders changed', {
			added: event.added.length,
			removed: event.removed.length
		});

		// Handle removed workspaces
		for (const removed of event.removed) {
			await this._deleteKnowledgeBaseForWorkspace(removed.uri);
		}

		// Handle added workspaces
		for (const added of event.added) {
			await this._createKnowledgeBaseForWorkspace(added.uri, added.name);
		}
	}

	private _setupFileWatching(): void {
		const workspaceFolders = this.workspaceContextService.getWorkspace().folders;

		for (const folder of workspaceFolders) {
			this._register(this.fileService.watch(folder.uri, { recursive: true, excludes: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/out/**', '**/build/**'] }));
		}

		this._register(this.fileService.onDidFilesChange(e => {
			const workspaceFolders = this.workspaceContextService.getWorkspace().folders;

			for (const folder of workspaceFolders) {
				// Check if any files in this workspace changed
				if (e.contains(folder.uri, FileChangeType.UPDATED) ||
					e.contains(folder.uri, FileChangeType.ADDED) ||
					e.contains(folder.uri, FileChangeType.DELETED)) {

					console.log('📝 [RAG KB Service] File change detected in workspace:', folder.name);

					// Throttle updates - wait for multiple changes before indexing
					this._indexingDelayer.trigger(() => this._updateKnowledgeBaseForWorkspace(folder.uri, e));
					break;
				}
			}
		}));
	}

	private async _createKnowledgeBaseForWorkspace(workspaceUri: URI, workspaceName: string): Promise<void> {
		const miraiToken = this.globalAuthService.getMiraiToken();
		if (!miraiToken) {
			console.warn('⚠️ [RAG KB Service] No Mirai token available, skipping KB creation');
			return;
		}

		try {
			console.log('🆕 [RAG KB Service] Creating knowledge base for workspace:', workspaceName);

			// Route through main process to avoid CSP
			const result = await this._channel.call('ragKBCreate', {
				name: workspaceName,
				description: `Knowledge base for workspace: ${workspaceUri.fsPath}`,
				backendEndpoint: this._backendEndpoint,
				miraiToken
			});

			if (!result || !result.knowledgeBaseId) {
				throw new Error('Failed to create knowledge base');
			}

			const knowledgeBaseId = result.knowledgeBaseId;

			// Store mapping
			this._knowledgeBases.set(workspaceUri.toString(), {
				workspaceUri: workspaceUri.toString(),
				knowledgeBaseId,
				name: workspaceName
			});

			// Persist to storage
			this._persistMappings();

			console.log(`✅ [RAG KB Service] Created KB "${knowledgeBaseId}" for workspace "${workspaceName}"`);

			// Start indexing workspace files
			await this._indexWorkspace(workspaceUri, knowledgeBaseId);

		} catch (error) {
			console.error('❌ [RAG KB Service] Failed to create knowledge base:', error);
		}
	}

	private async _deleteKnowledgeBaseForWorkspace(workspaceUri: URI): Promise<void> {
		const miraiToken = this.globalAuthService.getMiraiToken();
		if (!miraiToken) {
			console.warn('⚠️ [RAG KB Service] No Mirai token available, skipping KB deletion');
			return;
		}

		const mapping = this._knowledgeBases.get(workspaceUri.toString());
		if (!mapping) {
			return;
		}

		try {
			console.log('🗑️ [RAG KB Service] Deleting knowledge base for workspace:', mapping.name);

			// Route through main process
			await this._channel.call('ragKBDelete', {
				knowledgeBaseId: mapping.knowledgeBaseId,
				backendEndpoint: this._backendEndpoint,
				miraiToken
			});

			this._knowledgeBases.delete(workspaceUri.toString());

			// Persist to storage
			this._persistMappings();

			console.log(`✅ [RAG KB Service] Deleted KB "${mapping.knowledgeBaseId}"`);

		} catch (error) {
			console.error('❌ [RAG KB Service] Failed to delete knowledge base:', error);
		}
	}

	private async _indexWorkspace(workspaceUri: URI, knowledgeBaseId: string): Promise<void> {
		const miraiToken = this.globalAuthService.getMiraiToken();
		if (!miraiToken) {
			return;
		}

		try {
			console.log('📚 [RAG KB Service] Starting workspace indexing:', workspaceUri.fsPath);

			// Route through main process
			const result = await this._channel.call('ragKBIndex', {
				knowledgeBaseId,
				workspacePath: workspaceUri.fsPath,
				filePatterns: [
					'**/*.ts', '**/*.js', '**/*.tsx', '**/*.jsx',  // JavaScript/TypeScript
					'**/*.py',  // Python
					'**/*.go',  // Golang
					'**/*.java', '**/*.kt', '**/*.scala',  // JVM languages
					'**/*.c', '**/*.cpp', '**/*.h', '**/*.hpp',  // C/C++
					'**/*.rs',  // Rust
					'**/*.rb',  // Ruby
					'**/*.php',  // PHP
					'**/*.cs',  // C#
					'**/*.swift',  // Swift
					'**/*.md', '**/*.txt', '**/*.json', '**/*.yaml', '**/*.yml', '**/*.toml',  // Config/Docs
				],
				excludePatterns: [
					'**/node_modules/**', '**/.git/**', '**/dist/**', '**/out/**',
					'**/build/**', '**/.next/**', '**/.vscode/**', '**/target/**',
					'**/vendor/**', '**/.idea/**', '**/__pycache__/**', '**/*.pyc',
					'**/bin/**', '**/obj/**', '**/.gradle/**', '**/.mvn/**'
				],
				backendEndpoint: this._backendEndpoint,
				miraiToken
			});

			console.log(`✅ [RAG KB Service] Indexed ${result?.filesIndexed || 0} files in workspace`);

		} catch (error) {
			console.error('❌ [RAG KB Service] Failed to index workspace:', error);
		}
	}

	private async _updateKnowledgeBaseForWorkspace(workspaceUri: URI, fileChangeEvent: any): Promise<void> {
		const miraiToken = this.globalAuthService.getMiraiToken();
		if (!miraiToken) {
			return;
		}

		const mapping = this._knowledgeBases.get(workspaceUri.toString());
		if (!mapping) {
			return;
		}

		try {
			console.log('🔄 [RAG KB Service] Updating knowledge base for workspace changes');

			// For now, we'll do a full re-index. This can be optimized later to incremental updates
			await this._indexWorkspace(workspaceUri, mapping.knowledgeBaseId);

		} catch (error) {
			console.error('❌ [RAG KB Service] Failed to update knowledge base:', error);
		}
	}

	async getKnowledgeBaseForWorkspace(workspaceUri: URI): Promise<string | null> {
		const mapping = this._knowledgeBases.get(workspaceUri.toString());
		return mapping?.knowledgeBaseId || null;
	}

	async getAllKnowledgeBases(): Promise<Array<{ id: string, name: string, path: string }>> {
		return Array.from(this._knowledgeBases.values()).map(kb => ({
			id: kb.knowledgeBaseId,
			name: kb.name,
			path: kb.workspaceUri
		}));
	}

	private _persistMappings(): void {
		const mappings: Record<string, KnowledgeBaseMapping> = {};
		for (const [key, value] of this._knowledgeBases.entries()) {
			mappings[key] = value;
		}
		this.storageService.store('ragKnowledgeBaseMappings', JSON.stringify(mappings), StorageScope.WORKSPACE, StorageTarget.MACHINE);
		console.log(`💾 [RAG KB Service] Persisted ${Object.keys(mappings).length} KB mappings`);
	}
}

registerSingleton(IRAGKnowledgeBaseService, RAGKnowledgeBaseService, InstantiationType.Eager);

