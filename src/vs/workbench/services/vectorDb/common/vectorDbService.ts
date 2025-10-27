/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { Event, Emitter } from '../../../../base/common/event.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { ILogService } from '../../../../platform/log/common/log.js';

export const IVectorDbService = createDecorator<IVectorDbService>('vectorDbService');

/**
 * Vector database row structure (similar to Continue.dev's LanceDbRow)
 */
export interface VectorDbRow {
	uuid: string;
	path: string;
	cacheKey: string;
	vector: number[];
	startLine: number;
	endLine: number;
	contents: string;
	language?: string;
	branch?: string;
	directory?: string;
	lastModified: number;
}

/**
 * Search result with similarity score
 */
export interface VectorSearchResult {
	uuid: string;
	path: string;
	contents: string;
	startLine: number;
	endLine: number;
	similarity: number; // 0-1, higher is more similar
	distance: number;   // Raw distance from vector search
}

/**
 * Vector database configuration
 */
export interface VectorDbConfig {
	maxResults: number;
	similarityThreshold: number;
	vectorDimensions: number;
	enableFullTextSearch: boolean;
	enableRecentFilesBoost: boolean;
}

export interface IVectorDbService {
	readonly _serviceBrand: undefined;

	readonly onDidChangeIndex: Event<{ added: number; removed: number; updated: number }>;

	/**
	 * Add or update vectors in the database
	 */
	upsertVectors(rows: VectorDbRow[]): Promise<void>;

	/**
	 * Search for similar vectors
	 */
	searchSimilar(queryVector: number[], maxResults?: number, filterPath?: string): Promise<VectorSearchResult[]>;

	/**
	 * Remove vectors by path or uuid
	 */
	removeVectors(pathOrUuids: string[]): Promise<void>;

	/**
	 * Get all vectors for a specific file path
	 */
	getVectorsByPath(path: string): Promise<VectorDbRow[]>;

	/**
	 * Clear all vectors
	 */
	clearAll(): Promise<void>;

	/**
	 * Get database statistics
	 */
	getStats(): Promise<{ totalVectors: number; totalFiles: number; storageSize: number }>;

	/**
	 * Optimize database (defragment, rebuild indexes)
	 */
	optimize(): Promise<void>;
}

/**
 * In-memory vector database implementation with persistence
 * Similar to Continue.dev's LanceDB but using VS Code storage
 */
export class VectorDbService extends Disposable implements IVectorDbService {
	readonly _serviceBrand: undefined;

	private static readonly STORAGE_KEY = 'vectorDb.vectors';
	private static readonly CONFIG_KEY = 'vectorDb.config';
	private static readonly DEFAULT_CONFIG: VectorDbConfig = {
		maxResults: 50,
		similarityThreshold: 0.1,
		vectorDimensions: 768, // Common embedding dimension
		enableFullTextSearch: true,
		enableRecentFilesBoost: true
	};

	private readonly _onDidChangeIndex = this._register(new Emitter<{ added: number; removed: number; updated: number }>());
	readonly onDidChangeIndex = this._onDidChangeIndex.event;

	private _vectors: Map<string, VectorDbRow> = new Map(); // uuid -> VectorDbRow
	private _pathIndex: Map<string, Set<string>> = new Map(); // path -> Set<uuid>
	private _config: VectorDbConfig;
	private _isLoaded = false;

	constructor(
		@IStorageService private readonly storageService: IStorageService,
		@ILogService private readonly logService: ILogService
	) {
		super();
		this._config = { ...VectorDbService.DEFAULT_CONFIG };
		this._loadFromStorage();
	}

