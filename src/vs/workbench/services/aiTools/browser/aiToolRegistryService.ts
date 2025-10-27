/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../../base/common/event.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IAiEmbeddingVectorService } from '../../aiEmbeddingVector/common/aiEmbeddingVectorService.js';
import { IAiToolRegistryService } from '../common/aiToolRegistryService.js';
import { AiTool, ToolSelectionContext, ToolSelectionResult, ToolUsageMetrics } from '../common/aiToolTypes.js';
import { classifyPrompt, getToolSuggestionsFromIntents } from '../common/classifyPrompt.js';

/**
 * Implementation of AI Tool Registry Service
 * Provides hybrid keyword + embedding matching for tool selection
 */
export class AiToolRegistryService extends Disposable implements IAiToolRegistryService {
	readonly _serviceBrand: undefined;

	private readonly _onDidChangeTools = this._register(new Emitter<void>());
	readonly onDidChangeTools: Event<void> = this._onDidChangeTools.event;

	private readonly _tools = new Map<string, AiTool>();
	private readonly _usageMetrics = new Map<string, ToolUsageMetrics>();

	// Configuration
	private static readonly DEFAULT_MAX_TOOLS = 5;
	private static readonly EMBEDDING_SIMILARITY_THRESHOLD = 0.7;

	constructor(
		@ILogService private readonly logService: ILogService,
		@IAiEmbeddingVectorService private readonly embeddingService: IAiEmbeddingVectorService
	) {
		super();
		this.logService.info('[AiToolRegistry] Service initialized');
	}

	registerTool(tool: AiTool): void {
		this.logService.debug(`[AiToolRegistry] Registering tool: ${tool.id}`);

		// Validate tool
		if (!tool.id || !tool.name || !tool.description) {
			throw new Error(`Invalid tool registration: missing required fields`);
		}

		// Set defaults
		const normalizedTool: AiTool = {
			...tool,
			enabled: tool.enabled ?? true,
			priority: tool.priority ?? 1,
			triggerWords: tool.triggerWords || []
		};

		this._tools.set(tool.id, normalizedTool);

		// Initialize usage metrics
		if (!this._usageMetrics.has(tool.id)) {
			this._usageMetrics.set(tool.id, {
				toolId: tool.id,
				timesUsed: 0,
				selectionCount: 0,
				invocationCount: 0,
				tokensSaved: 0,
				lastUsed: Date.now(),
				successRate: 0,
				averageExecutionTime: 0
			});
		}

		this._onDidChangeTools.fire();
	}

	unregisterTool(toolId: string): void {
		this.logService.debug(`[AiToolRegistry] Unregistering tool: ${toolId}`);

		if (this._tools.delete(toolId)) {
			this._usageMetrics.delete(toolId);
			this._onDidChangeTools.fire();
		}
	}

	getAllTools(): AiTool[] {
		return Array.from(this._tools.values());
	}

	getToolById(toolId: string): AiTool | undefined {
		return this._tools.get(toolId);
	}

	async getRelevantTools(context: ToolSelectionContext): Promise<ToolSelectionResult> {
		const startTime = Date.now();
		const maxTools = context.maxTools || AiToolRegistryService.DEFAULT_MAX_TOOLS;

		this.logService.debug(`[AiToolRegistry] Selecting tools for prompt: "${context.userPrompt.substring(0, 100)}..."`);

		// Get all enabled tools
		const enabledTools = Array.from(this._tools.values()).filter(tool => tool.enabled);

		if (enabledTools.length === 0) {
			return {
				selectedTools: [],
				confidence: 0,
				selectionReason: 'No enabled tools available'
			};
		}

		// Step 1: Intent classification
		const intentResult = classifyPrompt(context.userPrompt);
		this.logService.debug(`[AiToolRegistry] Detected intents: ${intentResult.intents.join(', ')}`);

		// Step 2: Keyword-based matching
		const keywordMatches = this._getKeywordMatches(context.userPrompt, enabledTools, intentResult);

		// Step 3: Embedding-based similarity (if available)
		let embeddingMatches: Array<{ tool: AiTool; similarity: number }> = [];
		try {
			if (this.embeddingService) {
				embeddingMatches = await this._getEmbeddingMatches(context.userPrompt, enabledTools);
			}
		} catch (error) {
			this.logService.warn('[AiToolRegistry] Embedding similarity failed, using keyword matching only:', error);
		}

		// Step 4: Combine and rank results
		const rankedTools = this._combineAndRankTools(keywordMatches, embeddingMatches, intentResult);

		// Step 5: Apply business logic and limits
		const selectedTools = this._applySelectionLogic(rankedTools, maxTools, context);

		// Step 6: Update metrics
		selectedTools.forEach(tool => {
			const metrics = this._usageMetrics.get(tool.id);
			if (metrics) {
				metrics.selectionCount = (metrics.selectionCount || 0) + 1;
				metrics.lastUsed = Date.now();
			}
		});

		const confidence = this._calculateOverallConfidence(selectedTools, intentResult.confidence);
		const selectionTime = Date.now() - startTime;

		const result: ToolSelectionResult = {
			selectedTools,
			confidence,
			selectionReason: this._generateSelectionReason(selectedTools, intentResult, selectionTime)
		};

		this.logService.info(`[AiToolRegistry] Selected ${selectedTools.length} tools in ${selectionTime}ms: ${selectedTools.map(t => t.name).join(', ')}`);

		return result;
	}

