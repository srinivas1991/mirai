/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { Categories } from '../../../../platform/action/common/actionCommonCategories.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { ITextModel } from '../../../../editor/common/model.js';
import { Range } from '../../../../editor/common/core/range.js';
import { IChatThreadService } from './chatThreadService.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { KeyMod, KeyCode } from '../../../../base/common/keyCodes.js';
import { KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';

/**
 * Action to explain selected code using AI
 */
class ExplainSelectionAction extends Action2 {
	static readonly ID = 'void.ai.explainSelection';
	static readonly TITLE = localize('void.ai.explainSelection', 'Explain Selection with AI');

	constructor() {
		super({
			id: ExplainSelectionAction.ID,
			title: { value: ExplainSelectionAction.TITLE, original: 'Explain Selection with AI' },
			category: Categories.View,
			f1: true,
			keybinding: {
				weight: KeybindingWeight.WorkbenchContrib,
				primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyE,
				when: ContextKeyExpr.and(
					ContextKeyExpr.has('editorTextFocus'),
					ContextKeyExpr.has('editorHasSelection')
				)
			}
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		console.log('🔥 [AI Actions] Explain Selection action triggered!');
		const editorService = accessor.get(IEditorService);
		const chatThreadService = accessor.get(IChatThreadService) as IChatThreadService;
		const layoutService = accessor.get(IWorkbenchLayoutService);

		const selection = this._getSelectedText(editorService);

		if (!selection) {
			console.warn('[AI Actions] No text selected for explanation');
			return;
		}

		const prompt = `Please explain this code:\n\n\`\`\`\n${selection}\n\`\`\``;
		console.log('🎯 [AI Actions] Routing to existing Chat:', prompt.substring(0, 50) + '...');

		// Show the auxiliary bar (where Chat is located)
		layoutService.setPartHidden(false, Parts.AUXILIARYBAR_PART);

		// Send message to current chat thread
		await chatThreadService.addUserMessageAndStreamResponse({
			userMessage: prompt,
			threadId: chatThreadService.state.currentThreadId
		});
	}

	private _getSelectedText(editorService: IEditorService): string | undefined {
		const activeEditor = editorService.activeTextEditorControl;
		if (!activeEditor || !('getModel' in activeEditor) || !('getSelection' in activeEditor)) {
			return undefined;
		}

		const model = activeEditor.getModel() as ITextModel;
		const selection = (activeEditor as any).getSelection() as Range;

		if (!model || !selection || selection.isEmpty()) {
			return undefined;
		}

		return model.getValueInRange(selection);
	}
}

/**
 * Action to generate code using AI
 */
class GenerateCodeAction extends Action2 {
	static readonly ID = 'void.ai.generateCode';
	static readonly TITLE = localize('void.ai.generateCode', 'Generate Code with AI');

	constructor() {
		super({
			id: GenerateCodeAction.ID,
			title: { value: GenerateCodeAction.TITLE, original: 'Generate Code with AI' },
			category: Categories.View,
			f1: true,
			keybinding: {
				weight: KeybindingWeight.WorkbenchContrib,
				primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyG
			}
		});
	}

	async run(accessor: ServicesAccessor, prompt?: string): Promise<void> {
		console.log('🔥 [AI Actions] Generate Code action triggered!');
		const chatThreadService = accessor.get(IChatThreadService) as IChatThreadService;
		const layoutService = accessor.get(IWorkbenchLayoutService);

		// Show the auxiliary bar (where Chat is located)
		layoutService.setPartHidden(false, Parts.AUXILIARYBAR_PART);

		if (!prompt) {
			// Just show the chat panel if no prompt provided
			return;
		}

		const fullPrompt = `Generate code for the following request: ${prompt}`;
		console.log('🎯 [AI Actions] Routing to existing Chat:', fullPrompt.substring(0, 50) + '...');

		// Send message to current chat thread
		await chatThreadService.addUserMessageAndStreamResponse({
			userMessage: fullPrompt,
			threadId: chatThreadService.state.currentThreadId
		});
	}
}

/**
 * Action to ask AI about selection
 */
class AskAboutSelectionAction extends Action2 {
	static readonly ID = 'void.ai.askAboutSelection';
	static readonly TITLE = localize('void.ai.askAboutSelection', 'Ask AI About Selection');

	constructor() {
		super({
			id: AskAboutSelectionAction.ID,
			title: { value: AskAboutSelectionAction.TITLE, original: 'Ask AI About Selection' },
			category: Categories.View,
			f1: true,
			keybinding: {
				weight: KeybindingWeight.WorkbenchContrib,
				primary: KeyMod.CtrlCmd | KeyMod.Alt | KeyCode.KeyA,
				when: ContextKeyExpr.and(
					ContextKeyExpr.has('editorTextFocus'),
					ContextKeyExpr.has('editorHasSelection')
				)
			}
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		console.log('🔥 [AI Actions] Ask About Selection action triggered!');
		const editorService = accessor.get(IEditorService);
		const chatThreadService = accessor.get(IChatThreadService) as IChatThreadService;
		const layoutService = accessor.get(IWorkbenchLayoutService);

		const selection = this._getSelectedText(editorService);

		if (!selection) {
			console.warn('[AI Actions] No text selected');
			return;
		}

		const prompt = `I have a question about this code:\n\n\`\`\`\n${selection}\n\`\`\``;
		console.log('🎯 [AI Actions] Routing to existing Chat:', prompt.substring(0, 50) + '...');

		// Show the auxiliary bar (where Chat is located)
		layoutService.setPartHidden(false, Parts.AUXILIARYBAR_PART);

		// Send message to current chat thread
		await chatThreadService.addUserMessageAndStreamResponse({
			userMessage: prompt,
			threadId: chatThreadService.state.currentThreadId
		});
	}

	private _getSelectedText(editorService: IEditorService): string | undefined {
		const activeEditor = editorService.activeTextEditorControl;
		if (!activeEditor || !('getModel' in activeEditor) || !('getSelection' in activeEditor)) {
			return undefined;
		}

		const model = activeEditor.getModel() as ITextModel;
		const selection = (activeEditor as any).getSelection() as Range;

		if (!model || !selection || selection.isEmpty()) {
			return undefined;
		}

		return model.getValueInRange(selection);
	}
}

/**
 * Debug action to inspect vector database
 */
class InspectVectorDbAction extends Action2 {
	static readonly ID = 'void.ai.inspectVectorDb';
	static readonly TITLE = localize('void.ai.inspectVectorDb', 'Inspect Vector Database');

	constructor() {
		super({
			id: InspectVectorDbAction.ID,
			title: { value: InspectVectorDbAction.TITLE, original: 'Inspect Vector Database' },
			category: Categories.Developer,
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		console.log('🔍 [AI Actions] Inspecting Vector Database...');

		// Execute the debug command
		await accessor.get(ICommandService).executeCommand('vectorDb.inspect');
	}
}

/**
 * Debug action to test AI retrieval
 */
class TestAiRetrievalAction extends Action2 {
	static readonly ID = 'void.ai.testRetrieval';
	static readonly TITLE = localize('void.ai.testRetrieval', 'Test AI Retrieval');

	constructor() {
		super({
			id: TestAiRetrievalAction.ID,
			title: { value: TestAiRetrievalAction.TITLE, original: 'Test AI Retrieval' },
			category: Categories.Developer,
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		console.log('🔍 [AI Actions] Testing AI Retrieval...');

		// Execute the debug command
		await accessor.get(ICommandService).executeCommand('aiIndex.testRetrieval');
	}
}

// Register all AI actions
registerAction2(ExplainSelectionAction);
registerAction2(GenerateCodeAction);
registerAction2(AskAboutSelectionAction);
registerAction2(InspectVectorDbAction);
registerAction2(TestAiRetrievalAction);