	private async _loadFromStorage(): Promise<void> {
		try {
			// Load configuration
			const configStr = this.storageService.get(VectorDbService.CONFIG_KEY, StorageScope.WORKSPACE);
			if (configStr) {
				this._config = { ...VectorDbService.DEFAULT_CONFIG, ...JSON.parse(configStr) };
			}

			// Load vectors
			const vectorsStr = this.storageService.get(VectorDbService.STORAGE_KEY, StorageScope.WORKSPACE);
			if (vectorsStr) {
				const vectorsData = JSON.parse(vectorsStr);
				this._vectors.clear();
				this._pathIndex.clear();

				for (const row of vectorsData) {
					this._vectors.set(row.uuid, row);

					// Build path index
					if (!this._pathIndex.has(row.path)) {
						this._pathIndex.set(row.path, new Set());
					}
					this._pathIndex.get(row.path)!.add(row.uuid);
				}

				this.logService.info(`[VectorDb] Loaded ${this._vectors.size} vectors from storage`);
			}

			this._isLoaded = true;
		} catch (error) {
			this.logService.error('[VectorDb] Failed to load from storage:', error);
			this._vectors.clear();
			this._pathIndex.clear();
			this._isLoaded = true;
		}
	}

	private async _saveToStorage(): Promise<void> {
		if (!this._isLoaded) return;

		try {
			// Save configuration
			this.storageService.store(VectorDbService.CONFIG_KEY, JSON.stringify(this._config), StorageScope.WORKSPACE, StorageTarget.MACHINE);

			// Save vectors
			const vectorsData = Array.from(this._vectors.values());
			this.storageService.store(VectorDbService.STORAGE_KEY, JSON.stringify(vectorsData), StorageScope.WORKSPACE, StorageTarget.MACHINE);

			this.logService.debug(`[VectorDb] Saved ${vectorsData.length} vectors to storage`);
		} catch (error) {
			this.logService.error('[VectorDb] Failed to save to storage:', error);
		}
	}

	async upsertVectors(rows: VectorDbRow[]): Promise<void> {
		if (!this._isLoaded) {
			await this._loadFromStorage();
		}

		let added = 0;
		let updated = 0;

		for (const row of rows) {
			const existingRow = this._vectors.get(row.uuid);

			if (existingRow) {
				// Update existing
				this._vectors.set(row.uuid, row);
				updated++;
			} else {
				// Add new
				this._vectors.set(row.uuid, row);

				// Update path index
				if (!this._pathIndex.has(row.path)) {
					this._pathIndex.set(row.path, new Set());
				}
				this._pathIndex.get(row.path)!.add(row.uuid);
				added++;
			}
		}

		await this._saveToStorage();
		this._onDidChangeIndex.fire({ added, removed: 0, updated });

		this.logService.debug(`[VectorDb] Upserted ${rows.length} vectors (${added} added, ${updated} updated)`);
	}

	async searchSimilar(queryVector: number[], maxResults = this._config.maxResults, filterPath?: string): Promise<VectorSearchResult[]> {
		if (!this._isLoaded) {
			await this._loadFromStorage();
		}

		const results: VectorSearchResult[] = [];
		const targetResults = Math.min(maxResults, this._config.maxResults);

		// Get vectors to search
		let vectorsToSearch: VectorDbRow[];
		if (filterPath) {
			const uuids = this._pathIndex.get(filterPath);
			if (!uuids) return [];
			vectorsToSearch = Array.from(uuids).map(uuid => this._vectors.get(uuid)!).filter(Boolean);
		} else {
			vectorsToSearch = Array.from(this._vectors.values());
		}

		// Calculate similarities
		for (const row of vectorsToSearch) {
			const distance = this._calculateDistance(queryVector, row.vector);
			const similarity = this._distanceToSimilarity(distance);

			if (similarity >= this._config.similarityThreshold) {
				results.push({
					uuid: row.uuid,
					path: row.path,
					contents: row.contents,
					startLine: row.startLine,
					endLine: row.endLine,
					similarity,
					distance
				});
			}
		}

		// Sort by similarity (highest first) and limit results
		results.sort((a, b) => b.similarity - a.similarity);
		return results.slice(0, targetResults);
	}

