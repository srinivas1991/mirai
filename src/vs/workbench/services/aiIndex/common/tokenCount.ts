/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Token counting utilities for the AI indexing system
 * Provides rough token estimation without external dependencies
 */

export function countTokens(text: string, model?: string): number {
	if (!text) {
		return 0;
	}

	// Different models have different token-to-character ratios
	let ratio = 4; // Default: ~4 characters per token

	if (model) {
		const modelLower = model.toLowerCase();
		if (modelLower.includes('gpt-4') || modelLower.includes('gpt-3.5')) {
			ratio = 4;
		} else if (modelLower.includes('claude')) {
			ratio = 3.5;
		} else if (modelLower.includes('llama') || modelLower.includes('mistral')) {
			ratio = 4.5;
		}
	}

	// More accurate estimation considering:
	// - Whitespace is typically compressed
	// - Common words are often single tokens
	// - Code has more symbols which can be multiple tokens

	const words = text.split(/\s+/).filter(w => w.length > 0);
	const totalChars = text.length;
	const avgWordLength = totalChars / Math.max(words.length, 1);

	// Adjust ratio based on content type
	if (avgWordLength > 8) {
		// Likely code with longer identifiers
		ratio *= 0.9;
	} else if (avgWordLength < 4) {
		// Likely natural language with shorter words
		ratio *= 1.1;
	}

	return Math.ceil(totalChars / ratio);
}

export async function countTokensAsync(text: string, model?: string): Promise<number> {
	// For now, just use the synchronous version
	// In the future, this could use a web worker or streaming tokenizer
	return countTokens(text, model);
}

/**
 * Check if text would exceed token limit
 */
export function exceedsTokenLimit(text: string, maxTokens: number, model?: string): boolean {
	return countTokens(text, model) > maxTokens;
}

/**
 * Truncate text to fit within token limit
 */
export function truncateToTokenLimit(text: string, maxTokens: number, model?: string): string {
	if (!exceedsTokenLimit(text, maxTokens, model)) {
		return text;
	}

	// Estimate how much text to keep
	const currentTokens = countTokens(text, model);
	const ratio = maxTokens / currentTokens;
	const targetLength = Math.floor(text.length * ratio * 0.9); // 10% buffer

	return text.substring(0, targetLength);
}








