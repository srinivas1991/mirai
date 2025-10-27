/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';

export interface Chunk {
	readonly id: string;
	readonly filepath: string;
	readonly uri: URI;
	readonly content: string;
	readonly startLine: number;
	readonly endLine: number;
	readonly embedding?: number[];
	readonly digest: string;
	readonly index: number;
}

export interface ChunkWithoutID {
	readonly content: string;
	readonly startLine: number;
	readonly endLine: number;
}

export interface IndexingProgressUpdate {
	readonly progress: number;
	readonly desc: string;
	readonly status: 'loading' | 'indexing' | 'done' | 'failed' | 'paused' | 'cancelled' | 'disabled' | 'waiting';
	readonly warnings?: string[];
	readonly shouldClearIndexes?: boolean;
	readonly debugInfo?: string;
}

export interface EmbeddingProvider {
	readonly model: string;
	readonly maxChunkSize: number;
	readonly maxBatchSize: number;
	embed(chunks: string[]): Promise<number[][]>;
}

export interface IndexTag {
	readonly directory: string;
	readonly branch: string;
	readonly artifactId: string;
}

export interface PathAndCacheKey {
	readonly path: string;
	readonly cacheKey: string;
}

export interface RefreshIndexResults {
	readonly compute: PathAndCacheKey[];
	readonly del: PathAndCacheKey[];
	readonly addTag: PathAndCacheKey[];
	readonly removeTag: PathAndCacheKey[];
}

export enum IndexResultType {
	Compute = 'compute',
	Delete = 'delete',
	AddTag = 'addTag',
	RemoveTag = 'removeTag',
	UpdateLastUpdated = 'updateLastUpdated'
}

export interface CodebaseIndex {
	readonly artifactId: string;
	update(
		tag: IndexTag,
		results: RefreshIndexResults,
		markComplete: (items: PathAndCacheKey[], resultType: IndexResultType) => Promise<void>,
		repoName?: string
	): AsyncGenerator<{ desc: string }>;
}

export interface SearchResult {
	readonly chunk: Chunk;
	readonly score: number;
}

export const supportedLanguages: { [key: string]: string } = {
	'ts': 'typescript',
	'tsx': 'tsx',
	'js': 'javascript',
	'jsx': 'jsx',
	'py': 'python',
	'java': 'java',
	'cpp': 'cpp',
	'c': 'c',
	'cs': 'csharp',
	'go': 'go',
	'rs': 'rust',
	'php': 'php',
	'rb': 'ruby',
	'swift': 'swift',
	'kt': 'kotlin',
	'scala': 'scala',
	'sh': 'bash',
	'sql': 'sql',
	'html': 'html',
	'css': 'css',
	'json': 'json',
	'yaml': 'yaml',
	'yml': 'yaml',
	'xml': 'xml',
	'md': 'markdown',
	'toml': 'toml'
};

