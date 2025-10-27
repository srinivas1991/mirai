/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IVectorDbService } from '../../vectorDb/common/vectorDbService.js';
import { IAiEmbeddingVectorService } from '../../aiEmbeddingVector/common/aiEmbeddingVectorService.js';
import { Chunk } from './aiIndexTypes.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';

/**
 * Multi-strategy retrieval pipeline similar to Continue.dev
 * Combines vector search, full-text search, and recently edited files
 */
export interface RetrievalStrategy {
	name: string;
	weight: number; // 0-1, how much of the total results this strategy should contribute
	retrieve(query: string, maxResults: number): Promise<Chunk[]>;
}

export interface RetrievalPipelineOptions {
	enableVectorSearch: boolean;
	enableFullTextSearch: boolean;
	enableRecentFilesBoost: boolean;
	vectorSearchWeight: number;    // Default: 0.5 (50%)
	fullTextSearchWeight: number;  // Default: 0.25 (25%)
	recentFilesWeight: number;     // Default: 0.25 (25%)
	maxTotalResults: number;       // Default: 25
	similarityThreshold: number;   // Default: 0.1
}

export class RetrievalPipeline {
	private static readonly DEFAULT_OPTIONS: RetrievalPipelineOptions = {
		enableVectorSearch: true,
		enableFullTextSearch: true,
		enableRecentFilesBoost: true,
		vectorSearchWeight: 0.5,
		fullTextSearchWeight: 0.25,
		recentFilesWeight: 0.25,
		maxTotalResults: 25,
		similarityThreshold: 0.1
	};

	private readonly options: RetrievalPipelineOptions;
	private readonly strategies: RetrievalStrategy[] = [];

	constructor(
		options: Partial<RetrievalPipelineOptions>,
		private readonly vectorDbService: IVectorDbService,
		private readonly embeddingService: IAiEmbeddingVectorService,
		private readonly fileService: IFileService,
		private readonly editorService: IEditorService,
		private readonly logService: ILogService
	) {
		this.options = { ...RetrievalPipeline.DEFAULT_OPTIONS, ...options };
		this._initializeStrategies();
	}

	private _initializeStrategies(): void {
		// Vector search strategy
		if (this.options.enableVectorSearch) {
			this.strategies.push({
				name: 'vector',
				weight: this.options.vectorSearchWeight,
				retrieve: this._retrieveVectorSearch.bind(this)
			});
		}

		// Full-text search strategy
		if (this.options.enableFullTextSearch) {
			this.strategies.push({
				name: 'fulltext',
				weight: this.options.fullTextSearchWeight,
				retrieve: this._retrieveFullTextSearch.bind(this)
			});
		}

		// Recently edited files strategy
		if (this.options.enableRecentFilesBoost) {
			this.strategies.push({
				name: 'recent',
				weight: this.options.recentFilesWeight,
				retrieve: this._retrieveRecentFiles.bind(this)
			});
		}
	}

	/**
	 * Run the multi-strategy retrieval pipeline
	 */
	async retrieve(query: string): Promise<Chunk[]> {
		const startTime = Date.now();
		const resultsByStrategy: Map<string, Chunk[]> = new Map();

		// Run all strategies in parallel
		const strategyPromises = this.strategies.map(async (strategy) => {
			try {
				const maxResults = Math.ceil(this.options.maxTotalResults * strategy.weight);
				const results = await strategy.retrieve(query, maxResults);
				resultsByStrategy.set(strategy.name, results);
				return results;
			} catch (error) {
				this.logService.error(`[RetrievalPipeline] Strategy ${strategy.name} failed:`, error);
				return [];
			}
		});

		const strategyResults = await Promise.all(strategyPromises);

		// Combine and deduplicate results
		const seenPaths = new Set<string>();
		const combinedResults: Array<Chunk & { strategy: string; score: number }> = [];

		for (let i = 0; i < this.strategies.length; i++) {
			const strategy = this.strategies[i];
			const results = strategyResults[i];

			for (const chunk of results) {
				const key = `${chunk.filepath}:${chunk.startLine}:${chunk.endLine}`;
				if (!seenPaths.has(key)) {
					seenPaths.add(key);
					combinedResults.push({
						...chunk,
						strategy: strategy.name,
						score: this._calculateScore(chunk, strategy.name)
					});
				}
			}
		}

		// Sort by score and limit results
		combinedResults.sort((a, b) => b.score - a.score);
		const finalResults = combinedResults.slice(0, this.options.maxTotalResults);

		const duration = Date.now() - startTime;
		this.logService.debug(`[RetrievalPipeline] Retrieved ${finalResults.length} chunks in ${duration}ms`, {
			strategies: Object.fromEntries(resultsByStrategy.entries()),
			query: query.substring(0, 100)
		});

		return finalResults.map(({ strategy, score, ...chunk }) => chunk);
	}

