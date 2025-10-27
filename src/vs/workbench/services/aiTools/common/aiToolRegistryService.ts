/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { AiTool, ToolSelectionContext, ToolSelectionResult } from './aiToolTypes.js';

export const IAiToolRegistryService = createDecorator<IAiToolRegistryService>('aiToolRegistryService');

export interface IAiToolRegistryService {
	readonly _serviceBrand: undefined;

	/**
	 * Register a new AI tool
	 */
	registerTool(tool: AiTool): void;

	/**
	 * Get relevant tools based on context
	 */
	getRelevantTools(context: ToolSelectionContext): Promise<ToolSelectionResult>;

	/**
	 * Get a tool by ID
	 */
	getToolById(id: string): AiTool | undefined;

	/**
	 * Get all registered tools
	 */
	getAllTools(): AiTool[];

	/**
	 * Get usage metrics for all tools
	 */
	getUsageMetrics(): any;
}







