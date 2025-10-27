/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Chunk } from '../../aiIndex/common/aiIndexTypes.js';

export interface ChatMessage {
	readonly role: 'system' | 'user' | 'assistant';
	readonly content: string;
}

export interface AICompletion {
	readonly content: string;
	readonly model?: string;
	readonly usage?: {
		promptTokens: number;
		completionTokens: number;
		totalTokens: number;
	};
}

export interface StreamingCompletion {
	readonly stream: AsyncIterable<string>;
	readonly model?: string;
}

export interface PromptTemplate {
	readonly name: string;
	readonly template: string;
	readonly variables: string[];
}

export interface ContextItem {
	readonly name: string;
	readonly description: string;
	readonly content: string;
	readonly uri?: {
		type: 'file';
		value: string;
	};
}

export interface LLMProvider {
	readonly name: string;
	readonly model: string;
	complete(prompt: string): Promise<AICompletion>;
	streamComplete?(prompt: string): Promise<StreamingCompletion>;
	chat(messages: ChatMessage[]): Promise<AICompletion>;
	streamChat?(messages: ChatMessage[]): Promise<StreamingCompletion>;
}

export interface PromptContext {
	readonly userInput: string;
	readonly selectedCode?: Chunk[];
	readonly relevantChunks?: Chunk[];
	readonly currentFile?: {
		path: string;
		content: string;
		language: string;
	};
	readonly workspaceInfo?: {
		name: string;
		folders: string[];
	};
}

