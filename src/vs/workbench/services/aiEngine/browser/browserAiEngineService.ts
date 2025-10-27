/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AiEngineService } from '../common/aiEngineService.js';
import { IAiToolRegistryService } from '../../aiTools/common/aiToolRegistryService.js';
import { CompactToolPayload, ToolSelectionContext } from '../../aiTools/common/aiToolTypes.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IAiIndexService } from '../../aiIndex/common/aiIndexService.js';
import { ILLMMessageService } from '../../../contrib/void/common/sendLLMMessageService.js';
import { IVoidSettingsService } from '../../../contrib/void/common/voidSettingsService.js';
import { AICompletion, StreamingCompletion } from '../common/aiEngineTypes.js';

/**
 * Browser-specific extension of AiEngineService with tool selection capabilities
 */
export class BrowserAiEngineService extends AiEngineService {

	constructor(
		@ILogService logService: ILogService,
		@IWorkspaceContextService workspaceContextService: IWorkspaceContextService,
		@IEditorService editorService: IEditorService,
		@IAiIndexService aiIndexService: IAiIndexService,
		@ILLMMessageService private readonly llmMessageService: ILLMMessageService,
		@IVoidSettingsService private readonly voidSettingsService: IVoidSettingsService,
		@IAiToolRegistryService private readonly aiToolRegistryService: IAiToolRegistryService
	) {
		super(logService, workspaceContextService, editorService, aiIndexService);
	}

	override async completePrompt(prompt: string, options?: { relevantTools?: any }): Promise<AICompletion> {
		console.log('🧠 [Browser AI Engine] Making LLM call via Browser AI Engine Service');
		console.log('📝 [Browser AI Engine] Prompt length:', prompt.length, 'characters');

		if (options?.relevantTools) {
			console.log('🔧 [Browser AI Engine] Using', options.relevantTools.activeTools.length, 'selected tools');
			console.log('🔧 [Browser AI Engine] Tool selection confidence:', options.relevantTools.selectionMetadata.confidence);
		}

		// Get the current model selection from Void settings
		const modelSelection = this.voidSettingsService.state.modelSelectionOfFeature['Chat'];
		if (!modelSelection) {
			throw new Error('No model selected for Chat feature. Please configure a model in settings.');
		}

		const modelSelectionOptions = this.voidSettingsService.state.optionsOfModelSelection['Chat'][modelSelection.providerName]?.[modelSelection.modelName] || {};
		const overridesOfModel = this.voidSettingsService.state.overridesOfModel;

		console.log('🎯 [Browser AI Engine] Using model:', modelSelection.providerName, '/', modelSelection.modelName);

		return new Promise((resolve, reject) => {
			let fullResponse = '';

			// Build the message payload with optional tool information
			const messagePayload: any = {
				messagesType: 'chatMessages',
				messages: [{ role: 'user' as const, content: prompt }],
				onText: (params: any) => {
					fullResponse += params.fullText;
				},
				onFinalMessage: (params: any) => {
					resolve({
						content: fullResponse,
						model: `${modelSelection.providerName}/${modelSelection.modelName}`,
						usage: params.tokenUsage ? {
							promptTokens: params.tokenUsage.prompt_tokens || 0,
							completionTokens: params.tokenUsage.completion_tokens || 0,
							totalTokens: params.tokenUsage.total_tokens || 0
						} : undefined
					});
				},
				onError: (params: any) => {
					reject(new Error(params.message));
				},
				onAbort: () => {
					reject(new Error('Request aborted'));
				},
				logging: {
					loggingName: 'browserAiEngine.completePrompt'
				},
				modelSelection: modelSelection,
				modelSelectionOptions: modelSelectionOptions,
				overridesOfModel: overridesOfModel
			};

			// Add tool information if available
			if (options?.relevantTools) {
				messagePayload.relevantTools = options.relevantTools;
				messagePayload.logging.loggingName = 'browserAiEngine.completePromptWithTools';
			}

			const requestId = this.llmMessageService.sendLLMMessage(messagePayload);

			if (!requestId) {
				reject(new Error('Failed to send LLM message'));
			}
		});
	}

	override async streamCompletePrompt(prompt: string, options?: { relevantTools?: any }): Promise<StreamingCompletion> {
		// Get the current model selection from Void settings
		const modelSelection = this.voidSettingsService.state.modelSelectionOfFeature['Chat'];
		if (!modelSelection) {
			throw new Error('No model selected for Chat feature. Please configure a model in settings.');
		}

		const modelSelectionOptions = this.voidSettingsService.state.optionsOfModelSelection['Chat'][modelSelection.providerName]?.[modelSelection.modelName] || {};
		const overridesOfModel = this.voidSettingsService.state.overridesOfModel;

		return new Promise((resolve, reject) => {
			let streamController: ReadableStreamDefaultController<string>;

			const stream = new ReadableStream<string>({
				start(controller) {
					streamController = controller;
				}
			});

			// Build the message payload with optional tool information
			const messagePayload: any = {
				messagesType: 'chatMessages',
				messages: [{ role: 'user' as const, content: prompt }],
				onText: (params: any) => {
					streamController.enqueue(params.fullText);
				},
				onFinalMessage: (params: any) => {
					streamController.close();
				},
				onError: (params: any) => {
					streamController.error(new Error(params.message));
				},
				onAbort: () => {
					streamController.error(new Error('Request aborted'));
				},
				logging: {
					loggingName: 'browserAiEngine.streamCompletePrompt'
				},
				modelSelection: modelSelection,
				modelSelectionOptions: modelSelectionOptions,
				overridesOfModel: overridesOfModel
			};

			// Add tool information if available
			if (options?.relevantTools) {
				messagePayload.relevantTools = options.relevantTools;
				messagePayload.logging.loggingName = 'browserAiEngine.streamCompletePromptWithTools';
			}

			const requestId = this.llmMessageService.sendLLMMessage(messagePayload);

			if (!requestId) {
				reject(new Error('Failed to send LLM message'));
				return;
			}

			resolve({
				stream: stream as any, // Type assertion for compatibility
				model: undefined // Model info comes with the final message
			});
		});
	}

