/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { ITextModel } from '../../../../editor/common/model.js';
import { Range } from '../../../../editor/common/core/range.js';
import { IAiIndexService } from '../../aiIndex/common/aiIndexService.js';
import { Chunk } from '../../aiIndex/common/aiIndexTypes.js';
import {
	AICompletion,
	StreamingCompletion,
	ChatMessage,
	PromptContext
} from './aiEngineTypes.js';
import { PromptTemplateEngine } from './promptTemplates.js';

export const IAiEngineService = createDecorator<IAiEngineService>('aiEngineService');

export interface IAiEngineService {
	readonly _serviceBrand: undefined;

	buildPrompt(userInput: string, selectionContext?: Chunk[]): Promise<string>;
	completePrompt(prompt: string, options?: { relevantTools?: any }): Promise<AICompletion>;
	streamCompletePrompt(prompt: string, options?: { relevantTools?: any }): Promise<StreamingCompletion>;

	chat(messages: ChatMessage[], options?: { relevantTools?: any }): Promise<AICompletion>;
	streamChat(messages: ChatMessage[], options?: { relevantTools?: any }): Promise<StreamingCompletion>;

	buildContextualPrompt(userInput: string, contextChunks?: Chunk[], messageHistory?: any[]): Promise<string>;
	buildContextualPromptWithOptions(userInput: string, options?: {
		includeSelection?: boolean;
		includeCurrentFile?: boolean;
		maxContextChunks?: number;
	}): Promise<string>;

	/**
	 * Enhanced completion with dynamic tool selection
	 */
	completePromptWithTools(prompt: string, context?: any): Promise<AICompletion>;

	/**
	 * Enhanced streaming with dynamic tool selection
	 */
	streamCompletePromptWithTools(prompt: string, context?: any): Promise<StreamingCompletion>;
}

export class AiEngineService extends Disposable implements IAiEngineService {
	readonly _serviceBrand: undefined;

	private static readonly DEFAULT_MAX_CONTEXT_CHUNKS = 10;
	private static readonly MAX_CONTEXT_LENGTH = 8000; // tokens

	constructor(
		@ILogService protected readonly logService: ILogService,
		@IWorkspaceContextService protected readonly workspaceContextService: IWorkspaceContextService,
		@IEditorService protected readonly editorService: IEditorService,
		@IAiIndexService protected readonly aiIndexService: IAiIndexService
	) {
		super();
	}

	async buildPrompt(userInput: string, selectionContext?: Chunk[]): Promise<string> {
		let relevantChunks: Chunk[] = [];
		let currentFile: PromptContext['currentFile'] | undefined;
		let workspaceInfo: PromptContext['workspaceInfo'] | undefined;

		// Get relevant chunks from the index
		try {
			relevantChunks = await this.aiIndexService.search(userInput, AiEngineService.DEFAULT_MAX_CONTEXT_CHUNKS);
		} catch (error) {
			this.logService.warn('[AiEngineService] Failed to get relevant chunks:', error);
		}

		// Add current file context if available
		const activeEditor = this.editorService.activeTextEditorControl;
		if (activeEditor && 'getModel' in activeEditor) {
			const model = activeEditor.getModel() as ITextModel;
			if (model) {
				currentFile = {
					path: model.uri.path,
					content: model.getValue(),
					language: model.getLanguageId()
				};
			}
		}

		// Add workspace info
		const workspace = this.workspaceContextService.getWorkspace();
		if (workspace) {
			// Get proper workspace name from configuration file or use folder name
			let workspaceName = 'Workspace';
			if (workspace.configuration) {
				// Extract workspace name from .code-workspace file
				const configPath = workspace.configuration.fsPath;
				const fileName = configPath.split('/').pop() || '';
				if (fileName.endsWith('.code-workspace')) {
					workspaceName = fileName.replace('.code-workspace', '');
				} else {
					workspaceName = fileName;
				}
			} else if (workspace.folders.length > 0) {
				// Use first folder name if no workspace file
				workspaceName = workspace.folders[0].name || workspace.folders[0].uri.path.split('/').pop() || 'Workspace';
			}

			workspaceInfo = {
				name: workspaceName,
				folders: workspace.folders.map(f => f.uri.path)
			};
		}

		const context: PromptContext = {
			userInput,
			selectedCode: selectionContext,
			relevantChunks,
			currentFile,
			workspaceInfo
		};

		return PromptTemplateEngine.buildCodeContextPrompt(context);
	}

	async buildContextualPrompt(userInput: string, contextChunks?: Chunk[], messageHistory?: any[]): Promise<string> {
		// Instead of using CODE_CONTEXT_TEMPLATE (which creates a complete prompt),
		// just format the context chunks and append them to the user input
		// The optimized system message will handle explaining that this is AI-selected context

		if (!contextChunks || contextChunks.length === 0) {
			return userInput;
		}

		let contextSection = '\n\n## AI-Selected Relevant Code Context\n\n';

		for (const chunk of contextChunks) {
			const filename = chunk.filepath.split('/').pop() || chunk.filepath;
			contextSection += `### ${filename} (lines ${chunk.startLine + 1}-${chunk.endLine + 1})\n`;
			contextSection += `*${chunk.filepath}*\n\n`;
			contextSection += '```\n';
			contextSection += chunk.content;
			contextSection += '\n```\n\n';
		}

		return userInput + contextSection;
	}

