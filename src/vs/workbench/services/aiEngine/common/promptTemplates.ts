/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PromptTemplate, PromptContext, ContextItem } from './aiEngineTypes.js';

export const DEFAULT_SYSTEM_MESSAGE = `You are an AI coding assistant. You help developers understand, write, and debug code.

Guidelines:
- Provide clear, concise, and accurate responses
- Include code examples when helpful
- Explain your reasoning
- If you're unsure about something, say so
- Focus on the specific question or task at hand`;

export const CODE_CONTEXT_TEMPLATE = `You are an AI coding assistant helping with a codebase. Use the provided code context to answer questions accurately.

## Codebase Context

{{#each contextItems}}
### {{name}}
{{#if description}}*{{description}}*{{/if}}

\`\`\`{{#if language}}{{language}}{{/if}}
{{content}}
\`\`\`

{{/each}}

## Instructions

Use the above code context to answer the following question. Reference specific files and functions when relevant. If the context doesn't contain enough information to fully answer the question, say so and suggest what additional information might be needed.

## Question

{{userInput}}`;

export const CHAT_TEMPLATE = `{{#if systemMessage}}{{systemMessage}}

{{/if}}{{#each messages}}{{#if (eq role "user")}}Human: {{content}}

{{else if (eq role "assistant")}}Assistant: {{content}}

{{/if}}{{/each}}Assistant: `;

export const EDIT_TEMPLATE = `You are an AI coding assistant. Your task is to help edit code based on the user's request.

{{#if currentFile}}
## Current File: {{currentFile.path}}

\`\`\`{{currentFile.language}}
{{currentFile.content}}
\`\`\`

{{/if}}{{#if selectedCode}}
## Selected Code

{{#each selectedCode}}
\`\`\`{{#if language}}{{language}}{{/if}}
{{content}}
\`\`\`
{{/each}}

{{/if}}{{#if relevantContext}}
## Relevant Context

{{#each relevantContext}}
### {{filepath}}
\`\`\`
{{content}}
\`\`\`

{{/each}}

{{/if}}## Request

{{userInput}}

## Instructions

Please provide the edited code. Make sure to:
1. Only change what's necessary to fulfill the request
2. Maintain the existing code style and patterns
3. Add comments if the changes are complex
4. Ensure the code is syntactically correct`;

export class PromptTemplateEngine {
	private static readonly templates: Map<string, PromptTemplate> = new Map([
		['default', {
			name: 'default',
			template: DEFAULT_SYSTEM_MESSAGE + '\n\n{{userInput}}',
			variables: ['userInput']
		}],
		['code-context', {
			name: 'code-context',
			template: CODE_CONTEXT_TEMPLATE,
			variables: ['contextItems', 'userInput']
		}],
		['chat', {
			name: 'chat',
			template: CHAT_TEMPLATE,
			variables: ['systemMessage', 'messages']
		}],
		['edit', {
			name: 'edit',
			template: EDIT_TEMPLATE,
			variables: ['currentFile', 'selectedCode', 'relevantContext', 'userInput']
		}]
	]);

	static getTemplate(name: string): PromptTemplate | undefined {
		return this.templates.get(name);
	}

	static getAllTemplates(): PromptTemplate[] {
		return Array.from(this.templates.values());
	}

	static renderTemplate(templateName: string, context: any): string {
		const template = this.templates.get(templateName);
		if (!template) {
			throw new Error(`Template '${templateName}' not found`);
		}

		return this.render(template.template, context);
	}

	static render(template: string, context: any): string {
		// Simple template engine - replace {{variable}} with context values
		return template.replace(/\{\{([^}]+)\}\}/g, (match, variable) => {
			const trimmed = variable.trim();

			// Handle conditionals like {{#if variable}}
			if (trimmed.startsWith('#if ')) {
				const varName = trimmed.substring(4);
				const value = this.getNestedValue(context, varName);
				return value ? '' : '{{SKIP_BLOCK}}';
			}

			// Handle each loops like {{#each array}}
			if (trimmed.startsWith('#each ')) {
				const varName = trimmed.substring(6);
				const array = this.getNestedValue(context, varName);
				if (Array.isArray(array)) {
					return '{{EACH_START}}';
				}
				return '{{SKIP_BLOCK}}';
			}

			// Handle closing tags
			if (trimmed.startsWith('/')) {
				return '';
			}

			// Handle regular variables
			const value = this.getNestedValue(context, trimmed);
			return value !== undefined ? String(value) : '';
		});
	}

	private static getNestedValue(obj: any, path: string): any {
		return path.split('.').reduce((current, key) => {
			return current && current[key] !== undefined ? current[key] : undefined;
		}, obj);
	}

	static buildCodeContextPrompt(context: PromptContext): string {
		const contextItems: ContextItem[] = [];

		// Add relevant chunks as context items
		if (context.relevantChunks) {
			for (const chunk of context.relevantChunks) {
				const filename = chunk.filepath.split('/').pop() || chunk.filepath;
				contextItems.push({
					name: `${filename} (lines ${chunk.startLine + 1}-${chunk.endLine + 1})`,
					description: chunk.filepath,
					content: chunk.content,
					uri: {
						type: 'file',
						value: chunk.filepath
					}
				});
			}
		}

		// Add selected code as context
		if (context.selectedCode) {
			for (const chunk of context.selectedCode) {
				const filename = chunk.filepath.split('/').pop() || chunk.filepath;
				contextItems.push({
					name: `Selected: ${filename} (lines ${chunk.startLine + 1}-${chunk.endLine + 1})`,
					description: `Selected code from ${chunk.filepath}`,
					content: chunk.content,
					uri: {
						type: 'file',
						value: chunk.filepath
					}
				});
			}
		}

		// Add current file if provided
		if (context.currentFile) {
			contextItems.push({
				name: `Current file: ${context.currentFile.path.split('/').pop()}`,
				description: `Full content of ${context.currentFile.path}`,
				content: context.currentFile.content
			});
		}

		return this.renderTemplate('code-context', {
			contextItems,
			userInput: context.userInput
		});
	}

	static buildChatPrompt(messages: import('./aiEngineTypes.js').ChatMessage[], systemMessage?: string): string {
		return this.renderTemplate('chat', {
			systemMessage: systemMessage || DEFAULT_SYSTEM_MESSAGE,
			messages
		});
	}

	static buildEditPrompt(context: PromptContext): string {
		return this.renderTemplate('edit', {
			currentFile: context.currentFile,
			selectedCode: context.selectedCode,
			relevantContext: context.relevantChunks,
			userInput: context.userInput
		});
	}
}
