/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { ITreeSitterParserService } from '../../../../editor/common/services/treeSitterParserService.js';
import { ChunkWithoutID } from './aiIndexTypes.js';
import { countTokens } from './tokenCount.js';

export interface TreeSitterChunkingOptions {
	maxChunkSize: number;
	overlapLines: number;
}

export class TreeSitterChunker {
	constructor(
		private readonly treeSitterService: ITreeSitterParserService
	) { }

	async chunkDocument(
		uri: URI,
		content: string,
		options: TreeSitterChunkingOptions
	): Promise<ChunkWithoutID[]> {
		const language = this.getLanguageFromUri(uri);

		if (!language) {
			return this.basicTextChunking(content, options.maxChunkSize);
		}

		try {
			const parser = await this.treeSitterService.getLanguage(language);
			if (!parser) {
				return this.basicTextChunking(content, options.maxChunkSize);
			}

			return await this.treeSitterChunking(content, language, options);
		} catch (error) {
			// Fallback to basic chunking if Tree-sitter fails
			return this.basicTextChunking(content, options.maxChunkSize);
		}
	}

	private async treeSitterChunking(
		content: string,
		language: string,
		options: TreeSitterChunkingOptions
	): Promise<ChunkWithoutID[]> {
		const chunks: ChunkWithoutID[] = [];
		const lines = content.split('\n');

		// Get semantic boundaries using Tree-sitter
		const boundaries = await this.getSemanticBoundaries(content, language);

		let currentChunk = '';
		let startLine = 0;
		let currentLine = 0;

		for (const boundary of boundaries) {
			const boundaryContent = lines.slice(boundary.startLine, boundary.endLine + 1).join('\n');
			const potentialChunk = currentChunk + (currentChunk ? '\n' : '') + boundaryContent;

			if (countTokens(potentialChunk) > options.maxChunkSize && currentChunk) {
				// Yield current chunk
				chunks.push({
					content: currentChunk.trim(),
					startLine,
					endLine: currentLine - 1
				});

				// Start new chunk with overlap
				const overlapStart = Math.max(0, currentLine - options.overlapLines);
				currentChunk = lines.slice(overlapStart, boundary.endLine + 1).join('\n');
				startLine = overlapStart;
			} else {
				currentChunk = potentialChunk;
				if (!currentChunk) {
					startLine = boundary.startLine;
				}
			}

			currentLine = boundary.endLine + 1;
		}

		// Add remaining content
		if (currentChunk.trim()) {
			chunks.push({
				content: currentChunk.trim(),
				startLine,
				endLine: lines.length - 1
			});
		}

		return chunks;
	}

	private async getSemanticBoundaries(content: string, language: string): Promise<Array<{ startLine: number, endLine: number }>> {
		// This would use Tree-sitter to find function/class/module boundaries
		// For now, implement a simplified version that looks for common patterns
		const lines = content.split('\n');
		const boundaries: Array<{ startLine: number, endLine: number }> = [];

		let currentStart = 0;
		let braceDepth = 0;
		let inFunction = false;

		for (let i = 0; i < lines.length; i++) {
			const line = lines[i].trim();

			// Detect function/class starts
			if (this.isFunctionOrClassStart(line, language)) {
				if (inFunction && i > currentStart) {
					boundaries.push({ startLine: currentStart, endLine: i - 1 });
				}
				currentStart = i;
				inFunction = true;
			}

			// Track brace depth for languages that use braces
			if (this.usesBraces(language)) {
				braceDepth += (line.match(/\{/g) || []).length;
				braceDepth -= (line.match(/\}/g) || []).length;

				if (inFunction && braceDepth === 0 && line.includes('}')) {
					boundaries.push({ startLine: currentStart, endLine: i });
					currentStart = i + 1;
					inFunction = false;
				}
			}

			// For Python, use indentation
			if (language === 'python' && inFunction) {
				if (line && !line.startsWith(' ') && !line.startsWith('\t') && i > currentStart + 1) {
					boundaries.push({ startLine: currentStart, endLine: i - 1 });
					currentStart = i;
					inFunction = this.isFunctionOrClassStart(line, language);
				}
			}
		}

		// Add final boundary
		if (currentStart < lines.length) {
			boundaries.push({ startLine: currentStart, endLine: lines.length - 1 });
		}

		return boundaries.length > 0 ? boundaries : [{ startLine: 0, endLine: lines.length - 1 }];
	}

