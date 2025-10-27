/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { ChunkWithoutID, supportedLanguages } from './aiIndexTypes.js';

/**
 * Basic text chunker that splits text into chunks of approximately maxChunkSize tokens
 */
export async function* basicChunker(
	contents: string,
	maxChunkSize: number
): AsyncGenerator<ChunkWithoutID> {
	if (contents.trim() === '') {
		return;
	}

	const lines = contents.split('\n');
	let currentChunk = '';
	let startLine = 0;
	let currentLine = 0;

	for (const line of lines) {
		const potentialChunk = currentChunk + (currentChunk ? '\n' : '') + line;

		// Rough token estimation: ~4 characters per token
		if (potentialChunk.length / 4 > maxChunkSize && currentChunk) {
			yield {
				content: currentChunk.trim(),
				startLine,
				endLine: currentLine - 1
			};

			currentChunk = line;
			startLine = currentLine;
		} else {
			currentChunk = potentialChunk;
		}

		currentLine++;
	}

	if (currentChunk.trim()) {
		yield {
			content: currentChunk.trim(),
			startLine,
			endLine: currentLine - 1
		};
	}
}

/**
 * Code-aware chunker that tries to preserve semantic boundaries
 */
export async function* codeChunker(
	fileUri: URI,
	contents: string,
	maxChunkSize: number
): AsyncGenerator<ChunkWithoutID> {
	if (contents.trim() === '') {
		return;
	}

	const extension = getFileExtension(fileUri);

	// Files that should use basicChunker despite having language support
	const NON_CODE_EXTENSIONS = [
		'css', 'html', 'htm', 'json', 'toml', 'yaml', 'yml'
	];

	if (extension && supportedLanguages[extension] && !NON_CODE_EXTENSIONS.includes(extension)) {
		try {
			yield* smartCodeChunker(contents, maxChunkSize);
			return;
		} catch (e) {
			// Fall back to basic chunker
		}
	}

	yield* basicChunker(contents, maxChunkSize);
}

/**
 * Smart code chunker that tries to chunk by functions, classes, etc.
 */
async function* smartCodeChunker(
	contents: string,
	maxChunkSize: number
): AsyncGenerator<ChunkWithoutID> {
	const lines = contents.split('\n');
	let currentChunk = '';
	let startLine = 0;
	let currentLine = 0;
	let braceDepth = 0;
	let inFunction = false;
	// let functionStartLine = 0;

	for (const line of lines) {
		const trimmedLine = line.trim();

		// Detect function/class/method starts
		if (isFunctionStart(trimmedLine)) {
			// If we have accumulated content, yield it first
			if (currentChunk.trim() && !inFunction) {
				yield {
					content: currentChunk.trim(),
					startLine,
					endLine: currentLine - 1
				};
				currentChunk = '';
				startLine = currentLine;
			}
			inFunction = true;
			// functionStartLine = currentLine;
		}

		// Track brace depth
		braceDepth += (line.match(/\{/g) || []).length;
		braceDepth -= (line.match(/\}/g) || []).length;

		currentChunk += (currentChunk ? '\n' : '') + line;

		// Check if we should yield a chunk
		const shouldYield =
			// Rough token estimation
			(currentChunk.length / 4 > maxChunkSize) ||
			// End of function/class
			(inFunction && braceDepth === 0 && trimmedLine.includes('}'));

		if (shouldYield) {
			if (currentChunk.trim()) {
				yield {
					content: currentChunk.trim(),
					startLine,
					endLine: currentLine
				};
			}

			currentChunk = '';
			startLine = currentLine + 1;
			inFunction = false;
		}

		currentLine++;
	}

	// Yield remaining content
	if (currentChunk.trim()) {
		yield {
			content: currentChunk.trim(),
			startLine,
			endLine: currentLine - 1
		};
	}
}

function isFunctionStart(line: string): boolean {
	const patterns = [
		/^(export\s+)?(async\s+)?function\s+/,  // JavaScript/TypeScript functions
		/^(public|private|protected)?\s*(static\s+)?\w+\s*\(/,  // Method definitions
		/^class\s+\w+/,  // Class definitions
		/^interface\s+\w+/,  // Interface definitions
		/^def\s+\w+/,  // Python functions
		/^(public|private|protected)?\s*(static\s+)?\w+\s+\w+\s*\(/,  // Java/C# methods
		/^func\s+\w+/,  // Go functions
		/^fn\s+\w+/,  // Rust functions
	];

	return patterns.some(pattern => pattern.test(line));
}

function getFileExtension(uri: URI): string | undefined {
	const path = uri.path;
	const lastDot = path.lastIndexOf('.');
	if (lastDot === -1 || lastDot === path.length - 1) {
		return undefined;
	}
	return path.substring(lastDot + 1).toLowerCase();
}

/**
 * Main chunking function that determines the best chunking strategy
 */
export async function* chunkDocument(
	filepath: URI,
	contents: string,
	maxChunkSize: number,
	digest: string
): AsyncGenerator<import('./aiIndexTypes.js').Chunk> {
	let index = 0;

	for await (const chunkWithoutId of codeChunker(filepath, contents, maxChunkSize)) {
		// Skip chunks that are too large (rough token estimation)
		if (chunkWithoutId.content.length / 4 > maxChunkSize) {
			continue;
		}

		yield {
			id: `${filepath.toString()}-${index}`,
			filepath: filepath.path,
			uri: filepath,
			content: chunkWithoutId.content,
			startLine: chunkWithoutId.startLine,
			endLine: chunkWithoutId.endLine,
			digest,
			index: index++
		};
	}
}

export function shouldChunk(uri: URI, contents: string): boolean {
	if (contents.length > 1000000) {
		// Skip files larger than 1MB
		return false;
	}
	if (contents.length === 0) {
		return false;
	}

	const basename = uri.path.split('/').pop() || '';
	return basename.includes('.');
}
