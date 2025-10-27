/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { Event, Emitter } from '../../../../base/common/event.js';
import { URI } from '../../../../base/common/uri.js';
import { IFileService, FileChangeType } from '../../../../platform/files/common/files.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { IAiEmbeddingVectorService } from '../../aiEmbeddingVector/common/aiEmbeddingVectorService.js';
import { ITreeSitterParserService } from '../../../../editor/common/services/treeSitterParserService.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Chunk, IndexingProgressUpdate, SearchResult } from './aiIndexTypes.js';
import { TreeSitterChunker } from './treeSitterChunking.js';
import { ChunkCache, FileMetadataCache } from './chunkCache.js';
import { IndexStorage, StoredChunk } from './indexStorage.js';
import { countTokens } from './tokenCount.js';
import { ThrottledDelayer } from '../../../../base/common/async.js';
import { IVectorDbService } from '../../vectorDb/common/vectorDbService.js';
import { RetrievalPipeline } from './retrievalPipeline.js';

export const IAiIndexService = createDecorator<IAiIndexService>('aiIndexService');

export interface IAiIndexService {
	readonly _serviceBrand: undefined;

	readonly onDidChangeIndexingStatus: Event<IndexingProgressUpdate>;

	indexWorkspace(): Promise<void>;
	reindexFile(filePath: string): Promise<void>;
	search(query: string, topK?: number): Promise<Chunk[]>;

	isIndexing(): boolean;
	getIndexingStatus(): IndexingProgressUpdate;
	pauseIndexing(): void;
	resumeIndexing(): void;

	// Additional methods for enhanced functionality
	getStorageStats(): Promise<{ totalChunks: number; totalFiles: number; storageSize: number }>;
	clearIndex(): Promise<void>;
	getFileChunks(filePath: string): Promise<Chunk[]>;
}

export class AiIndexService extends Disposable implements IAiIndexService {
	readonly _serviceBrand: undefined;

	private static readonly MAX_CHUNK_SIZE = 1500; // ~1.5k tokens
	private static readonly MIN_CHUNK_SIZE = 100;  // Minimum viable chunk size
	private static readonly SEARCH_TOP_K = 25;
	private static readonly OVERLAP_LINES = 3;     // Lines of overlap between chunks

	private readonly _onDidChangeIndexingStatus = this._register(new Emitter<IndexingProgressUpdate>());
	readonly onDidChangeIndexingStatus = this._onDidChangeIndexingStatus.event;

	private _isIndexing = false;
	private _isPaused = false;
	private _currentStatus: IndexingProgressUpdate = {
		progress: 0,
		desc: 'Ready',
		status: 'done'
	};

	private readonly _indexingDelayer = new ThrottledDelayer<void>(1000);
	private readonly _treeSitterChunker: TreeSitterChunker;
	private readonly _chunkCache: ChunkCache;
	private readonly _fileMetadataCache: FileMetadataCache;
	private readonly _storage: IndexStorage;
	private readonly _retrievalPipeline: RetrievalPipeline;

	constructor(
		@IFileService private readonly fileService: IFileService,
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@ILogService private readonly logService: ILogService,
		@IStorageService private readonly storageService: IStorageService,
		@IAiEmbeddingVectorService private readonly embeddingVectorService: IAiEmbeddingVectorService,
		@ITreeSitterParserService private readonly treeSitterService: ITreeSitterParserService,
		@IVectorDbService private readonly vectorDbService: IVectorDbService
	) {
		super();

		// Initialize components
		this._treeSitterChunker = new TreeSitterChunker(this.treeSitterService);
		this._chunkCache = new ChunkCache();
		this._fileMetadataCache = new FileMetadataCache();
		this._storage = new IndexStorage(this.storageService, this.logService);

		// Initialize retrieval pipeline with vector database
		this._retrievalPipeline = new RetrievalPipeline(
			{
				enableVectorSearch: true,
				enableFullTextSearch: false, // Disabled for now
				enableRecentFilesBoost: true,
				vectorSearchWeight: 0.7,
				recentFilesWeight: 0.3,
				maxTotalResults: 25
			},
			this.vectorDbService,
			this.embeddingVectorService,
			this.fileService,
			undefined as any, // IEditorService will be injected later
			this.logService
		);

		this._setupFileWatching();
		this._logInitialStats();
	}

	private async _logInitialStats(): Promise<void> {
		try {
			const stats = this._storage.getStats();
			this.logService.info(`[AiIndexService] Initialized with ${stats.totalChunks} chunks across ${stats.totalFiles} files`);
		} catch (error) {
			this.logService.warn('[AiIndexService] Failed to get initial stats:', error);
		}
	}

