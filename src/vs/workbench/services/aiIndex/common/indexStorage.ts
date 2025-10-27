/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { ILogService } from '../../../../platform/log/common/log.js';

export interface StoredChunk {
	id: string;
	filepath: string;
	content: string;
	startLine: number;
	endLine: number;
	embedding?: number[];
	digest: string;
	index: number;
	lastModified: number;
}

export interface IndexMetadata {
	version: number;
	lastIndexed: number;
	fileHashes: { [filepath: string]: string };
	totalChunks: number;
	embeddingModel?: string;
}

export interface StorageStats {
	totalChunks: number;
	totalFiles: number;
	storageSize: number;
	lastIndexed: number;
}

/**
 * Local storage system for AI index chunks and metadata
 * Uses VS Code's storage service as a SQLite-like database
 */
export class IndexStorage {
	private static readonly CHUNKS_KEY_PREFIX = 'aiIndex.chunks.';
	private static readonly METADATA_KEY = 'aiIndex.metadata';
	private static readonly FILE_INDEX_KEY = 'aiIndex.fileIndex';
	private static readonly INDEX_VERSION = 2;
	private static readonly CHUNKS_PER_BATCH = 50; // Store chunks in batches for better performance

	private _metadata: IndexMetadata;
	private _fileIndex: Map<string, string[]> = new Map(); // filepath -> chunk IDs

	constructor(
		private readonly storageService: IStorageService,
		private readonly logService: ILogService
	) {
		this._metadata = this.loadMetadata();
		this._fileIndex = this.loadFileIndex();
	}

	/**
	 * Store chunks for a file
	 */
	async storeChunks(filepath: string, chunks: StoredChunk[]): Promise<void> {
		try {
			// Remove existing chunks for this file
			await this.removeChunksForFile(filepath);

			if (chunks.length === 0) {
				return;
			}

			// Store chunks in batches
			const chunkIds: string[] = [];
			const batches = this.createBatches(chunks, IndexStorage.CHUNKS_PER_BATCH);

			for (let i = 0; i < batches.length; i++) {
				const batch = batches[i];
				const batchKey = this.getBatchKey(filepath, i);

				this.storageService.store(
					batchKey,
					JSON.stringify(batch),
					StorageScope.WORKSPACE,
					StorageTarget.MACHINE
				);

				chunkIds.push(...batch.map(chunk => chunk.id));
			}

			// Update file index
			this._fileIndex.set(filepath, chunkIds);
			this.saveFileIndex();

			// Update metadata
			this._metadata.fileHashes[filepath] = chunks[0]?.digest || '';
			this._metadata.totalChunks = this.getTotalChunkCount();
			this._metadata.lastIndexed = Date.now();
			this.saveMetadata();

			this.logService.debug(`[IndexStorage] Stored ${chunks.length} chunks for ${filepath}`);

		} catch (error) {
			this.logService.error('[IndexStorage] Failed to store chunks:', error);
			throw error;
		}
	}

	/**
	 * Load chunks for a file
	 */
	async loadChunksForFile(filepath: string): Promise<StoredChunk[]> {
		try {
			const chunkIds = this._fileIndex.get(filepath);
			if (!chunkIds || chunkIds.length === 0) {
				return [];
			}

			const chunks: StoredChunk[] = [];
			const batchCount = this.getBatchCount(filepath);

			for (let i = 0; i < batchCount; i++) {
				const batchKey = this.getBatchKey(filepath, i);
				const batchData = this.storageService.get(batchKey, StorageScope.WORKSPACE);

				if (batchData) {
					const batch: StoredChunk[] = JSON.parse(batchData);
					chunks.push(...batch);
				}
			}

			return chunks;

		} catch (error) {
			this.logService.error(`[IndexStorage] Failed to load chunks for ${filepath}:`, error);
			return [];
		}
	}

	/**
	 * Load all chunks (for search operations)
	 */
	async loadAllChunks(): Promise<StoredChunk[]> {
		try {
			const allChunks: StoredChunk[] = [];

			for (const filepath of this._fileIndex.keys()) {
				const chunks = await this.loadChunksForFile(filepath);
				allChunks.push(...chunks);
			}

			return allChunks;

		} catch (error) {
			this.logService.error('[IndexStorage] Failed to load all chunks:', error);
			return [];
		}
	}

	/**
	 * Remove chunks for a specific file
	 */
	async removeChunksForFile(filepath: string): Promise<void> {
		try {
			const batchCount = this.getBatchCount(filepath);

			// Remove all batch keys for this file
			for (let i = 0; i < batchCount; i++) {
				const batchKey = this.getBatchKey(filepath, i);
				this.storageService.remove(batchKey, StorageScope.WORKSPACE);
			}

			// Update file index
			this._fileIndex.delete(filepath);
			this.saveFileIndex();

			// Update metadata
			delete this._metadata.fileHashes[filepath];
			this._metadata.totalChunks = this.getTotalChunkCount();
			this.saveMetadata();

			this.logService.debug(`[IndexStorage] Removed chunks for ${filepath}`);

		} catch (error) {
			this.logService.error(`[IndexStorage] Failed to remove chunks for ${filepath}:`, error);
			throw error;
		}
	}

