/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CancellationToken } from '../../../../base/common/cancellation.js';
import { IAiEmbeddingVectorProvider } from '../common/aiEmbeddingVectorService.js';

/**
 * Simple built-in embedding provider using basic text features
 * This is a fallback when no extensions provide embedding services
 */
export class SimpleEmbeddingProvider implements IAiEmbeddingVectorProvider {

	async provideAiEmbeddingVector(strings: string[], token: CancellationToken): Promise<number[][]> {
		return strings.map(text => this._generateSimpleEmbedding(text));
	}

	private _generateSimpleEmbedding(text: string): number[] {
		// Simple embedding based on text features
		// This is a basic implementation - in production you'd use a real embedding model

		const features: number[] = new Array(128).fill(0); // 128-dimensional vector

		// Basic text features
		const words = text.toLowerCase().split(/\s+/);
		const chars = text.split('');

		// Feature 1-10: Character frequency (normalized)
		const charCounts: { [key: string]: number } = {};
		chars.forEach(char => charCounts[char] = (charCounts[char] || 0) + 1);

		const commonChars = ['a', 'e', 'i', 'o', 'u', 't', 'n', 's', 'r', 'l'];
		commonChars.forEach((char, i) => {
			features[i] = (charCounts[char] || 0) / chars.length;
		});

		// Feature 11-20: Word length distribution
		const wordLengths = words.map(w => w.length);
		for (let i = 1; i <= 10; i++) {
			features[10 + i - 1] = wordLengths.filter(len => len === i).length / words.length;
		}

		// Feature 21-30: Common programming keywords
		const keywords = ['function', 'class', 'const', 'let', 'var', 'if', 'else', 'for', 'while', 'return'];
		keywords.forEach((keyword, i) => {
			features[20 + i] = text.toLowerCase().includes(keyword) ? 1 : 0;
		});

		// Feature 31-40: Punctuation frequency
		const punctuation = ['{', '}', '(', ')', '[', ']', ';', ',', '.', ':'];
		punctuation.forEach((punct, i) => {
			features[30 + i] = (text.match(new RegExp('\\' + punct, 'g')) || []).length / chars.length;
		});

		// Feature 41-50: Code structure indicators
		features[40] = text.includes('import') ? 1 : 0;
		features[41] = text.includes('export') ? 1 : 0;
		features[42] = text.includes('async') ? 1 : 0;
		features[43] = text.includes('await') ? 1 : 0;
		features[44] = text.includes('Promise') ? 1 : 0;
		features[45] = text.includes('interface') ? 1 : 0;
		features[46] = text.includes('type') ? 1 : 0;
		features[47] = text.includes('extends') ? 1 : 0;
		features[48] = text.includes('implements') ? 1 : 0;
		features[49] = text.includes('constructor') ? 1 : 0;

		// Feature 51-128: Simple hash-based features for remaining dimensions
		for (let i = 50; i < 128; i++) {
			const hash = this._simpleHash(text + i.toString()) % 1000;
			features[i] = hash / 1000; // Normalize to 0-1
		}

		// Normalize the vector
		const magnitude = Math.sqrt(features.reduce((sum, val) => sum + val * val, 0));
		if (magnitude > 0) {
			return features.map(val => val / magnitude);
		}

		return features;
	}

	private _simpleHash(str: string): number {
		let hash = 0;
		for (let i = 0; i < str.length; i++) {
			const char = str.charCodeAt(i);
			hash = ((hash << 5) - hash) + char;
			hash = hash & hash; // Convert to 32-bit integer
		}
		return Math.abs(hash);
	}
}