	/**
	 * Vector search strategy using embeddings
	 */
	private async _retrieveVectorSearch(query: string, maxResults: number): Promise<Chunk[]> {
		try {
			// Generate embedding for query
			const queryEmbeddings = await this.embeddingService.getEmbeddingVector([query], CancellationToken.None);
			const queryEmbedding = queryEmbeddings[0];
			if (!queryEmbedding) {
				this.logService.warn('[RetrievalPipeline] Failed to generate query embedding');
				return [];
			}

			// Search vector database
			const vectorResults = await this.vectorDbService.searchSimilar(
				queryEmbedding,
				maxResults,
				undefined // No path filter
			);

			// Convert to Chunk format
			return vectorResults.map(result => ({
				id: result.uuid,
				content: result.contents,
				filepath: result.path,
				startLine: result.startLine,
				endLine: result.endLine,
				index: 0,
				digest: result.uuid,
				uri: URI.file(result.path)
			}));

		} catch (error) {
			this.logService.error('[RetrievalPipeline] Vector search failed:', error);
			return [];
		}
	}

	/**
	 * Full-text search strategy using simple string matching
	 */
	private async _retrieveFullTextSearch(query: string, maxResults: number): Promise<Chunk[]> {
		// For now, this is a placeholder - in a real implementation,
		// you'd use a proper full-text search index like SQLite FTS or similar
		try {
			const stats = await this.vectorDbService.getStats();
			this.logService.debug(`[RetrievalPipeline] Full-text search not implemented yet (${stats.totalVectors} vectors available)`);
			return [];
		} catch (error) {
			this.logService.error('[RetrievalPipeline] Full-text search failed:', error);
			return [];
		}
	}

	/**
	 * Recently edited files strategy
	 */
	private async _retrieveRecentFiles(query: string, maxResults: number): Promise<Chunk[]> {
		try {
			// Get recently opened/edited files from editor service
			const recentFiles = this.editorService.getEditors(0).slice(0, maxResults);
			const chunks: Chunk[] = [];

			for (const editor of recentFiles) {
				const editorResource = editor.editor?.resource;
				if (editorResource && editorResource.scheme === 'file') {
					try {
						// Read file content
						const fileContent = await this.fileService.readFile(editorResource);
						const content = fileContent.value.toString();

						// Simple relevance check - does the file contain query terms?
						const queryTerms = query.toLowerCase().split(/\s+/);
						const fileContentLower = content.toLowerCase();
						const relevanceScore = queryTerms.reduce((score, term) => {
							return score + (fileContentLower.includes(term) ? 1 : 0);
						}, 0) / queryTerms.length;

						if (relevanceScore > 0.1) { // At least 10% of terms match
							// Create chunk from entire file (or first part if too large)
							const maxContentLength = 2000;
							const truncatedContent = content.length > maxContentLength
								? content.substring(0, maxContentLength) + '...'
								: content;

							chunks.push({
								id: `recent-${editorResource.toString()}`,
								content: truncatedContent,
								filepath: editorResource.fsPath,
								startLine: 0,
								endLine: content.split('\n').length - 1,
								index: 0,
								digest: `recent-${Date.now()}`,
								uri: editorResource
							});
						}
					} catch (error) {
						this.logService.warn(`[RetrievalPipeline] Failed to read recent file ${editorResource.fsPath}:`, error);
					}
				}
			}

			return chunks.slice(0, maxResults);

		} catch (error) {
			this.logService.error('[RetrievalPipeline] Recent files search failed:', error);
			return [];
		}
	}

	/**
	 * Calculate relevance score for a chunk based on strategy
	 */
	private _calculateScore(chunk: Chunk, strategy: string): number {
		// Base score from strategy weight
		const strategyWeight = this.strategies.find(s => s.name === strategy)?.weight || 0;

		// Additional scoring factors could be added here:
		// - File extension relevance
		// - Recency boost
		// - Size penalty for very large chunks
		// - Language-specific boosts

		return strategyWeight;
	}

	/**
	 * Get statistics about the last retrieval
	 */
	getStats(): { strategiesEnabled: string[]; totalVectors: number } {
		return {
			strategiesEnabled: this.strategies.map(s => s.name),
			totalVectors: 0 // Will be populated after vector DB integration
		};
	}
}