	private _getKeywordMatches(prompt: string, tools: AiTool[], intentResult: any): Array<{ tool: AiTool; score: number }> {
		const promptLower = prompt.toLowerCase();
		const matches: Array<{ tool: AiTool; score: number }> = [];

		// Get suggested tool names from intent classification
		const suggestedToolNames = getToolSuggestionsFromIntents(intentResult.intents);

		for (const tool of tools) {
			let score = 0;

			// Check if tool name is in suggested tools
			if (suggestedToolNames.some(name => tool.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(tool.name.toLowerCase()))) {
				score += 0.8;
			}

			// Check trigger words
			for (const triggerWord of tool.triggerWords) {
				if (promptLower.includes(triggerWord.toLowerCase())) {
					score += 0.6;
				}
			}

			// Check tool name and description
			if (promptLower.includes(tool.name.toLowerCase())) {
				score += 0.7;
			}

			// Check description keywords
			const descWords = tool.description.toLowerCase().split(/\s+/);
			const promptWords = promptLower.split(/\s+/);
			const commonWords = descWords.filter(word => word.length > 3 && promptWords.includes(word));
			score += commonWords.length * 0.1;

			// Check entities match
			if (intentResult.entities.files.length > 0 && (tool.name.includes('file') || tool.description.toLowerCase().includes('file'))) {
				score += 0.5;
			}
			if (intentResult.entities.urls.length > 0 && (tool.name.includes('web') || tool.name.includes('url') || tool.description.toLowerCase().includes('web'))) {
				score += 0.5;
			}

			// Apply priority multiplier
			score *= (tool.priority || 1);

			if (score > 0) {
				matches.push({ tool, score });
			}
		}

		return matches.sort((a, b) => b.score - a.score);
	}

	private async _getEmbeddingMatches(prompt: string, tools: AiTool[]): Promise<Array<{ tool: AiTool; similarity: number }>> {
		const matches: Array<{ tool: AiTool; similarity: number }> = [];

		// Get embedding for the prompt
		const promptEmbedding = await this.embeddingService.getEmbeddingVector(prompt, CancellationToken.None);
		if (!promptEmbedding) {
			return matches;
		}

		// Compare with tool descriptions
		for (const tool of tools) {
			const toolText = `${tool.name} ${tool.description}`;
			const toolEmbedding = await this.embeddingService.getEmbeddingVector(toolText, CancellationToken.None);

			if (toolEmbedding) {
				const similarity = this._cosineSimilarity(promptEmbedding, toolEmbedding);
				if (similarity > AiToolRegistryService.EMBEDDING_SIMILARITY_THRESHOLD) {
					matches.push({ tool, similarity });
				}
			}
		}

		return matches.sort((a, b) => b.similarity - a.similarity);
	}

	private _combineAndRankTools(
		keywordMatches: Array<{ tool: AiTool; score: number }>,
		embeddingMatches: Array<{ tool: AiTool; similarity: number }>,
		intentResult: any
	): AiTool[] {
		const toolScores = new Map<string, number>();

		// Add keyword scores
		for (const match of keywordMatches) {
			toolScores.set(match.tool.id, (toolScores.get(match.tool.id) || 0) + match.score);
		}

		// Add embedding scores (weighted)
		for (const match of embeddingMatches) {
			const embeddingScore = match.similarity * 0.8; // Weight embedding slightly less than keywords
			toolScores.set(match.tool.id, (toolScores.get(match.tool.id) || 0) + embeddingScore);
		}

		// Convert to ranked list
		const rankedTools: Array<{ tool: AiTool; score: number }> = [];
		for (const [toolId, score] of toolScores.entries()) {
			const tool = this._tools.get(toolId);
			if (tool) {
				rankedTools.push({ tool, score });
			}
		}

		// Sort by score and return tools
		return rankedTools
			.sort((a, b) => b.score - a.score)
			.map(item => item.tool);
	}

