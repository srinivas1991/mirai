/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IAiToolRegistryService } from '../common/aiToolRegistryService.js';
import { classifyPrompt } from '../common/classifyPrompt.js';

/**
 * Command to inspect AI tool selection for debugging
 */
class InspectAiToolSelectionAction extends Action2 {
	static readonly ID = 'void.ai.inspectToolSelection';
	static readonly TITLE = 'Developer: Inspect AI Tool Selection';

	constructor() {
		super({
			id: InspectAiToolSelectionAction.ID,
			title: { value: InspectAiToolSelectionAction.TITLE, original: 'Inspect AI Tool Selection' },
			category: 'Developer',
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const logService = accessor.get(ILogService);
		const notificationService = accessor.get(INotificationService);
		const aiToolRegistryService = accessor.get(IAiToolRegistryService);

		try {
			// Get all registered tools
			const allTools = aiToolRegistryService.getAllTools();
			const usageMetrics = aiToolRegistryService.getUsageMetrics();

			// Test prompt classification
			const testPrompt = "Can you read the config file and search for deployment docs online?";
			const intentResult = classifyPrompt(testPrompt);

			// Test tool selection
			const toolSelection = await aiToolRegistryService.getRelevantTools({
				userPrompt: testPrompt,
				maxTools: 5
			});

			// Build inspection report
			const report = {
				totalTools: allTools.length,
				enabledTools: allTools.filter(t => t.enabled).length,
				toolsByCategory: allTools.reduce((acc, tool) => {
					const category = tool.category || 'other';
					acc[category] = (acc[category] || 0) + 1;
					return acc;
				}, {} as Record<string, number>),
				testPrompt,
				detectedIntents: intentResult.intents,
				intentConfidence: intentResult.confidence,
				extractedEntities: intentResult.entities,
				selectedTools: toolSelection.selectedTools.map(t => ({
					name: t.name,
					category: t.category,
					priority: t.priority,
					triggerWords: t.triggerWords
				})),
				selectionConfidence: toolSelection.confidence,
				selectionReason: toolSelection.selectionReason,
				usageStats: {
					totalSelections: usageMetrics.reduce((sum: number, m: any) => sum + (m.selectionCount || 0), 0),
					totalInvocations: usageMetrics.reduce((sum: number, m: any) => sum + (m.invocationCount || 0), 0),
					avgTokensSaved: usageMetrics.length > 0
						? usageMetrics.reduce((sum: number, m: any) => sum + (m.tokensSaved || 0), 0) / usageMetrics.length
						: 0
				}
			};

			// Log detailed report
			logService.info('🔧 [AI Tool Selection Inspector] Detailed Report:', JSON.stringify(report, null, 2));

			// Show summary notification
			const message = `AI Tool Selection Inspector:
• ${report.totalTools} tools registered (${report.enabledTools} enabled)
• Test prompt selected ${report.selectedTools.length} tools
• Selection confidence: ${(report.selectionConfidence * 100).toFixed(1)}%
• Detected intents: ${report.detectedIntents.join(', ')}
• Check console for detailed report`;

			notificationService.info(message);

		} catch (error) {
			logService.error('[AI Tool Selection Inspector] Failed:', error);
			notificationService.error(`Failed to inspect AI tool selection: ${error}`);
		}
	}
}

/**
 * Command to test tool selection with custom prompt
 */
class TestAiToolSelectionAction extends Action2 {
	static readonly ID = 'void.ai.testToolSelection';
	static readonly TITLE = 'Developer: Test AI Tool Selection';

	constructor() {
		super({
			id: TestAiToolSelectionAction.ID,
			title: { value: TestAiToolSelectionAction.TITLE, original: 'Test AI Tool Selection' },
			category: 'Developer',
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const logService = accessor.get(ILogService);
		const notificationService = accessor.get(INotificationService);
		const aiToolRegistryService = accessor.get(IAiToolRegistryService);

		// For now, use a hardcoded test prompt. In a full implementation,
		// we could show an input dialog to let users enter custom prompts
		const testPrompts = [
			"Read the package.json file",
			"Search for React tutorials online",
			"Update the database with new user data",
			"Run the test suite and analyze results",
			"Help me understand this codebase structure"
		];

		try {
			logService.info('🧪 [AI Tool Selection Tester] Testing tool selection with various prompts...');

			for (const prompt of testPrompts) {
				const intentResult = classifyPrompt(prompt);
				const toolSelection = await aiToolRegistryService.getRelevantTools({
					userPrompt: prompt,
					maxTools: 3
				});

				logService.info(`🧪 [Test] Prompt: "${prompt}"`);
				logService.info(`🧪 [Test] Intents: ${intentResult.intents.join(', ')}`);
				logService.info(`🧪 [Test] Selected tools: ${toolSelection.selectedTools.map(t => t.name).join(', ')}`);
				logService.info(`🧪 [Test] Confidence: ${(toolSelection.confidence * 100).toFixed(1)}%`);
				logService.info('---');
			}

			notificationService.info(`Tested tool selection with ${testPrompts.length} prompts. Check console for results.`);

		} catch (error) {
			logService.error('[AI Tool Selection Tester] Failed:', error);
			notificationService.error(`Failed to test AI tool selection: ${error}`);
		}
	}
}

// Register the commands
registerAction2(InspectAiToolSelectionAction);
registerAction2(TestAiToolSelectionAction);
