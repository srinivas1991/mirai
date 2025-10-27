/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkbenchContributionsRegistry, Extensions as WorkbenchExtensions } from '../../../common/contributions.js';
import { LifecyclePhase } from '../../../services/lifecycle/common/lifecycle.js';
import { IAiEmbeddingVectorService } from '../common/aiEmbeddingVectorService.js';
import { SimpleEmbeddingProvider } from './simpleEmbeddingProvider.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';
import { Disposable } from '../../../../base/common/lifecycle.js';

/**
 * Registers the built-in simple embedding provider
 */
export class AiEmbeddingVectorContribution extends Disposable implements IWorkbenchContribution {

	constructor(
		@IAiEmbeddingVectorService private readonly aiEmbeddingVectorService: IAiEmbeddingVectorService
	) {
		super();
		this._registerBuiltinProvider();
	}

	private _registerBuiltinProvider(): void {
		// Register the simple embedding provider as a fallback
		const provider = new SimpleEmbeddingProvider();
		const registration = this.aiEmbeddingVectorService.registerAiEmbeddingVectorProvider('builtin-simple', provider);

		this._register(registration);

		console.log('✅ [AiEmbeddingVector] Registered built-in simple embedding provider');
	}
}

Registry.as<IWorkbenchContributionsRegistry>(WorkbenchExtensions.Workbench)
	.registerWorkbenchContribution(AiEmbeddingVectorContribution, LifecyclePhase.Restored);