	/**
	 * Check if file needs reindexing based on hash
	 */
	needsReindexing(filepath: string, currentHash: string): boolean {
		const storedHash = this._metadata.fileHashes[filepath];
		return storedHash !== currentHash;
	}

	/**
	 * Get storage statistics
	 */
	getStats(): StorageStats {
		return {
			totalChunks: this._metadata.totalChunks,
			totalFiles: Object.keys(this._metadata.fileHashes).length,
			storageSize: this.estimateStorageSize(),
			lastIndexed: this._metadata.lastIndexed
		};
	}

	/**
	 * Clear all stored data
	 */
	async clearAll(): Promise<void> {
		try {
			// Remove all chunk batches
			for (const filepath of this._fileIndex.keys()) {
				await this.removeChunksForFile(filepath);
			}

			// Clear metadata and file index
			this._metadata = {
				version: IndexStorage.INDEX_VERSION,
				lastIndexed: 0,
				fileHashes: {},
				totalChunks: 0
			};
			this._fileIndex.clear();

			this.saveMetadata();
			this.saveFileIndex();

			this.logService.info('[IndexStorage] Cleared all stored data');

		} catch (error) {
			this.logService.error('[IndexStorage] Failed to clear all data:', error);
			throw error;
		}
	}

	/**
	 * Get metadata
	 */
	getMetadata(): IndexMetadata {
		return { ...this._metadata };
	}

	private loadMetadata(): IndexMetadata {
		try {
			const metadataJson = this.storageService.get(IndexStorage.METADATA_KEY, StorageScope.WORKSPACE);
			if (metadataJson) {
				const metadata = JSON.parse(metadataJson);
				if (metadata.version === IndexStorage.INDEX_VERSION) {
					return metadata;
				}
			}
		} catch (error) {
			this.logService.warn('[IndexStorage] Failed to load metadata:', error);
		}

		return {
			version: IndexStorage.INDEX_VERSION,
			lastIndexed: 0,
			fileHashes: {},
			totalChunks: 0
		};
	}

	private saveMetadata(): void {
		try {
			this.storageService.store(
				IndexStorage.METADATA_KEY,
				JSON.stringify(this._metadata),
				StorageScope.WORKSPACE,
				StorageTarget.MACHINE
			);
		} catch (error) {
			this.logService.error('[IndexStorage] Failed to save metadata:', error);
		}
	}

	private loadFileIndex(): Map<string, string[]> {
		try {
			const indexJson = this.storageService.get(IndexStorage.FILE_INDEX_KEY, StorageScope.WORKSPACE);
			if (indexJson) {
				const indexData = JSON.parse(indexJson);
				return new Map(Object.entries(indexData));
			}
		} catch (error) {
			this.logService.warn('[IndexStorage] Failed to load file index:', error);
		}

		return new Map();
	}

	private saveFileIndex(): void {
		try {
			const indexData = Object.fromEntries(this._fileIndex);
			this.storageService.store(
				IndexStorage.FILE_INDEX_KEY,
				JSON.stringify(indexData),
				StorageScope.WORKSPACE,
				StorageTarget.MACHINE
			);
		} catch (error) {
			this.logService.error('[IndexStorage] Failed to save file index:', error);
		}
	}

	private createBatches<T>(items: T[], batchSize: number): T[][] {
		const batches: T[][] = [];
		for (let i = 0; i < items.length; i += batchSize) {
			batches.push(items.slice(i, i + batchSize));
		}
		return batches;
	}

	private getBatchKey(filepath: string, batchIndex: number): string {
		const fileHash = this.hashFilepath(filepath);
		return `${IndexStorage.CHUNKS_KEY_PREFIX}${fileHash}.${batchIndex}`;
	}

	private getBatchCount(filepath: string): number {
		const chunkIds = this._fileIndex.get(filepath);
		if (!chunkIds) {
			return 0;
		}
		return Math.ceil(chunkIds.length / IndexStorage.CHUNKS_PER_BATCH);
	}

	private getTotalChunkCount(): number {
		let total = 0;
		for (const chunkIds of this._fileIndex.values()) {
			total += chunkIds.length;
		}
		return total;
	}

	private estimateStorageSize(): number {
		// Rough estimate of storage size in bytes
		let size = 0;

		// Metadata size
		size += JSON.stringify(this._metadata).length;

		// File index size
		size += JSON.stringify(Object.fromEntries(this._fileIndex)).length;

		// Estimate chunk data size (rough approximation)
		size += this._metadata.totalChunks * 1000; // ~1KB per chunk average

		return size;
	}

	private hashFilepath(filepath: string): string {
		// Simple hash function for file paths
		let hash = 0;
		for (let i = 0; i < filepath.length; i++) {
			const char = filepath.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash; // Convert to 32-bit integer
		}
		return Math.abs(hash).toString(36);
	}
}
