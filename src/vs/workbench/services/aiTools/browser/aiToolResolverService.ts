/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { URI } from '../../../../base/common/uri.js';
import { IMCPService } from '../../../contrib/void/common/mcpService.js';
import { IAiToolResolverService } from '../common/aiToolResolverService.js';
import { AiTool, LazyToolReference } from '../common/aiToolTypes.js';

/**
 * Implementation of AI Tool Resolver Service
 * Handles lazy loading of MCP tool schemas and cached tool resolution
 */
export class AiToolResolverService extends Disposable implements IAiToolResolverService {
	readonly _serviceBrand: undefined;

	private readonly _schemaCache = new Map<string, AiTool>();
	private readonly _resolutionPromises = new Map<string, Promise<AiTool | undefined>>();

	constructor(
		@ILogService private readonly logService: ILogService,
		@IFileService private readonly fileService: IFileService,
		@IMCPService private readonly mcpService: IMCPService
	) {
		super();
		this.logService.info('[AiToolResolver] Service initialized');
	}

	async resolveTool(toolRef: LazyToolReference): Promise<AiTool | undefined> {
		const cacheKey = this._getCacheKey(toolRef);

		// Check cache first
		if (this._schemaCache.has(cacheKey)) {
			this.logService.debug(`[AiToolResolver] Cache hit for tool: ${toolRef.toolId}`);
			return this._schemaCache.get(cacheKey);
		}

		// Check if resolution is already in progress
		if (this._resolutionPromises.has(cacheKey)) {
			this.logService.debug(`[AiToolResolver] Resolution in progress for tool: ${toolRef.toolId}`);
			return this._resolutionPromises.get(cacheKey);
		}

		// Start new resolution
		const resolutionPromise = this._doResolveTool(toolRef);
		this._resolutionPromises.set(cacheKey, resolutionPromise);

		try {
			const result = await resolutionPromise;

			// Cache successful results
			if (result) {
				this._schemaCache.set(cacheKey, result);
				this.logService.debug(`[AiToolResolver] Successfully resolved and cached tool: ${toolRef.toolId}`);
			}

			return result;
		} catch (error) {
			this.logService.error(`[AiToolResolver] Failed to resolve tool ${toolRef.toolId}:`, error);
			return undefined;
		} finally {
			this._resolutionPromises.delete(cacheKey);
		}
	}

	async resolveTools(toolRefs: LazyToolReference[]): Promise<(AiTool | undefined)[]> {
		this.logService.debug(`[AiToolResolver] Resolving ${toolRefs.length} tools in parallel`);

		const resolutionPromises = toolRefs.map(ref => this.resolveTool(ref));
		return Promise.all(resolutionPromises);
	}

	canResolve(toolRef: LazyToolReference): boolean {
		// Can resolve if we have MCP reference or schema path
		return !!(toolRef.mcpServerName || toolRef.schemaPath);
	}

	async preloadTool(toolId: string): Promise<void> {
		// Try to find the tool reference and preload it
		const toolRef: LazyToolReference = { toolId };

		// Try to get from MCP service first
		const mcpTools = this.mcpService.getMCPTools();
		const mcpTool = mcpTools?.find(t => t.name === toolId);

		if (mcpTool) {
			toolRef.mcpServerName = mcpTool.mcpServerName;
			await this.resolveTool(toolRef);
		}
	}

	clearCache(): void {
		this._schemaCache.clear();
		this._resolutionPromises.clear();
		this.logService.debug('[AiToolResolver] Cache cleared');
	}

	private async _doResolveTool(toolRef: LazyToolReference): Promise<AiTool | undefined> {
		this.logService.debug(`[AiToolResolver] Resolving tool: ${toolRef.toolId}`);

		// Method 1: Try MCP service if we have server name
		if (toolRef.mcpServerName) {
			const mcpTool = await this._resolveFromMCP(toolRef);
			if (mcpTool) {
				return mcpTool;
			}
		}

		// Method 2: Try loading from schema path
		if (toolRef.schemaPath) {
			const schemaTool = await this._resolveFromSchemaPath(toolRef);
			if (schemaTool) {
				return schemaTool;
			}
		}

		// Method 3: Try to discover from MCP service
		const discoveredTool = await this._discoverFromMCP(toolRef.toolId);
		if (discoveredTool) {
			return discoveredTool;
		}

		this.logService.warn(`[AiToolResolver] Could not resolve tool: ${toolRef.toolId}`);
		return undefined;
	}