	private _setupFileWatching(): void {
		const workspaceFolders = this.workspaceContextService.getWorkspace().folders;

		for (const folder of workspaceFolders) {
			this._register(this.fileService.watch(folder.uri));
		}

		this._register(this.fileService.onDidFilesChange(e => {
			// Check if the event has changes and iterate through them
			if (e.contains) {
				// Use the contains method to check for specific changes
				const workspaceFolders = this.workspaceContextService.getWorkspace().folders;
				for (const folder of workspaceFolders) {
					if (e.contains(folder.uri, FileChangeType.UPDATED) || e.contains(folder.uri, FileChangeType.ADDED)) {
						// For now, trigger a broader reindex - this could be optimized
						this._indexingDelayer.trigger(() => this.indexWorkspace());
						break;
					}
				}
			}
		}));
	}


	private _updateStatus(status: IndexingProgressUpdate): void {
		this._currentStatus = status;
		this._onDidChangeIndexingStatus.fire(status);
	}

	private async _getFileHash(uri: URI): Promise<string> {
		try {
			const stat = await this.fileService.stat(uri);
			return `${stat.mtime}-${stat.size}`;
		} catch {
			return '';
		}
	}

	private _isIndexableFile(uri: URI): boolean {
		const path = uri.path;
		const extension = path.split('.').pop()?.toLowerCase();

		if (!extension) {
			return false;
		}

		// Skip binary and non-text files
		const textExtensions = [
			'ts', 'tsx', 'js', 'jsx', 'py', 'java', 'cpp', 'c', 'h', 'hpp',
			'cs', 'go', 'rs', 'php', 'rb', 'swift', 'kt', 'scala', 'sh',
			'sql', 'html', 'css', 'scss', 'less', 'json', 'yaml', 'yml',
			'xml', 'md', 'txt', 'toml', 'ini', 'cfg', 'conf', 'vue', 'svelte'
		];

		return textExtensions.includes(extension);
	}

	private async _shouldReindexFile(filepath: string): Promise<boolean> {
		const uri = URI.file(filepath);
		const currentHash = await this._getFileHash(uri);

		// Check cache first
		const cachedMetadata = this._fileMetadataCache.get(filepath);
		if (cachedMetadata && cachedMetadata.hash === currentHash) {
			return false;
		}

		// Check storage
		return this._storage.needsReindexing(filepath, currentHash);
	}

	async indexWorkspace(): Promise<void> {
		if (this._isIndexing) {
			return;
		}

		this._isIndexing = true;
		this._updateStatus({
			progress: 0,
			desc: 'Starting workspace indexing...',
			status: 'loading'
		});

		try {
			const workspaceFolders = this.workspaceContextService.getWorkspace().folders;
			const allFiles: URI[] = [];

			// Collect all indexable files
			for (const folder of workspaceFolders) {
				const files = await this._collectFiles(folder.uri);
				allFiles.push(...files);
			}

			this.logService.info(`[AiIndexService] Found ${allFiles.length} files to index`);

			let processed = 0;
			const total = allFiles.length;

			for (const fileUri of allFiles) {
				if (this._isPaused) {
					this._updateStatus({
						progress: processed / total,
						desc: 'Indexing paused',
						status: 'paused'
					});
					return;
				}

				try {
					const shouldReindex = await this._shouldReindexFile(fileUri.path);
					if (shouldReindex) {
						await this._indexFile(fileUri);
					}
				} catch (error) {
					this.logService.error(`[AiIndexService] Failed to index file ${fileUri.path}:`, error);
				}

				processed++;
				this._updateStatus({
					progress: processed / total,
					desc: `Indexing ${fileUri.path.split('/').pop()}...`,
					status: 'indexing'
				});
			}

			this._updateStatus({
				progress: 1,
				desc: `Indexing complete. Processed ${processed} files.`,
				status: 'done'
			});

		} catch (error) {
			this.logService.error('[AiIndexService] Workspace indexing failed:', error);
			this._updateStatus({
				progress: 0,
				desc: `Indexing failed: ${error}`,
				status: 'failed'
			});
		} finally {
			this._isIndexing = false;
		}
	}

	async reindexFile(filePath: string): Promise<void> {
		const uri = URI.file(filePath);

		if (!this._isIndexableFile(uri)) {
			return;
		}

		await this._indexFile(uri);
	}

