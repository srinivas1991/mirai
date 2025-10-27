/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkbenchContributionsRegistry, Extensions as WorkbenchExtensions, IWorkbenchContribution } from '../../../common/contributions.js';
import { LifecyclePhase } from '../../../services/lifecycle/common/lifecycle.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { IAiEngineService } from '../common/aiEngineService.js';
import { BrowserAiEngineService } from './browserAiEngineService.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IVectorDbService } from '../../vectorDb/common/vectorDbService.js';
import { IAiIndexService } from '../../aiIndex/common/aiIndexService.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { Categories } from '../../../../platform/action/common/actionCommonCategories.js';

// Register the browser-specific AI Engine service
registerSingleton(IAiEngineService, BrowserAiEngineService, InstantiationType.Delayed);

class AiEngineContribution extends Disposable implements IWorkbenchContribution {
	constructor(
		@IAiEngineService private readonly aiEngineService: IAiEngineService,
		@IEditorService private readonly editorService: IEditorService
	) {
		super();

		// Register AI-related commands
		this._registerCommands();
	}

	private _registerCommands(): void {
		// Command to ask AI about selected code
		CommandsRegistry.registerCommand('void.ai.askAboutSelection', async () => {
			const activeEditor = this.editorService.activeTextEditorControl;
			if (!activeEditor) {
				return;
			}

			// This would integrate with the existing Void chat interface
			// For now, just log that the command was triggered
			console.log('[AiEngineContribution] Ask about selection command triggered');
		});

		// Command to explain code
		CommandsRegistry.registerCommand('void.ai.explainCode', async () => {
			console.log('[AiEngineContribution] Explain code command triggered');
		});

		// Command to generate code
		CommandsRegistry.registerCommand('void.ai.generateCode', async (accessor, prompt: string) => {
			try {
				const fullPrompt = await this.aiEngineService.buildContextualPrompt(prompt);
				const completion = await this.aiEngineService.completePrompt(fullPrompt);
				console.log('[AiEngineContribution] Generated code:', completion.content);
				return completion;
			} catch (error) {
				console.error('[AiEngineContribution] Code generation failed:', error);
				throw error;
			}
		});

		// 🔍 DEBUG COMMANDS FOR VECTOR DATABASE INSPECTION

		// Debug: Inspect Vector Database
		CommandsRegistry.registerCommand('vectorDb.inspect', async (accessor) => {
			const vectorDbService = accessor.get(IVectorDbService);
			const logService = accessor.get(ILogService);

			try {
				const stats = await vectorDbService.getStats();
				logService.info('🗄️ [Vector DB] Database Statistics:', stats);

				// Get sample vectors (using dummy query vector)
				const dummyVector = new Array(768).fill(0).map(() => Math.random() * 0.1);
				const sampleVectors = await vectorDbService.searchSimilar(dummyVector, 5);
				logService.info('📊 [Vector DB] Sample Vectors:', sampleVectors);

				console.log('🗄️ Vector Database Stats:', stats);
				console.log('📊 Sample Vectors:', sampleVectors);

				return { stats, sampleVectors };
			} catch (error) {
				logService.error('❌ [Vector DB] Inspection failed:', error);
				console.error('❌ Vector DB Inspection failed:', error);
				throw error;
			}
		});

		// Debug: Test Multi-Strategy Retrieval
		CommandsRegistry.registerCommand('aiIndex.testRetrieval', async (accessor) => {
			const aiIndexService = accessor.get(IAiIndexService);
			const logService = accessor.get(ILogService);

			try {
				const testQuery = 'function authentication login';
				logService.info('🔍 [AI Index] Testing retrieval with query:', testQuery);

				const results = await aiIndexService.search(testQuery, 10);
				logService.info('✅ [AI Index] Retrieval results:', results.length, 'chunks found');

				console.log(`🔍 Search Results for "${testQuery}":`, results.length, 'chunks found');
				results.forEach((chunk, i) => {
					console.log(`📄 Result ${i + 1}:`, {
						file: chunk.filepath,
						lines: `${chunk.startLine}-${chunk.endLine}`,
						content: chunk.content.substring(0, 100) + '...'
					});
				});

				return results;
			} catch (error) {
				logService.error('❌ [AI Index] Retrieval test failed:', error);
				console.error('❌ AI Index Retrieval test failed:', error);
				throw error;
			}
		});

		// Debug: Show AI Index Statistics
		CommandsRegistry.registerCommand('aiIndex.showStats', async (accessor) => {
			const aiIndexService = accessor.get(IAiIndexService);
			const logService = accessor.get(ILogService);

			try {
				const stats = await aiIndexService.getStorageStats();
				const indexingStatus = aiIndexService.getIndexingStatus();

				logService.info('📊 [AI Index] Statistics:', stats);
				logService.info('⚡ [AI Index] Status:', indexingStatus);

				console.log('📊 AI Index Statistics:', stats);
				console.log('⚡ AI Index Status:', indexingStatus);

				return { stats, indexingStatus };
			} catch (error) {
				logService.error('❌ [AI Index] Stats failed:', error);
				console.error('❌ AI Index Stats failed:', error);
				throw error;
			}
		});
	}
}

