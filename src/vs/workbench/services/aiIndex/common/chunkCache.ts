/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { LRUCache } from '../../../../base/common/map.js';
import { Chunk } from './aiIndexTypes.js';

export interface CacheEntry {
	chunks: Chunk[];
	timestamp: number;
	queryHash: string;
}

export class ChunkCache {
	private readonly cache: LRUCache<string, CacheEntry>;
	private static readonly DEFAULT_CACHE_SIZE = 100;
	private static readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

	constructor(maxSize: number = ChunkCache.DEFAULT_CACHE_SIZE) {
		this.cache = new LRUCache<string, CacheEntry>(maxSize);
	}

	/**
	 * Get cached search results for a query
	 */
	get(query: string, topK: number): Chunk[] | undefined {
		const key = this.getCacheKey(query, topK);
		const entry = this.cache.get(key);

		if (!entry) {
			return undefined;
		}

		// Check if entry has expired
		if (Date.now() - entry.timestamp > ChunkCache.CACHE_TTL_MS) {
			this.cache.delete(key);
			return undefined;
		}

		return entry.chunks;
	}

	/**
	 * Cache search results for a query
	 */
	set(query: string, topK: number, chunks: Chunk[]): void {
		const key = this.getCacheKey(query, topK);
		const entry: CacheEntry = {
			chunks: chunks.slice(), // Create a copy
			timestamp: Date.now(),
			queryHash: this.hashQuery(query)
		};

		this.cache.set(key, entry);
	}

	/**
	 * Invalidate cache entries for a specific file
	 */
	invalidateFile(filepath: string): void {
		const keysToDelete: string[] = [];

		for (const [key, entry] of this.cache) {
			// Check if any cached chunks are from the invalidated file
			if (entry.chunks.some(chunk => chunk.filepath === filepath)) {
				keysToDelete.push(key);
			}
		}

		for (const key of keysToDelete) {
			this.cache.delete(key);
		}
	}

	/**
	 * Clear all cached entries
	 */
	clear(): void {
		this.cache.clear();
	}

	/**
	 * Get cache statistics
	 */
	getStats(): { size: number; maxSize: number; hitRate?: number } {
		return {
			size: this.cache.size,
			maxSize: this.cache.limit,
			// Hit rate would need to be tracked separately if needed
		};
	}

	private getCacheKey(query: string, topK: number): string {
		return `${this.hashQuery(query)}-${topK}`;
	}

	private hashQuery(query: string): string {
		// Simple hash function for query strings
		let hash = 0;
		for (let i = 0; i < query.length; i++) {
			const char = query.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash; // Convert to 32-bit integer
		}
		return hash.toString(36);
	}
}

/**
 * Cache for storing file metadata to avoid repeated file system operations
 */
export class FileMetadataCache {
	private readonly cache: LRUCache<string, { hash: string; lastModified: number; size: number }>;
	private static readonly DEFAULT_CACHE_SIZE = 1000;
	private static readonly CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

	constructor(maxSize: number = FileMetadataCache.DEFAULT_CACHE_SIZE) {
		this.cache = new LRUCache(maxSize);
	}

	get(filepath: string): { hash: string; lastModified: number; size: number } | undefined {
		const entry = this.cache.get(filepath);

		if (!entry) {
			return undefined;
		}

		// Check if entry has expired
		if (Date.now() - entry.lastModified > FileMetadataCache.CACHE_TTL_MS) {
			this.cache.delete(filepath);
			return undefined;
		}

		return entry;
	}

	set(filepath: string, hash: string, lastModified: number, size: number): void {
		this.cache.set(filepath, { hash, lastModified, size });
	}

	delete(filepath: string): void {
		this.cache.delete(filepath);
	}

	clear(): void {
		this.cache.clear();
	}
}