	private async _indexFile(uri: URI): Promise<void> {
		try {
			const content = await this.fileService.readFile(uri);
			const contentStr = content.value.toString();

			if (contentStr.length === 0 || contentStr.length > 1000000) {
				// Skip empty files or files larger than 1MB
				return;
			}

			// Generate file hash for change detection
			const fileHash = await this._getFileHash(uri);

			// Chunk the document using Tree-sitter
			const chunkOptions = {
				maxChunkSize: AiIndexService.MAX_CHUNK_SIZE,
				overlapLines: AiIndexService.OVERLAP_LINES
			};

			const chunksWithoutId = await this._treeSitterChunker.chunkDocument(uri, contentStr, chunkOptions);

			// Filter out chunks that are too small
			const validChunks = chunksWithoutId.filter(chunk =>
				countTokens(chunk.content) >= AiIndexService.MIN_CHUNK_SIZE
			);

			if (validChunks.length === 0) {
				return;
			}

			// Convert to full chunks with IDs
			const chunks: Chunk[] = validChunks.map((chunk, index) => ({
				id: `${uri.toString()}-${index}`,
				filepath: uri.path,
				uri: uri,
				content: chunk.content,
				startLine: chunk.startLine,
				endLine: chunk.endLine,
				digest: fileHash,
				index
			}));

			// Generate embeddings in batches
			const chunksWithEmbeddings = await this._generateEmbeddings(chunks);

			// Convert to stored chunks
			const storedChunks: StoredChunk[] = chunksWithEmbeddings.map(chunk => ({
				id: chunk.id,
				filepath: chunk.filepath,
				content: chunk.content,
				startLine: chunk.startLine,
				endLine: chunk.endLine,
				embedding: chunk.embedding,
				digest: chunk.digest,
				index: chunk.index,
				lastModified: Date.now()
			}));

			// Store chunks
			await this._storage.storeChunks(uri.path, storedChunks);

			// Update cache
			this._fileMetadataCache.set(uri.path, fileHash, Date.now(), content.size);
			this._chunkCache.invalidateFile(uri.path);

			this.logService.debug(`[AiIndexService] Indexed ${chunks.length} chunks for file: ${uri.path}`);

		} catch (error) {
			this.logService.error(`[AiIndexService] Failed to index file ${uri.path}:`, error);
			throw error;
		}
	}

	private async _generateEmbeddings(chunks: Chunk[]): Promise<Chunk[]> {
		if (!this.embeddingVectorService.isEnabled()) {
			return chunks;
		}

		try {
			const contents = chunks.map(c => c.content);
			const embeddings = await this.embeddingVectorService.getEmbeddingVector(contents, CancellationToken.None);

			return chunks.map((chunk, index) => ({
				...chunk,
				embedding: embeddings[index] || []
			}));

		} catch (error) {
			this.logService.warn('[AiIndexService] Failed to generate embeddings:', error);
			return chunks;
		}
	}

	private async _collectFiles(folderUri: URI): Promise<URI[]> {
		const files: URI[] = [];

		try {
			const entries = await this.fileService.resolve(folderUri);
			if (!entries.children) {
				return files;
			}

			for (const entry of entries.children) {
				if (entry.isDirectory) {
					// Skip common directories that shouldn't be indexed
					const name = entry.name.toLowerCase();
					if (['node_modules', '.git', 'dist', 'build', 'out', '.next', 'coverage', '.vscode'].includes(name)) {
						continue;
					}

					const subFiles = await this._collectFiles(entry.resource);
					files.push(...subFiles);
				} else {
					if (this._isIndexableFile(entry.resource)) {
						files.push(entry.resource);
					}
				}
			}
		} catch (error) {
			this.logService.error(`[AiIndexService] Failed to collect files from ${folderUri.path}:`, error);
		}

		return files;
	}

	async search(query: string, topK: number = AiIndexService.SEARCH_TOP_K): Promise<Chunk[]> {
		// Check cache first
		const cachedResults = this._chunkCache.get(query, topK);
		if (cachedResults) {
			return cachedResults;
		}

		this.logService.debug(`[AiIndexService] 🚀 Using NEW multi-strategy retrieval for: ${query.substring(0, 50)}... (topK: ${topK})`);

		try {
			// Use the new retrieval pipeline for multi-strategy search
			const results = await this._retrievalPipeline.retrieve(query);

			// Limit to requested topK
			const limitedResults = results.slice(0, topK);

			// Cache the results
			this._chunkCache.set(query, topK, limitedResults);

			this.logService.debug(`[AiIndexService] ✅ Multi-strategy search found ${limitedResults.length} results`);
			return limitedResults;

		} catch (error) {
			this.logService.error('[AiIndexService] Multi-strategy search failed, falling back to legacy search:', error);

			// Fallback to legacy search if new pipeline fails
			return this._legacySearch(query, topK);
		}
	}