Registry.as<IWorkbenchContributionsRegistry>(WorkbenchExtensions.Workbench)
	.registerWorkbenchContribution(AiEngineContribution, LifecyclePhase.Restored);

// AI Index Clear Action
class AiIndexClearAction extends Action2 {
	static readonly ID = 'aiIndex.clearAll';
	static readonly TITLE = 'AI Index: Clear All Data';

	constructor() {
		super({
			id: AiIndexClearAction.ID,
			title: { value: AiIndexClearAction.TITLE, original: 'AI Index: Clear All Data' },
			category: Categories.Developer,
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const aiIndexService = accessor.get(IAiIndexService);
		const vectorDbService = accessor.get(IVectorDbService);
		const logService = accessor.get(ILogService);

		try {
			logService.info('🧹 [AI Index] Clearing all index data...');
			console.log('🧹 [AI Index] Clearing all index data...');

			// Clear AI Index
			await aiIndexService.clearIndex();
			logService.info('✅ [AI Index] AI Index cleared');

			// Clear Vector Database
			await vectorDbService.clearAll();
			logService.info('✅ [AI Index] Vector Database cleared');

			console.log('✅ [AI Index] All data cleared successfully');
		} catch (error) {
			logService.error('❌ [AI Index] Clear failed:', error);
			console.error('❌ AI Index Clear failed:', error);
			throw error;
		}
	}
}

// AI Index Force Reindex Action
class AiIndexForceReindexAction extends Action2 {
	static readonly ID = 'aiIndex.forceReindex';
	static readonly TITLE = 'AI Index: Force Reindex';

	constructor() {
		super({
			id: AiIndexForceReindexAction.ID,
			title: { value: AiIndexForceReindexAction.TITLE, original: 'AI Index: Force Reindex' },
			category: Categories.Developer,
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const aiIndexService = accessor.get(IAiIndexService);
		const logService = accessor.get(ILogService);

		try {
			logService.info('🔄 [AI Index] Starting force reindex...');
			console.log('🔄 [AI Index] Starting force reindex...');

			// Start indexing
			await aiIndexService.indexWorkspace();

			logService.info('✅ [AI Index] Force reindex completed');
			console.log('✅ [AI Index] Force reindex completed');
		} catch (error) {
			logService.error('❌ [AI Index] Force reindex failed:', error);
			console.error('❌ AI Index Force reindex failed:', error);
			throw error;
		}
	}
}

// AI Index Show Stats Action
class AiIndexShowStatsAction extends Action2 {
	static readonly ID = 'aiIndex.showStats';
	static readonly TITLE = 'AI Index: Show Statistics';

	constructor() {
		super({
			id: AiIndexShowStatsAction.ID,
			title: { value: AiIndexShowStatsAction.TITLE, original: 'AI Index: Show Statistics' },
			category: Categories.Developer,
			f1: true
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const aiIndexService = accessor.get(IAiIndexService);
		const logService = accessor.get(ILogService);

		try {
			const stats = await aiIndexService.getStorageStats();
			const indexingStatus = aiIndexService.getIndexingStatus();

			logService.info('📊 [AI Index] Statistics:', stats);
			logService.info('⚡ [AI Index] Status:', indexingStatus);

			console.log('📊 AI Index Statistics:', stats);
			console.log('⚡ AI Index Status:', indexingStatus);
		} catch (error) {
			logService.error('❌ [AI Index] Stats failed:', error);
			console.error('❌ AI Index Stats failed:', error);
			throw error;
		}
	}
}

// Register all actions
registerAction2(AiIndexClearAction);
registerAction2(AiIndexForceReindexAction);
registerAction2(AiIndexShowStatsAction);
