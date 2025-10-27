/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { AiTool, LazyToolReference } from './aiToolTypes.js';

export const IAiToolResolverService = createDecorator<IAiToolResolverService>('aiToolResolverService');

/**
 * Service for lazy loading of AI tool schemas
 */
export interface IAiToolResolverService {
	readonly _serviceBrand: undefined;

	/**
	 * Resolve a lazy tool reference to its full schema
	 */
	resolveTool(toolRef: LazyToolReference): Promise<AiTool | undefined>;

	/**
	 * Resolve multiple tool references in parallel
	 */
	resolveTools(toolRefs: LazyToolReference[]): Promise<(AiTool | undefined)[]>;

	/**
	 * Check if a tool can be resolved
	 */
	canResolve(toolRef: LazyToolReference): boolean;

	/**
	 * Preload tool schemas for faster resolution
	 */
	preloadTool(toolId: string): Promise<void>;

	/**
	 * Clear cached tool schemas
	 */
	clearCache(): void;
}