	/**
	 * Legacy search method as fallback
	 */
	private async _legacySearch(query: string, topK: number): Promise<Chunk[]> {
		try {
			// Load all chunks from storage
			const storedChunks = await this._storage.loadAllChunks();

			if (storedChunks.length === 0) {
				return [];
			}

			// Get query embedding if available
			let queryEmbedding: number[] = [];
			if (this.embeddingVectorService.isEnabled()) {
				const embeddings = await this.embeddingVectorService.getEmbeddingVector([query], CancellationToken.None);
				queryEmbedding = embeddings[0] || [];
			}

			const results: SearchResult[] = [];

			for (const storedChunk of storedChunks) {
				const chunk: Chunk = {
					id: storedChunk.id,
					filepath: storedChunk.filepath,
					uri: URI.file(storedChunk.filepath),
					content: storedChunk.content,
					startLine: storedChunk.startLine,
					endLine: storedChunk.endLine,
					embedding: storedChunk.embedding,
					digest: storedChunk.digest,
					index: storedChunk.index
				};

				let score = 0;

				// Text-based similarity (always available)
				const textScore = this._calculateTextSimilarity(query.toLowerCase(), chunk.content.toLowerCase());
				score += textScore * 0.3;

				// Embedding-based similarity (if available)
				if (queryEmbedding.length > 0 && chunk.embedding && chunk.embedding.length > 0) {
					const embeddingScore = this._calculateCosineSimilarity(queryEmbedding, chunk.embedding);
					score += embeddingScore * 0.7;
				}

				if (score > 0) {
					results.push({ chunk, score });
				}
			}

			// Sort by score and return top K
			results.sort((a, b) => b.score - a.score);
			const topResults = results.slice(0, topK).map(r => r.chunk);

			this.logService.debug(`[AiIndexService] Legacy search found ${topResults.length} results`);
			return topResults;

		} catch (error) {
			this.logService.error('[AiIndexService] Legacy search failed:', error);
			return [];
		}
	}

	private _calculateTextSimilarity(query: string, content: string): number {
		const queryWords = query.split(/\s+/).filter(w => w.length > 2);
		if (queryWords.length === 0) {
			return 0;
		}

		let matches = 0;
		for (const word of queryWords) {
			if (content.includes(word)) {
				matches++;
			}
		}

		return matches / queryWords.length;
	}

	private _calculateCosineSimilarity(a: number[], b: number[]): number {
		if (a.length !== b.length) {
			return 0;
		}

		let dotProduct = 0;
		let normA = 0;
		let normB = 0;

		for (let i = 0; i < a.length; i++) {
			dotProduct += a[i] * b[i];
			normA += a[i] * a[i];
			normB += b[i] * b[i];
		}

		if (normA === 0 || normB === 0) {
			return 0;
		}

		return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
	}

	async getFileChunks(filePath: string): Promise<Chunk[]> {
		try {
			const storedChunks = await this._storage.loadChunksForFile(filePath);

			return storedChunks.map(storedChunk => ({
				id: storedChunk.id,
				filepath: storedChunk.filepath,
				uri: URI.file(storedChunk.filepath),
				content: storedChunk.content,
				startLine: storedChunk.startLine,
				endLine: storedChunk.endLine,
				embedding: storedChunk.embedding,
				digest: storedChunk.digest,
				index: storedChunk.index
			}));

		} catch (error) {
			this.logService.error(`[AiIndexService] Failed to get chunks for file ${filePath}:`, error);
			return [];
		}
	}

	async getStorageStats(): Promise<{ totalChunks: number; totalFiles: number; storageSize: number }> {
		const stats = this._storage.getStats();
		return {
			totalChunks: stats.totalChunks,
			totalFiles: stats.totalFiles,
			storageSize: stats.storageSize
		};
	}

	async clearIndex(): Promise<void> {
		try {
			await this._storage.clearAll();
			this._chunkCache.clear();
			this._fileMetadataCache.clear();

			this.logService.info('[AiIndexService] Index cleared successfully');
		} catch (error) {
			this.logService.error('[AiIndexService] Failed to clear index:', error);
			throw error;
		}
	}

	isIndexing(): boolean {
		return this._isIndexing;
	}

	getIndexingStatus(): IndexingProgressUpdate {
		return this._currentStatus;
	}

	pauseIndexing(): void {
		this._isPaused = true;
		if (this._isIndexing) {
			this._updateStatus({
				...this._currentStatus,
				desc: 'Indexing paused',
				status: 'paused'
			});
		}
	}

	resumeIndexing(): void {
		this._isPaused = false;
		if (this._isIndexing) {
			this._updateStatus({
				...this._currentStatus,
				desc: 'Resuming indexing...',
				status: 'indexing'
			});
		}
	}
}

registerSingleton(IAiIndexService, AiIndexService, InstantiationType.Delayed);
