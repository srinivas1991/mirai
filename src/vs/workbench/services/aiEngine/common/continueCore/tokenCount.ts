/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Extracted and adapted from Continue.dev core/llm/countTokens.ts
// Simplified token counting without external dependencies

/**
 * Rough token estimation based on character count
 * This is a simplified version that doesn't require external tokenizer libraries
 */
export function countTokens(text: string, model?: string): number {
	if (!text) {
		return 0;
	}

	// Different models have different token-to-character ratios
	// These are rough approximations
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
 * Prune text from the top to fit within token limit
 */
export function pruneTextFromTop(
	text: string,
	maxTokens: number,
	model?: string
): string {
	const currentTokens = countTokens(text, model);

	if (currentTokens <= maxTokens) {
		return text;
	}

	// Estimate how much text to remove
	const targetRatio = maxTokens / currentTokens;
	const lines = text.split('\n');
	const targetLines = Math.floor(lines.length * targetRatio);

	// Remove lines from the top
	const prunedLines = lines.slice(lines.length - targetLines);
	const prunedText = prunedLines.join('\n');

	// Double-check and further prune if necessary
	if (countTokens(prunedText, model) > maxTokens) {
		// More aggressive pruning - remove characters from the start
		const targetChars = Math.floor(prunedText.length * 0.9);
		return prunedText.slice(prunedText.length - targetChars);
	}

	return prunedText;
}

/**
 * Estimate if adding more text would exceed token limit
 */
export function wouldExceedTokenLimit(
	currentText: string,
	additionalText: string,
	maxTokens: number,
	model?: string
): boolean {
	const totalTokens = countTokens(currentText + additionalText, model);
	return totalTokens > maxTokens;
}

