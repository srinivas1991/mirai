import * as vscode from 'vscode';
import { JiraApiService, JiraIssue } from './jiraApiService';

// Types for MCP-based resources
interface TemplateResource {
	id: string;
	title: string;
	content: string;
	space: string;
	url: string;
	relevanceScore: number;
}

interface KnowledgeResource {
	id: string;
	title: string;
	content: string;
	space: string;
	url: string;
	relevanceScore: number;
}

interface MCPSearchResult {
	id: string;
	title: string;
	space: string;
	url: string;
	excerpt?: string;
}

/**
 * Service for generating design documents using AI and Atlassian MCP tools
 */
export class JiraDesignServiceMCP {
	constructor(private jiraApi: JiraApiService) {
		console.log('🎨 [DesignServiceMCP] Initialized Jira Design Service with MCP integration');
	}

	/**
	 * Generate design document using Atlassian MCP server tools
	 */
	public async generateDesignWithAI(issueKey: string): Promise<void> {
		try {
			console.log(`🎨 [DesignServiceMCP] Starting design generation for ${issueKey} using MCP tools`);

			// Step 1: Check what MCP tools are available
			await this.listAvailableMCPTools();

			// Step 2: Get the Jira issue details
			const issue = await this.jiraApi.getIssue(issueKey);
			console.log(`📋 [DesignServiceMCP] Retrieved issue: ${issue.fields.summary}`);

			// Step 3: Try to use MCP tools, with fallback to direct generation
			const { templates, knowledge } = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: "Design with AI (MCP)",
				cancellable: true
			}, async (progress, token) => {
				progress.report({ message: "Checking MCP tools availability..." });

				// Try to search for templates and knowledge using MCP tools
				let templates: TemplateResource[] = [];
				let knowledge: KnowledgeResource[] = [];

				try {
					progress.report({ increment: 25, message: "Searching for design templates via MCP..." });
					templates = await this.searchDesignTemplatesWithMCP(issue, token);
				} catch (error) {
					console.warn(`⚠️ [DesignServiceMCP] Template search failed, continuing without templates:`, error);
				}

				try {
					progress.report({ increment: 50, message: "Gathering knowledge base via MCP..." });
					knowledge = await this.searchRelatedKnowledgeWithMCP(issue, token);
				} catch (error) {
					console.warn(`⚠️ [DesignServiceMCP] Knowledge search failed, continuing without knowledge:`, error);
				}

				progress.report({ increment: 25, message: "Preparing AI request..." });
				return { templates, knowledge };
			});

			// Step 4: Generate design prompt regardless of MCP tool availability
			if (templates.length === 0 && knowledge.length === 0) {
				console.log(`🤔 [DesignServiceMCP] No MCP resources found, generating design prompt without Confluence context`);
				vscode.window.showInformationMessage(
					`MCP tools unavailable or returned no results. Generating design document without Confluence templates.`,
					'Continue'
				);
			}