	private _applySelectionLogic(rankedTools: AiTool[], maxTools: number, context: ToolSelectionContext): AiTool[] {
		const selected: AiTool[] = [];

		// Always include high-confidence matches first
		for (const tool of rankedTools) {
			if (selected.length >= maxTools) break;

			// Apply business rules
			if (this._shouldIncludeTool(tool, selected, context)) {
				selected.push(tool);
			}
		}

		// If we have too few tools and confidence is low, add some common tools
		if (selected.length < 2 && rankedTools.length > selected.length) {
			const fallbackTools = rankedTools.filter(tool =>
				!selected.includes(tool) &&
				(tool.category === 'essential' || tool.name.includes('file') || tool.name.includes('search'))
			);

			for (const tool of fallbackTools.slice(0, maxTools - selected.length)) {
				selected.push(tool);
			}
		}

		return selected;
	}

	private _shouldIncludeTool(tool: AiTool, currentSelection: AiTool[], context: ToolSelectionContext): boolean {
		// Don't include duplicates
		if (currentSelection.some(t => t.id === tool.id)) {
			return false;
		}

		// Don't include too many tools from the same category
		if (tool.category) {
			const categoryCount = currentSelection.filter(t => t.category === tool.category).length;
			if (categoryCount >= 2) {
				return false;
			}
		}

		// Include if it's a high-priority tool
		if ((tool.priority || 1) >= 3) {
			return true;
		}

		return true;
	}

	private _calculateOverallConfidence(selectedTools: AiTool[], intentConfidence: number): number {
		if (selectedTools.length === 0) {
			return 0;
		}

		// Base confidence on intent classification
		let confidence = intentConfidence * 0.6;

		// Add confidence based on tool selection quality
		const hasHighPriorityTool = selectedTools.some(tool => (tool.priority || 1) >= 3);
		if (hasHighPriorityTool) {
			confidence += 0.2;
		}

		// Penalize if we selected too many or too few tools
		const optimalToolCount = 3;
		const toolCountPenalty = Math.abs(selectedTools.length - optimalToolCount) * 0.05;
		confidence = Math.max(0, confidence - toolCountPenalty);

		return Math.min(1, confidence);
	}

	private _generateSelectionReason(selectedTools: AiTool[], intentResult: any, selectionTime: number): string {
		const reasons: string[] = [];

		if (intentResult.intents.length > 0) {
			reasons.push(`Detected intents: ${intentResult.intents.join(', ')}`);
		}

		if (intentResult.entities.files.length > 0) {
			reasons.push(`File operations detected: ${intentResult.entities.files.length} files`);
		}

		if (intentResult.entities.urls.length > 0) {
			reasons.push(`Web operations detected: ${intentResult.entities.urls.length} URLs`);
		}

		reasons.push(`Selected ${selectedTools.length} tools in ${selectionTime}ms`);

		return reasons.join('; ');
	}

	private _cosineSimilarity(a: number[], b: number[]): number {
		if (a.length !== b.length) return 0;

		let dotProduct = 0;
		let normA = 0;
		let normB = 0;

		for (let i = 0; i < a.length; i++) {
			dotProduct += a[i] * b[i];
			normA += a[i] * a[i];
			normB += b[i] * b[i];
		}

		return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
	}

	updateToolUsage(toolId: string, wasInvoked: boolean): void {
		const metrics = this._usageMetrics.get(toolId);
		if (metrics) {
			if (wasInvoked) {
				metrics.invocationCount = (metrics.invocationCount || 0) + 1;
			}
			metrics.lastUsed = Date.now();
		}
	}

	getUsageMetrics(): ToolUsageMetrics[] {
		return Array.from(this._usageMetrics.values());
	}

	setToolEnabled(toolId: string, enabled: boolean): void {
		const tool = this._tools.get(toolId);
		if (tool) {
			tool.enabled = enabled;
			this._onDidChangeTools.fire();
			this.logService.debug(`[AiToolRegistry] Tool ${toolId} ${enabled ? 'enabled' : 'disabled'}`);
		}
	}

	clearAllTools(): void {
		this._tools.clear();
		this._usageMetrics.clear();
		this._onDidChangeTools.fire();
		this.logService.debug('[AiToolRegistry] All tools cleared');
	}
}
