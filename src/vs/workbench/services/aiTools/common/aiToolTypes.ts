/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Core types for AI Tools system
 */

export interface AiTool {
	id: string;
	name: string;
	description: string;
	triggerWords: string[];
	schemaPath?: string; // Path to full schema if not MCP
	mcpRef?: string; // MCP server name if it's an MCP tool
	enabled: boolean;
	category?: string;
	priority?: number;
	compactSchema?: { // Compact schema sent to LLM
		name: string;
		description: string;
		parameters: Record<string, any>;
	};
}

export interface CompactToolPayload {
	activeTools: AiTool[];
	lazyToolRefs: { toolId: string; mcpServerName?: string; schemaPath?: string }[];
	selectionMetadata: {
		confidence: number;
		selectionReason: string;
		totalAvailableTools: number;
	};
}

export interface ToolSelectionContext {
	userPrompt: string;
	workspaceContext?: {
		openFiles: string[];
		activeFile?: string;
		projectType?: string;
	};
	maxTools?: number;
}

export interface ToolSelectionResult {
	selectedTools: AiTool[];
	confidence: number;
	selectionReason: string;
}

export interface ToolUsageMetrics {
	toolId: string;
	timesUsed: number;
	selectionCount?: number; // Number of times selected for LLM
	invocationCount?: number; // Number of times actually invoked
	tokensSaved?: number; // Estimated tokens saved
	lastUsed: number; // Timestamp
	successRate: number;
	averageExecutionTime: number;
}

/**
 * Intent classification result from prompt analysis
 */
export interface IntentClassificationResult {
	/** Detected intent categories */
	intents: string[];
	/** Confidence score (0-1) */
	confidence: number;
	/** Extracted entities (files, URLs, etc.) */
	entities: {
		files: string[];
		urls: string[];
		commands: string[];
		technologies: string[];
	};
}

/**
 * Tool selection context with enhanced workspace information
 */
export interface EnhancedToolSelectionContext extends ToolSelectionContext {
	intentResult?: IntentClassificationResult;
	embeddings?: {
		promptEmbedding: number[];
		toolEmbeddings: Map<string, number[]>;
	};
}

/**
 * Tool match result with scoring
 */
export interface ToolMatch {
	tool: AiTool;
	score: number;
	matchReason: 'keyword' | 'intent' | 'embedding' | 'priority';
}

/**
 * Tool resolver reference for lazy loading
 */
export interface LazyToolRef {
	toolId: string;
	mcpServerName?: string;
	schemaPath?: string;
}

/**
 * Legacy alias for LazyToolRef
 */
export type LazyToolReference = LazyToolRef;