			// Step 5: Send to AI chat with found resources (or empty arrays)
			await this.sendDesignRequestToAI(issue, templates, knowledge);

		} catch (error) {
			console.error('❌ [DesignServiceMCP] Error:', error);
			vscode.window.showErrorMessage(`Failed to generate design with MCP: ${error instanceof Error ? error.message : 'Unknown error'}`);
		}
	}

	/**
	 * List available MCP tools for debugging
	 */
	private async listAvailableMCPTools(): Promise<void> {
		try {
			console.log(`🔍 [DesignServiceMCP] Checking available MCP tools...`);

			// Try to get available tools from VS Code's language model tools
			// This is a diagnostic to help understand what tools are available
			const availableTools = await vscode.commands.executeCommand('workbench.action.chat.listTools') as any[];

			if (availableTools && availableTools.length > 0) {
				console.log(`✅ [DesignServiceMCP] Found ${availableTools.length} available tools:`);
				availableTools.forEach((tool, index) => {
					console.log(`   ${index + 1}. ${tool.name || tool.id || 'Unknown'} - ${tool.description || 'No description'}`);
				});
			} else {
				console.log(`⚠️ [DesignServiceMCP] No MCP tools found or command not available`);
			}
		} catch (error) {
			console.log(`⚠️ [DesignServiceMCP] Could not list MCP tools:`, error);
		}
	}

	/**
	 * Search for design templates using Confluence MCP tools
	 */
	private async searchDesignTemplatesWithMCP(issue: JiraIssue, token: vscode.CancellationToken): Promise<TemplateResource[]> {
		const templates: TemplateResource[] = [];

		try {
			// Build search queries for templates
			const templateQueries = this.buildTemplateQueries(issue);

			for (const query of templateQueries) {
				if (token.isCancellationRequested) break;

				try {
					console.log(`🔍 [DesignServiceMCP] Searching templates with MCP: ${query}`);

					// Try different possible tool names for Confluence search
					const possibleToolNames = [
						'confluence_search',
						'confluence-search',
						'search_confluence',
						'atlassian_confluence_search',
						'confluence.search'
					];

					let result: vscode.LanguageModelToolResult | null = null;
					let usedToolName = '';

					for (const toolName of possibleToolNames) {
						try {
							result = await vscode.lm.invokeTool(toolName, {
								input: {
									query: query,
									type: 'page',
									limit: 5
								},
								toolInvocationToken: undefined
							}, token);
							usedToolName = toolName;
							console.log(`✅ [DesignServiceMCP] Successfully used MCP tool: ${toolName}`);
							break;
						} catch (toolError: any) {
							if (toolError.message && toolError.message.includes('was not contributed')) {
								console.log(`⚠️ [DesignServiceMCP] Tool ${toolName} not available, trying next...`);
								continue;
							} else {
								console.warn(`⚠️ [DesignServiceMCP] Tool ${toolName} failed:`, toolError);
								throw toolError; // Re-throw non-availability errors
							}
						}
					}

					if (!result) {
						throw new Error('No Confluence search tools available from MCP server');
					}

					// Parse MCP tool result
					const searchResults = this.parseMCPSearchResult(result);

					for (const page of searchResults) {
						if (this.isDesignTemplate(page)) {
							// Get full content using MCP tool
							const content = await this.getPageContentWithMCP(page.id, token);

							templates.push({
								id: page.id,
								title: page.title,
								content: this.extractRelevantContent(content),
								space: page.space,
								url: page.url,
								relevanceScore: this.calculateRelevanceScore(page, issue)
							});
						}
					}
				} catch (error) {
					console.warn(`⚠️ [DesignServiceMCP] Template search failed for query "${query}":`, error);
					// Continue with next query instead of failing completely
				}
			}

			// Sort by relevance and limit results
			templates.sort((a, b) => b.relevanceScore - a.relevanceScore);
			console.log(`📋 [DesignServiceMCP] Found ${templates.length} design templates using MCP`);

		} catch (error) {
			console.error('❌ [DesignServiceMCP] Template search error:', error);
			throw error; // Re-throw to be caught by the caller
		}

		return templates.slice(0, 3); // Limit to top 3 templates
	}

	/**
	 * Search for related knowledge using Confluence MCP tools
	 */
	private async searchRelatedKnowledgeWithMCP(issue: JiraIssue, token: vscode.CancellationToken): Promise<KnowledgeResource[]> {
		const knowledge: KnowledgeResource[] = [];

		try {
			// Build search queries for knowledge
			const knowledgeQueries = this.buildKnowledgeQueries(issue);

			for (const query of knowledgeQueries) {
				if (token.isCancellationRequested) break;

				try {
					console.log(`🔍 [DesignServiceMCP] Searching knowledge with MCP: ${query}`);

					// Try different possible tool names for Confluence search
					const possibleToolNames = [
						'confluence_search',
						'confluence-search',
						'search_confluence',
						'atlassian_confluence_search',
						'confluence.search'
					];

					let result: vscode.LanguageModelToolResult | null = null;

					for (const toolName of possibleToolNames) {
						try {
							result = await vscode.lm.invokeTool(toolName, {
								input: {
									query: query,
									limit: 3
								},
								toolInvocationToken: undefined
							}, token);
							console.log(`✅ [DesignServiceMCP] Successfully used MCP tool: ${toolName}`);
							break;
						} catch (toolError: any) {
							if (toolError.message && toolError.message.includes('was not contributed')) {
								continue; // Try next tool name
							} else {
								throw toolError; // Re-throw non-availability errors
							}
						}
					}

					if (!result) {
						throw new Error('No Confluence search tools available from MCP server');
					}

					// Parse MCP tool result
					const searchResults = this.parseMCPSearchResult(result);

					for (const page of searchResults) {
						// Avoid duplicates
						if (!knowledge.find(k => k.id === page.id)) {
							// Get relevant content snippet using MCP tool
							const content = await this.getPageContentWithMCP(page.id, token);

							knowledge.push({
								id: page.id,
								title: page.title,
								content: this.extractRelevantContent(content),
								space: page.space,
								url: page.url,
								relevanceScore: this.calculateRelevanceScore(page, issue)
							});
						}
					}
				} catch (error) {
					console.warn(`⚠️ [DesignServiceMCP] Knowledge search failed for query "${query}":`, error);
					// Continue with next query instead of failing completely
				}
			}

			// Sort by relevance
			knowledge.sort((a, b) => b.relevanceScore - a.relevanceScore);
			console.log(`📚 [DesignServiceMCP] Found ${knowledge.length} knowledge resources using MCP`);

		} catch (error) {
			console.error('❌ [DesignServiceMCP] Knowledge search error:', error);
			throw error; // Re-throw to be caught by the caller
		}

		return knowledge.slice(0, 5); // Limit to top 5 knowledge items
	}

	/**
	 * Get page content using Confluence MCP tools
	 */
	private async getPageContentWithMCP(pageId: string, token: vscode.CancellationToken): Promise<string> {
		try {
			console.log(`📄 [DesignServiceMCP] Fetching page content via MCP: ${pageId}`);

			// Try different possible tool names for getting Confluence page content
			const possibleToolNames = [
				'confluence_get_page',
				'confluence-get-page',
				'get_confluence_page',
				'atlassian_confluence_get_page',
				'confluence.get_page',
				'confluence_page'
			];

			let result: vscode.LanguageModelToolResult | null = null;

			for (const toolName of possibleToolNames) {
				try {
					result = await vscode.lm.invokeTool(toolName, {
						input: {
							pageId: pageId,
							expand: 'body.storage'
						},
						toolInvocationToken: undefined
					}, token);
					console.log(`✅ [DesignServiceMCP] Successfully used MCP tool: ${toolName}`);
					break;
				} catch (toolError: any) {
					if (toolError.message && toolError.message.includes('was not contributed')) {
						continue; // Try next tool name
					} else {
						console.warn(`⚠️ [DesignServiceMCP] Tool ${toolName} failed:`, toolError);
						throw toolError; // Re-throw non-availability errors
					}
				}
			}

			if (!result) {
				console.warn(`⚠️ [DesignServiceMCP] No page content tools available, returning empty content`);
				return '';
			}

			return this.parseMCPContentResult(result);
		} catch (error) {
			console.warn(`⚠️ [DesignServiceMCP] Failed to get page content via MCP for ${pageId}:`, error);
			return '';
		}
	}

	/**
	 * Parse MCP search result into structured format
	 */
	private parseMCPSearchResult(result: vscode.LanguageModelToolResult): MCPSearchResult[] {
		try {
			// Extract content from MCP tool result
			const content = result.content.map(item => {
				if (typeof item === 'object' && item !== null && 'value' in item) {
					return (item as any).value;
				}
				return String(item);
			}).join('');
			const parsed = JSON.parse(content);

			// Handle different possible response formats
			if (parsed.results) {
				return parsed.results.map((item: any) => ({
					id: item.id,
					title: item.title,
					space: item.space?.name || item.space || 'Unknown',
					url: item._links?.webui || item.url || '',
					excerpt: item.excerpt || ''
				}));
			}

			return [];
		} catch (error) {
			console.warn('⚠️ [DesignServiceMCP] Failed to parse MCP search result:', error);
			return [];
		}
	}

	/**
	 * Parse MCP content result
	 */
	private parseMCPContentResult(result: vscode.LanguageModelToolResult): string {
		try {
			const content = result.content.map(item => {
				if (typeof item === 'object' && item !== null && 'value' in item) {
					return (item as any).value;
				}
				return String(item);
			}).join('');
			const parsed = JSON.parse(content);

			// Extract content from different possible formats
			return parsed.body?.storage?.value ||
				parsed.body?.view?.value ||
				parsed.content ||
				content;
		} catch (error) {
			console.warn('⚠️ [DesignServiceMCP] Failed to parse MCP content result:', error);
			return result.content.map(item => {
				if (typeof item === 'object' && item !== null && 'value' in item) {
					return (item as any).value;
				}
				return String(item);
			}).join('');
		}
	}

	/**
	 * Build search queries for design templates
	 */
	private buildTemplateQueries(issue: JiraIssue): string[] {
		const queries: string[] = [];
		const summary = issue.fields.summary || '';
		const description = issue.fields.description || '';

		// Extract key terms
		const keyTerms = this.extractKeyTerms(summary + ' ' + description);

		// Template-specific searches
		queries.push('title:"design template" OR title:"template"');
		queries.push('title:"architecture template" OR title:"system design"');
		queries.push('title:"technical design" OR title:"design document"');

		// Context-specific template searches
		if (keyTerms.length > 0) {
			const mainTerms = keyTerms.slice(0, 2).join(' ');
			queries.push(`title:"template" AND text:"${mainTerms}"`);
			queries.push(`title:"design" AND text:"${mainTerms}"`);
		}

		// Project-specific searches
		if (issue.fields.project?.key) {
			queries.push(`title:"template" AND text:"${issue.fields.project.key}"`);
		}

		return queries.slice(0, 5); // Limit to 5 queries
	}

	/**
	 * Build search queries for knowledge base
	 */
	private buildKnowledgeQueries(issue: JiraIssue): string[] {
		const queries: string[] = [];
		const summary = issue.fields.summary || '';
		const description = issue.fields.description || '';

		// Extract key terms
		const keyTerms = this.extractKeyTerms(summary + ' ' + description);

		// Build searches based on key terms
		for (const term of keyTerms.slice(0, 3)) {
			if (term.length >= 3) {
				queries.push(`text:"${term}"`);
			}
		}

		// Combined searches
		if (keyTerms.length >= 2) {
			const combinedTerms = keyTerms.slice(0, 2).join(' ');
			queries.push(`text:"${combinedTerms}"`);
		}

		// Component-based searches
		if (issue.fields.components && issue.fields.components.length > 0) {
			const componentNames = issue.fields.components.map((c: any) => c.name).join(' ');
			queries.push(`text:"${componentNames}"`);
		}

		return queries.slice(0, 4); // Limit to 4 queries
	}

	/**
	 * Extract key terms from text
	 */
	private extractKeyTerms(text: string): string[] {
		// Remove common words and extract meaningful terms
		const commonWords = ['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should'];

		return text
			.toLowerCase()
			.replace(/[^\w\s]/g, ' ')
			.split(/\s+/)
			.filter(word => word.length > 2 && !commonWords.includes(word))
			.slice(0, 10); // Limit to 10 key terms
	}

	/**
	 * Check if a page is likely a design template
	 */
	private isDesignTemplate(page: MCPSearchResult): boolean {
		const title = page.title.toLowerCase();
		const templateKeywords = ['template', 'design template', 'architecture template', 'system design template', 'technical design template'];

		return templateKeywords.some(keyword => title.includes(keyword));
	}

	/**
	 * Calculate relevance score for a page
	 */
	private calculateRelevanceScore(page: MCPSearchResult, issue: JiraIssue): number {
		let score = 0;
		const title = page.title.toLowerCase();
		const summary = issue.fields.summary.toLowerCase();
		const description = (issue.fields.description || '').toLowerCase();

		// Title matches
		const summaryWords = summary.split(/\s+/);
		for (const word of summaryWords) {
			if (word.length > 2 && title.includes(word)) {
				score += 2;
			}
		}

		// Description matches
		const descriptionWords = description.split(/\s+/).slice(0, 20); // First 20 words
		for (const word of descriptionWords) {
			if (word.length > 2 && title.includes(word)) {
				score += 1;
			}
		}

		// Template bonus
		if (this.isDesignTemplate(page)) {
			score += 5;
		}

		return score;
	}

	/**
	 * Extract relevant content from page content
	 */
	private extractRelevantContent(content: string): string {
		// Remove HTML tags and extract meaningful content
		const cleaned = content
			.replace(/<[^>]*>/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();

		// Return first 1000 characters
		return cleaned.length > 1000 ? cleaned.substring(0, 1000) + '...' : cleaned;
	}

	/**
	 * Handle case when no resources are found
	 */
	private async handleNoResourcesFound(issue: JiraIssue): Promise<void> {
		const choice = await vscode.window.showInformationMessage(
			`No design templates or knowledge base articles found for "${issue.fields.summary}".`,
			'Generate Without Templates', 'Provide URLs Manually', 'Cancel'
		);

		if (choice === 'Generate Without Templates') {
			await this.sendDesignRequestToAI(issue, [], []);
		} else if (choice === 'Provide URLs Manually') {
			await this.askForUserResources(issue);
		}
	}

	/**
	 * Ask user to provide resource URLs manually
	 */
	private async askForUserResources(issue: JiraIssue): Promise<void> {
		const templateUrl = await vscode.window.showInputBox({
			prompt: 'Enter a Confluence template URL (optional)',
			placeHolder: 'https://your-instance.atlassian.net/wiki/spaces/...'
		});

		const knowledgeUrls = await vscode.window.showInputBox({
			prompt: 'Enter knowledge base URLs separated by commas (optional)',
			placeHolder: 'https://url1, https://url2, ...'
		});

		const templates: TemplateResource[] = [];
		const knowledge: KnowledgeResource[] = [];

		// Fetch user-provided template
		if (templateUrl && templateUrl.trim()) {
			try {
				const content = await this.fetchUserProvidedContent(templateUrl.trim());
				templates.push({
					id: 'user-provided-template',
					title: 'User Provided Template',
					content,
					space: 'User Provided',
					url: templateUrl.trim(),
					relevanceScore: 10
				});
			} catch (error) {
				console.warn('⚠️ [DesignServiceMCP] Failed to fetch user template:', error);
			}
		}

		// Fetch user-provided knowledge
		if (knowledgeUrls && knowledgeUrls.trim()) {
			const urls = knowledgeUrls.split(',').map(url => url.trim()).filter(url => url);
			for (const url of urls.slice(0, 3)) { // Limit to 3 URLs
				try {
					const content = await this.fetchUserProvidedContent(url);
					knowledge.push({
						id: `user-provided-${knowledge.length}`,
						title: 'User Provided Knowledge',
						content,
						space: 'User Provided',
						url,
						relevanceScore: 8
					});
				} catch (error) {
					console.warn(`⚠️ [DesignServiceMCP] Failed to fetch user knowledge from ${url}:`, error);
				}
			}
		}

		await this.sendDesignRequestToAI(issue, templates, knowledge);
	}

	/**
	 * Fetch content from user-provided URL using MCP tools
	 */
	private async fetchUserProvidedContent(url: string): Promise<string> {
		try {
			// Extract page ID from Confluence URL
			const pageIdMatch = url.match(/\/pages\/(\d+)/);
			if (pageIdMatch) {
				const pageId = pageIdMatch[1];
				const cancellationToken = new vscode.CancellationTokenSource().token;
				return await this.getPageContentWithMCP(pageId, cancellationToken);
			}

			// If we can't extract page ID, return empty content
			return '';
		} catch (error) {
			throw new Error(`Failed to fetch content from ${url}: ${error instanceof Error ? error.message : 'Unknown error'}`);
		}
	}

	/**
	 * Send design request to AI chat
	 */
	private async sendDesignRequestToAI(issue: JiraIssue, templates: TemplateResource[], knowledge: KnowledgeResource[]): Promise<void> {
		try {
			// Prepare the AI prompt
			const prompt = this.buildDesignPrompt(issue, templates, knowledge);

			// Use the same pattern as other Jira AI features for Mirai chat integration
			try {
				await vscode.commands.executeCommand('void.openSidebar');
				await vscode.commands.executeCommand('void.sendChatMessage', prompt);
				vscode.window.showInformationMessage(`Design generation request for ${issue.key} sent to Mirai chat! 💬`);
			} catch (commandError) {
				// Fallback: copy to clipboard and notify user
				await vscode.env.clipboard.writeText(prompt);
				vscode.window.showInformationMessage(
					`Design generation request for ${issue.key} copied to clipboard! Please paste it into Mirai's chat. 📋`,
					'Open Mirai Chat'
				).then(action => {
					if (action === 'Open Mirai Chat') {
						vscode.commands.executeCommand('void.openSidebar');
					}
				});
			}

			console.log(`✅ [DesignServiceMCP] Design request sent to Mirai chat for ${issue.key}`);

		} catch (error) {
			console.error('❌ [DesignServiceMCP] Failed to send to AI chat:', error);
			vscode.window.showErrorMessage(`Failed to send design request to chat: ${error instanceof Error ? error.message : 'Unknown error'}`);
		}
	}

	/**
	 * Build the AI design prompt
	 */
	private buildDesignPrompt(issue: JiraIssue, templates: TemplateResource[], knowledge: KnowledgeResource[]): string {
		let prompt = `# Design Document Generation Request

## Jira Issue Details
- **Key**: ${issue.key}
- **Summary**: ${issue.fields.summary}
- **Type**: ${issue.fields.issuetype.name}
- **Priority**: ${issue.fields.priority?.name || 'Not set'}
- **Status**: ${issue.fields.status.name}
- **Project**: ${issue.fields.project.name} (${issue.fields.project.key})

`;

		if (issue.fields.description) {
			prompt += `## Description
${issue.fields.description}

`;
		}

		if (issue.fields.components && issue.fields.components.length > 0) {
			prompt += `## Components
${issue.fields.components.map((c: any) => `- ${c.name}`).join('\n')}

`;
		}

		if (templates.length > 0) {
			prompt += `## Available Design Templates (${templates.length})
`;
			templates.forEach((template, index) => {
				prompt += `### Template ${index + 1}: ${template.title}
- **Space**: ${template.space}
- **URL**: ${template.url}
- **Relevance Score**: ${template.relevanceScore}

**Content Preview:**
\`\`\`
${template.content.substring(0, 500)}${template.content.length > 500 ? '...' : ''}
\`\`\`

`;
			});
		}

		if (knowledge.length > 0) {
			prompt += `## Related Knowledge Base (${knowledge.length} articles)
`;
			knowledge.forEach((kb, index) => {
				prompt += `### Knowledge ${index + 1}: ${kb.title}
- **Space**: ${kb.space}
- **URL**: ${kb.url}
- **Relevance Score**: ${kb.relevanceScore}

**Content Preview:**
\`\`\`
${kb.content.substring(0, 300)}${kb.content.length > 300 ? '...' : ''}
\`\`\`

`;
			});
		}

		prompt += `## Request

Please create a comprehensive design document for the above Jira issue using the following guidelines:

1. **Use the provided templates** as a structural foundation when available
2. **Incorporate relevant knowledge** from the knowledge base articles
3. **Address the specific requirements** mentioned in the Jira issue
4. **Include the following sections** (adapt based on templates):
   - Executive Summary
   - Problem Statement
   - Solution Overview
   - Technical Architecture
   - Implementation Plan
   - Risk Assessment
   - Success Criteria

5. **Format the output** as a well-structured Markdown document
6. **Reference the source materials** when using information from templates or knowledge base

Generate a professional design document that can be used by the development team to implement the solution described in ${issue.key}.`;

		return prompt;
	}
}