	private isFunctionOrClassStart(line: string, language: string): boolean {
		const patterns: { [key: string]: RegExp[] } = {
			typescript: [
				/^(export\s+)?(async\s+)?function\s+/,
				/^(export\s+)?(abstract\s+)?class\s+/,
				/^(export\s+)?interface\s+/,
				/^(export\s+)?type\s+/,
				/^\s*(public|private|protected)?\s*(static\s+)?(async\s+)?\w+\s*\(/
			],
			javascript: [
				/^(export\s+)?(async\s+)?function\s+/,
				/^(export\s+)?class\s+/,
				/^\s*(async\s+)?\w+\s*[:=]\s*(async\s+)?\(/,
				/^\s*\w+\s*\(/
			],
			python: [
				/^def\s+\w+/,
				/^class\s+\w+/,
				/^async\s+def\s+\w+/
			],
			java: [
				/^\s*(public|private|protected)?\s*(static\s+)?(final\s+)?\w+\s+\w+\s*\(/,
				/^\s*(public|private|protected)?\s*(abstract\s+)?(final\s+)?class\s+/,
				/^\s*(public|private|protected)?\s*interface\s+/
			],
			cpp: [
				/^\w+\s+\w+\s*\(/,
				/^class\s+\w+/,
				/^struct\s+\w+/,
				/^namespace\s+\w+/
			],
			go: [
				/^func\s+(\w+\s+)?\w+\s*\(/,
				/^type\s+\w+\s+(struct|interface)/
			],
			rust: [
				/^(pub\s+)?fn\s+\w+/,
				/^(pub\s+)?struct\s+\w+/,
				/^(pub\s+)?enum\s+\w+/,
				/^(pub\s+)?trait\s+\w+/,
				/^impl\s+/
			]
		};

		const langPatterns = patterns[language] || patterns.typescript;
		return langPatterns.some(pattern => pattern.test(line));
	}

	private usesBraces(language: string): boolean {
		return ['typescript', 'javascript', 'java', 'cpp', 'csharp', 'go', 'rust'].includes(language);
	}

	private basicTextChunking(content: string, maxChunkSize: number): ChunkWithoutID[] {
		const chunks: ChunkWithoutID[] = [];
		const lines = content.split('\n');

		let currentChunk = '';
		let startLine = 0;
		let currentLine = 0;

		for (const line of lines) {
			const potentialChunk = currentChunk + (currentChunk ? '\n' : '') + line;

			if (countTokens(potentialChunk) > maxChunkSize && currentChunk) {
				chunks.push({
					content: currentChunk.trim(),
					startLine,
					endLine: currentLine - 1
				});

				currentChunk = line;
				startLine = currentLine;
			} else {
				currentChunk = potentialChunk;
			}

			currentLine++;
		}

		if (currentChunk.trim()) {
			chunks.push({
				content: currentChunk.trim(),
				startLine,
				endLine: currentLine - 1
			});
		}

		return chunks;
	}

	private getLanguageFromUri(uri: URI): string | undefined {
		const extension = uri.path.split('.').pop()?.toLowerCase();

		const extensionMap: { [key: string]: string } = {
			'ts': 'typescript',
			'tsx': 'typescript',
			'js': 'javascript',
			'jsx': 'javascript',
			'py': 'python',
			'java': 'java',
			'cpp': 'cpp',
			'cc': 'cpp',
			'cxx': 'cpp',
			'c': 'c',
			'h': 'c',
			'hpp': 'cpp',
			'cs': 'csharp',
			'go': 'go',
			'rs': 'rust',
			'php': 'php',
			'rb': 'ruby',
			'swift': 'swift',
			'kt': 'kotlin',
			'scala': 'scala'
		};

		return extension ? extensionMap[extension] : undefined;
	}
}