	async buildContextualPromptWithOptions(userInput: string, options: {
		includeSelection?: boolean;
		includeCurrentFile?: boolean;
		maxContextChunks?: number;
	} = {}): Promise<string> {
		const {
			includeSelection = true,
			includeCurrentFile = true,
			maxContextChunks = AiEngineService.DEFAULT_MAX_CONTEXT_CHUNKS
		} = options;

		let selectedCode: Chunk[] | undefined;
		let relevantChunks: Chunk[] | undefined;
		let currentFile: PromptContext['currentFile'] | undefined;

		// Get selection context if requested
		if (includeSelection) {
			const selectionChunks = await this._getSelectionChunks();
			if (selectionChunks.length > 0) {
				selectedCode = selectionChunks;
			}
		}

		// Get relevant chunks from index
		try {
			const chunks = await this.aiIndexService.search(userInput, maxContextChunks);

			// Filter out chunks that are already in selection to avoid duplication
			const filteredChunks = chunks.filter(chunk => {
				return !selectedCode?.some(selected => selected.id === chunk.id);
			});

			relevantChunks = this._limitContextByTokens(filteredChunks);
		} catch (error) {
			this.logService.warn('[AiEngineService] Failed to get relevant chunks:', error);
		}

		// Add current file if requested and not already in context
		if (includeCurrentFile) {
			const fileContext = await this._getCurrentFileContext();
			if (fileContext && !this._isFileInContext(fileContext.path, { userInput, selectedCode, relevantChunks })) {
				currentFile = fileContext;
			}
		}

		const context: PromptContext = {
			userInput,
			selectedCode,
			relevantChunks,
			currentFile
		};

		return PromptTemplateEngine.buildCodeContextPrompt(context);
	}

	async completePrompt(prompt: string, options?: { relevantTools?: any }): Promise<AICompletion> {
		// Abstract method - to be implemented by browser-specific service
		throw new Error('completePrompt must be implemented by concrete service');
	}

	async streamCompletePrompt(prompt: string, options?: { relevantTools?: any }): Promise<StreamingCompletion> {
		// Abstract method - to be implemented by browser-specific service
		throw new Error('streamCompletePrompt must be implemented by concrete service');
	}

	async chat(messages: ChatMessage[], options?: { relevantTools?: any }): Promise<AICompletion> {
		const prompt = PromptTemplateEngine.buildChatPrompt(messages);
		return this.completePrompt(prompt, options);
	}

	async streamChat(messages: ChatMessage[], options?: { relevantTools?: any }): Promise<StreamingCompletion> {
		const prompt = PromptTemplateEngine.buildChatPrompt(messages);
		return this.streamCompletePrompt(prompt, options);
	}

	private async _getSelectionChunks(): Promise<Chunk[]> {
		const activeEditor = this.editorService.activeTextEditorControl;
		if (!activeEditor || !('getModel' in activeEditor) || !('getSelection' in activeEditor)) {
			return [];
		}

		const model = activeEditor.getModel() as ITextModel;
		const selection = (activeEditor as any).getSelection() as Range;

		if (!model || !selection || selection.isEmpty()) {
			return [];
		}

		const selectedText = model.getValueInRange(selection);
		if (!selectedText.trim()) {
			return [];
		}

		// Create a chunk from the selection
		const chunk: Chunk = {
			id: `selection-${model.uri.toString()}-${selection.startLineNumber}-${selection.endLineNumber}`,
			filepath: model.uri.path,
			uri: model.uri,
			content: selectedText,
			startLine: selection.startLineNumber - 1, // Convert to 0-based
			endLine: selection.endLineNumber - 1,
			digest: '',
			index: 0
		};

		return [chunk];
	}

	private async _getCurrentFileContext(): Promise<PromptContext['currentFile'] | undefined> {
		const activeEditor = this.editorService.activeTextEditorControl;
		if (!activeEditor || !('getModel' in activeEditor)) {
			return undefined;
		}

		const model = activeEditor.getModel() as ITextModel;
		if (!model) {
			return undefined;
		}

		return {
			path: model.uri.path,
			content: model.getValue(),
			language: model.getLanguageId()
		};
	}

	private _isFileInContext(filePath: string, context: PromptContext): boolean {
		// Check if file is already represented in selected code or relevant chunks
		const allChunks = [
			...(context.selectedCode || []),
			...(context.relevantChunks || [])
		];

		return allChunks.some(chunk => chunk.filepath === filePath);
	}

	private _limitContextByTokens(chunks: Chunk[]): Chunk[] {
		let totalTokens = 0;
		const result: Chunk[] = [];

		for (const chunk of chunks) {
			// Rough token estimation: ~4 characters per token
			const chunkTokens = chunk.content.length / 4;

			if (totalTokens + chunkTokens > AiEngineService.MAX_CONTEXT_LENGTH) {
				break;
			}

			result.push(chunk);
			totalTokens += chunkTokens;
		}

		return result;
	}

	async completePromptWithTools(prompt: string, context?: any): Promise<AICompletion> {
		console.log('🧠 [AI Engine] Enhanced completion with dynamic tool selection');

		// For now, just pass through to regular completion
		// The actual tool selection will be handled by the browser implementation
		return this.completePrompt(prompt, { relevantTools: context });
	}

	async streamCompletePromptWithTools(prompt: string, context?: any): Promise<StreamingCompletion> {
		console.log('🧠 [AI Engine] Enhanced streaming with dynamic tool selection');

		// For now, just pass through to regular streaming
		// The actual tool selection will be handled by the browser implementation
		return this.streamCompletePrompt(prompt, { relevantTools: context });
	}
}

registerSingleton(IAiEngineService, AiEngineService, InstantiationType.Delayed);