	private async _resolveFromMCP(toolRef: LazyToolReference): Promise<AiTool | undefined> {
		try {
			const mcpTools = this.mcpService.getMCPTools();
			const mcpTool = mcpTools?.find(t =>
				t.name === toolRef.toolId &&
				t.mcpServerName === toolRef.mcpServerName
			);

			if (!mcpTool) {
				return undefined;
			}

			// Convert MCP tool to AiTool format
			const aiTool: AiTool = {
				id: mcpTool.name,
				name: mcpTool.name,
				description: mcpTool.description || 'MCP Tool',
				triggerWords: this._generateTriggerWords(mcpTool.name, mcpTool.description),
				mcpRef: toolRef.mcpServerName,
				enabled: true,
				category: 'mcp',
				priority: 2,
				compactSchema: {
					name: mcpTool.name,
					description: mcpTool.description || '',
					parameters: this._simplifyParams(mcpTool.params)
				}
			};

			this.logService.debug(`[AiToolResolver] Resolved MCP tool: ${aiTool.name}`);
			return aiTool;

		} catch (error) {
			this.logService.error(`[AiToolResolver] Error resolving MCP tool ${toolRef.toolId}:`, error);
			return undefined;
		}
	}

	private async _resolveFromSchemaPath(toolRef: LazyToolReference): Promise<AiTool | undefined> {
		try {
			if (!toolRef.schemaPath) {
				return undefined;
			}

			const schemaUri = URI.file(toolRef.schemaPath);
			const schemaContent = await this.fileService.readFile(schemaUri);
			const schemaData = JSON.parse(schemaContent.value.toString());

			// Convert schema to AiTool format
			const aiTool: AiTool = {
				id: toolRef.toolId,
				name: schemaData.name || toolRef.toolId,
				description: schemaData.description || 'Tool loaded from schema',
				triggerWords: schemaData.triggerWords || this._generateTriggerWords(schemaData.name, schemaData.description),
				schemaPath: toolRef.schemaPath,
				enabled: schemaData.enabled ?? true,
				category: schemaData.category || 'external',
				priority: schemaData.priority || 1,
				compactSchema: {
					name: schemaData.name,
					description: schemaData.description,
					parameters: this._simplifyParams(schemaData.parameters)
				}
			};

			this.logService.debug(`[AiToolResolver] Resolved schema tool: ${aiTool.name}`);
			return aiTool;

		} catch (error) {
			this.logService.error(`[AiToolResolver] Error loading schema from ${toolRef.schemaPath}:`, error);
			return undefined;
		}
	}

	private async _discoverFromMCP(toolId: string): Promise<AiTool | undefined> {
		try {
			// Search all MCP tools for a match
			const mcpTools = this.mcpService.getMCPTools();
			const mcpTool = mcpTools?.find(t => t.name === toolId);

			if (mcpTool) {
				return this._resolveFromMCP({
					toolId,
					mcpServerName: mcpTool.mcpServerName
				});
			}

			return undefined;

		} catch (error) {
			this.logService.error(`[AiToolResolver] Error discovering tool ${toolId}:`, error);
			return undefined;
		}
	}

	private _generateTriggerWords(name: string, description?: string): string[] {
		const words = new Set<string>();

		// Add words from name
		const nameWords = name.toLowerCase().split(/[_\-\s]+/).filter(w => w.length > 2);
		nameWords.forEach(word => words.add(word));

		// Add words from description
		if (description) {
			const descWords = description.toLowerCase()
				.split(/\s+/)
				.filter(w => w.length > 3 && !/^(the|and|or|but|for|with|from|to|of|in|on|at|by)$/.test(w));
			descWords.slice(0, 5).forEach(word => words.add(word)); // Limit to first 5 meaningful words
		}

		return Array.from(words);
	}

	private _simplifyParams(params: any): Record<string, any> {
		if (!params || typeof params !== 'object') {
			return {};
		}

		const simplified: Record<string, any> = {};

		for (const [key, value] of Object.entries(params)) {
			if (typeof value === 'object' && value !== null && 'description' in value) {
				// Extract just the description for compact schema
				simplified[key] = {
					description: (value as any).description,
					type: (value as any).type || 'string'
				};
			} else {
				simplified[key] = value;
			}
		}

		return simplified;
	}

	private _getCacheKey(toolRef: LazyToolReference): string {
		return `${toolRef.toolId}:${toolRef.mcpServerName || ''}:${toolRef.schemaPath || ''}`;
	}
}
