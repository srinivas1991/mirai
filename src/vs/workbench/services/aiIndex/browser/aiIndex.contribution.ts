/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkbenchContributionsRegistry, Extensions as WorkbenchExtensions } from '../../../common/contributions.js';
import { LifecyclePhase } from '../../../services/lifecycle/common/lifecycle.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { IAiIndexService } from '../common/aiIndexService.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';

class AiIndexContribution extends Disposable implements IWorkbenchContribution {
	constructor(
		@IAiIndexService private readonly aiIndexService: IAiIndexService
	) {
		super();

		// Initialize indexing on startup
		this._register(this.aiIndexService.onDidChangeIndexingStatus(status => {
			// Could show notifications or update UI based on indexing status
			if (status.status === 'failed') {
				console.error('[AiIndexContribution] Indexing failed:', status.desc);
			}
		}));

		// Start initial workspace indexing after a delay to not block startup
		setTimeout(() => {
			this.aiIndexService.indexWorkspace().catch(error => {
				console.error('[AiIndexContribution] Initial indexing failed:', error);
			});
		}, 5000);
	}
}

Registry.as<IWorkbenchContributionsRegistry>(WorkbenchExtensions.Workbench)
	.registerWorkbenchContribution(AiIndexContribution, LifecyclePhase.Restored);