	async removeVectors(pathOrUuids: string[]): Promise<void> {
		if (!this._isLoaded) {
			await this._loadFromStorage();
		}

		let removed = 0;

		for (const pathOrUuid of pathOrUuids) {
			// Check if it's a UUID (exists in vectors map)
			if (this._vectors.has(pathOrUuid)) {
				const row = this._vectors.get(pathOrUuid)!;
				this._vectors.delete(pathOrUuid);

				// Update path index
				const pathUuids = this._pathIndex.get(row.path);
				if (pathUuids) {
					pathUuids.delete(pathOrUuid);
					if (pathUuids.size === 0) {
						this._pathIndex.delete(row.path);
					}
				}
				removed++;
			} else {
				// Treat as path - remove all vectors for this path
				const uuids = this._pathIndex.get(pathOrUuid);
				if (uuids) {
					for (const uuid of uuids) {
						this._vectors.delete(uuid);
						removed++;
					}
					this._pathIndex.delete(pathOrUuid);
				}
			}
		}

		if (removed > 0) {
			await this._saveToStorage();
			this._onDidChangeIndex.fire({ added: 0, removed, updated: 0 });
			this.logService.debug(`[VectorDb] Removed ${removed} vectors`);
		}
	}

	async getVectorsByPath(path: string): Promise<VectorDbRow[]> {
		if (!this._isLoaded) {
			await this._loadFromStorage();
		}

		const uuids = this._pathIndex.get(path);
		if (!uuids) return [];

		return Array.from(uuids).map(uuid => this._vectors.get(uuid)!).filter(Boolean);
	}

	async clearAll(): Promise<void> {
		const totalVectors = this._vectors.size;
		this._vectors.clear();
		this._pathIndex.clear();

		await this._saveToStorage();
		this._onDidChangeIndex.fire({ added: 0, removed: totalVectors, updated: 0 });

		this.logService.info(`[VectorDb] Cleared all ${totalVectors} vectors`);
	}

	async getStats(): Promise<{ totalVectors: number; totalFiles: number; storageSize: number }> {
		if (!this._isLoaded) {
			await this._loadFromStorage();
		}

		const totalVectors = this._vectors.size;
		const totalFiles = this._pathIndex.size;

		// Estimate storage size (rough calculation)
		const vectorsStr = this.storageService.get(VectorDbService.STORAGE_KEY, StorageScope.WORKSPACE) || '[]';
		const storageSize = new Blob([vectorsStr]).size;

		return { totalVectors, totalFiles, storageSize };
	}

	async optimize(): Promise<void> {
		// For now, just rebuild indexes
		this.logService.info('[VectorDb] Optimizing database...');

		// Rebuild path index
		this._pathIndex.clear();
		for (const [uuid, row] of this._vectors) {
			if (!this._pathIndex.has(row.path)) {
				this._pathIndex.set(row.path, new Set());
			}
			this._pathIndex.get(row.path)!.add(uuid);
		}

		await this._saveToStorage();
		this.logService.info('[VectorDb] Database optimization complete');
	}

	/**
	 * Calculate Euclidean distance between two vectors
	 */
	private _calculateDistance(vector1: number[], vector2: number[]): number {
		if (vector1.length !== vector2.length) {
			throw new Error(`Vector dimension mismatch: ${vector1.length} vs ${vector2.length}`);
		}

		let sum = 0;
		for (let i = 0; i < vector1.length; i++) {
			const diff = vector1[i] - vector2[i];
			sum += diff * diff;
		}
		return Math.sqrt(sum);
	}

	/**
	 * Convert distance to similarity score (0-1, higher is more similar)
	 */
	private _distanceToSimilarity(distance: number): number {
		// Use exponential decay to convert distance to similarity
		// This can be tuned based on your embedding model
		return Math.exp(-distance / 2);
	}

	override dispose(): void {
		this._saveToStorage();
		super.dispose();
	}
}