	override async completePromptWithTools(prompt: string, context?: ToolSelectionContext): Promise<AICompletion> {
		console.log('🧠 [Browser AI Engine] Enhanced completion with dynamic tool selection');

		// Build tool selection context
		const toolContext: ToolSelectionContext = {
			userPrompt: prompt,
			workspaceContext: await this._getWorkspaceContext(),
			maxTools: 5,
			...context
		};

		// Get relevant tools
		const toolSelection = await this.aiToolRegistryService.getRelevantTools(toolContext);

		console.log(`🔧 [Browser AI Engine] Selected ${toolSelection.selectedTools.length} tools (confidence: ${toolSelection.confidence.toFixed(2)})`);
		console.log(`🔧 [Browser AI Engine] Selection reason: ${toolSelection.selectionReason}`);

		// Build compact tool payload
		const toolPayload: CompactToolPayload = {
			activeTools: toolSelection.selectedTools,
			lazyToolRefs: toolSelection.selectedTools
				.filter(tool => tool.mcpRef || tool.schemaPath)
				.map(tool => ({
					toolId: tool.id,
					mcpServerName: tool.mcpRef,
					schemaPath: tool.schemaPath
				})),
			selectionMetadata: {
				confidence: toolSelection.confidence,
				selectionReason: toolSelection.selectionReason,
				totalAvailableTools: this.aiToolRegistryService.getAllTools().length
			}
		};

		// Call enhanced completion
		return this.completePrompt(prompt, { relevantTools: toolPayload });
	}

	override async streamCompletePromptWithTools(prompt: string, context?: ToolSelectionContext): Promise<StreamingCompletion> {
		console.log('🧠 [Browser AI Engine] Enhanced streaming with dynamic tool selection');

		// Build tool selection context
		const toolContext: ToolSelectionContext = {
			userPrompt: prompt,
			workspaceContext: await this._getWorkspaceContext(),
			maxTools: 5,
			...context
		};

		// Get relevant tools
		const toolSelection = await this.aiToolRegistryService.getRelevantTools(toolContext);

		console.log(`🔧 [Browser AI Engine] Selected ${toolSelection.selectedTools.length} tools for streaming (confidence: ${toolSelection.confidence.toFixed(2)})`);

		// Build compact tool payload
		const toolPayload: CompactToolPayload = {
			activeTools: toolSelection.selectedTools,
			lazyToolRefs: toolSelection.selectedTools
				.filter(tool => tool.mcpRef || tool.schemaPath)
				.map(tool => ({
					toolId: tool.id,
					mcpServerName: tool.mcpRef,
					schemaPath: tool.schemaPath
				})),
			selectionMetadata: {
				confidence: toolSelection.confidence,
				selectionReason: toolSelection.selectionReason,
				totalAvailableTools: this.aiToolRegistryService.getAllTools().length
			}
		};

		// Call enhanced streaming
		return this.streamCompletePrompt(prompt, { relevantTools: toolPayload });
	}

	private async _getWorkspaceContext() {
		const workspace = this.workspaceContextService.getWorkspace();
		const activeEditor = this.editorService.activeTextEditorControl;

		let openFiles: string[] = [];
		let activeFile: string | undefined;
		let projectType: string | undefined;

		// Get open files (simplified approach)
		openFiles = []; // TODO: Implement proper open files detection

		// Get active file
		if (activeEditor && 'getModel' in activeEditor) {
			const model = (activeEditor as any).getModel();
			if (model) {
				activeFile = model.uri.path;
			}
		}

		// Detect project type
		if (workspace.folders.length > 0) {
			// Simple project type detection based on common files
			if (openFiles.some(file => file.endsWith('package.json'))) {
				projectType = 'node';
			} else if (openFiles.some(file => file.endsWith('Cargo.toml'))) {
				projectType = 'rust';
			} else if (openFiles.some(file => file.endsWith('pom.xml') || file.endsWith('build.gradle'))) {
				projectType = 'java';
			} else if (openFiles.some(file => file.endsWith('requirements.txt') || file.endsWith('pyproject.toml'))) {
				projectType = 'python';
			}
		}

		return {
			openFiles,
			activeFile,
			projectType
		};
	}
}
