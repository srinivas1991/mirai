import * as vscode from 'vscode';
import { JiraApiService, JiraIssue } from './jiraApiService';

interface MCPSearchResult {
	id: string;
	title: string;
	space: string;
	url: string;
	excerpt: string;
}

interface SprintContextResource {
	id: string;
	title: string;
	content: string;
	space: string;
	url: string;
	type: 'retrospective' | 'planning' | 'documentation' | 'metrics' | 'general';
	relevanceScore: number;
}

export class JiraSprintServiceMCP {
	constructor(private jiraApi: JiraApiService) {
		console.log('🏃 [SprintServiceMCP] Initialized Jira Sprint Service with MCP integration');
	}

	/**
	 * Analyze sprint with MCP-enhanced context from Confluence
	 */
	public async analyzeSprintWithMCP(sprintId: string, sprintName: string): Promise<void> {
		try {
			console.log(`🏃 [SprintServiceMCP] Starting MCP-enhanced sprint analysis for: ${sprintName}`);

			// Step 1: Check what MCP tools are available
			await this.listAvailableMCPTools();

			// Step 2: Get sprint issues from Jira
			const sprintIssues = await this.getSprintIssues(sprintId, sprintName);

			// Step 3: Gather sprint context from Confluence using MCP tools
			const sprintContext = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: `Analyzing Sprint "${sprintName}" with MCP`,
				cancellable: true
			}, async (progress, token) => {
				progress.report({ message: "Checking MCP tools availability..." });

				let contextResources: SprintContextResource[] = [];

				try {
					progress.report({ increment: 20, message: "Searching for sprint retrospectives..." });
					const retrospectives = await this.searchSprintRetrospectives(sprintName, sprintIssues, token);
					contextResources.push(...retrospectives);
				} catch (error) {
					console.warn(`⚠️ [SprintServiceMCP] Retrospective search failed:`, error);
				}

				try {
					progress.report({ increment: 20, message: "Searching for sprint planning docs..." });
					const planning = await this.searchSprintPlanning(sprintName, sprintIssues, token);
					contextResources.push(...planning);
				} catch (error) {
					console.warn(`⚠️ [SprintServiceMCP] Planning search failed:`, error);
				}

				try {
					progress.report({ increment: 20, message: "Searching for team documentation..." });
					const teamDocs = await this.searchTeamDocumentation(sprintName, sprintIssues, token);
					contextResources.push(...teamDocs);
				} catch (error) {
					console.warn(`⚠️ [SprintServiceMCP] Team docs search failed:`, error);
				}

				try {
					progress.report({ increment: 20, message: "Searching for sprint metrics..." });
					const metrics = await this.searchSprintMetrics(sprintName, sprintIssues, token);
					contextResources.push(...metrics);
				} catch (error) {
					console.warn(`⚠️ [SprintServiceMCP] Metrics search failed:`, error);
				}

				progress.report({ increment: 20, message: "Preparing comprehensive analysis..." });
				return contextResources;
			});

			// Step 4: Generate enhanced sprint analysis
			await this.sendSprintAnalysisToAI(sprintName, sprintIssues, sprintContext);

		} catch (error) {
			console.error('❌ [SprintServiceMCP] Error:', error);
			vscode.window.showErrorMessage(`Failed to analyze sprint with MCP: ${error instanceof Error ? error.message : 'Unknown error'}`);
		}
	}

	/**
	 * Get all issues in a sprint
	 */
	private async getSprintIssues(sprintId: string, sprintName: string): Promise<JiraIssue[]> {
		try {
			let sprintJQL: string;

			if (sprintId === 'no-sprint') {
				sprintJQL = `sprint is EMPTY ORDER BY updated DESC`;
			} else {
				// Query for issues in the specific sprint
				const sprintQueries = [
					`sprint = ${sprintId}`,
					`"Sprint" = ${sprintId}`,
					`cf[10020] = ${sprintId}`,
					`cf[10010] = ${sprintId}`,
					`cf[10016] = ${sprintId}`
				];
				sprintJQL = `(${sprintQueries.join(' OR ')}) ORDER BY updated DESC`;
			}

			console.log(`[SprintServiceMCP] Fetching issues for sprint "${sprintName}" with JQL:`, sprintJQL);

			const issuesResponse = await this.jiraApi.getIssues(sprintJQL, 100);
			const sprintIssues = issuesResponse.issues;

			console.log(`[SprintServiceMCP] Found ${sprintIssues.length} issues in sprint "${sprintName}"`);
			return sprintIssues;
		} catch (error) {
			console.error(`❌ [SprintServiceMCP] Failed to get sprint issues:`, error);
			throw error;
		}
	}

	/**
	 * List available MCP tools for debugging
	 */
	private async listAvailableMCPTools(): Promise<void> {
		try {
			console.log(`🔍 [SprintServiceMCP] Checking available MCP tools...`);

			const availableTools = await vscode.commands.executeCommand('workbench.action.chat.listTools') as any[];

			if (availableTools && availableTools.length > 0) {
				console.log(`✅ [SprintServiceMCP] Found ${availableTools.length} available tools:`);
				availableTools.forEach((tool, index) => {
					console.log(`   ${index + 1}. ${tool.name || tool.id || 'Unknown'} - ${tool.description || 'No description'}`);
				});
			} else {
				console.log(`⚠️ [SprintServiceMCP] No MCP tools found or command not available`);
			}
		} catch (error) {
			console.log(`⚠️ [SprintServiceMCP] Could not list MCP tools:`, error);
		}
	}

	/**
	 * Search for sprint retrospective documents
	 */
	private async searchSprintRetrospectives(sprintName: string, sprintIssues: JiraIssue[], token: vscode.CancellationToken): Promise<SprintContextResource[]> {
		const retrospectives: SprintContextResource[] = [];

		const queries = [
			`title~"${sprintName}" AND title~"retrospective"`,
			`title~"${sprintName}" AND title~"retro"`,
			`text~"${sprintName}" AND text~"retrospective"`,
			`title~"retrospective" AND text~"sprint"`,
			`title~"lessons learned" AND text~"sprint"`
		];

		for (const query of queries) {
			if (token.isCancellationRequested) break;

			try {
				const searchResults = await this.searchConfluenceWithMCP(query, token);

				for (const result of searchResults) {
					if (this.isRetrospectiveContent(result)) {
						const content = await this.getPageContentWithMCP(result.id, token);
						retrospectives.push({
							id: result.id,
							title: result.title,
							content: this.extractRelevantContent(content),
							space: result.space,
							url: result.url,
							type: 'retrospective',
							relevanceScore: this.calculateSprintRelevanceScore(result, sprintName, sprintIssues)
						});
					}
				}
			} catch (error) {
				console.warn(`⚠️ [SprintServiceMCP] Retrospective search failed for query "${query}":`, error);
			}
		}

		return retrospectives.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 3);
	}

	/**
	 * Search for sprint planning documents
	 */
	private async searchSprintPlanning(sprintName: string, sprintIssues: JiraIssue[], token: vscode.CancellationToken): Promise<SprintContextResource[]> {
		const planning: SprintContextResource[] = [];

		const queries = [
			`title~"${sprintName}" AND title~"planning"`,
			`title~"${sprintName}" AND title~"plan"`,
			`text~"${sprintName}" AND text~"planning"`,
			`title~"sprint planning"`,
			`title~"sprint goals" AND text~"${sprintName}"`
		];

		for (const query of queries) {
			if (token.isCancellationRequested) break;

			try {
				const searchResults = await this.searchConfluenceWithMCP(query, token);

				for (const result of searchResults) {
					if (this.isPlanningContent(result)) {
						const content = await this.getPageContentWithMCP(result.id, token);
						planning.push({
							id: result.id,
							title: result.title,
							content: this.extractRelevantContent(content),
							space: result.space,
							url: result.url,
							type: 'planning',
							relevanceScore: this.calculateSprintRelevanceScore(result, sprintName, sprintIssues)
						});
					}
				}
			} catch (error) {
				console.warn(`⚠️ [SprintServiceMCP] Planning search failed for query "${query}":`, error);
			}
		}

		return planning.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 3);
	}

	/**
	 * Search for team documentation relevant to the sprint
	 */
	private async searchTeamDocumentation(sprintName: string, sprintIssues: JiraIssue[], token: vscode.CancellationToken): Promise<SprintContextResource[]> {
		const teamDocs: SprintContextResource[] = [];

		// Get project keys from sprint issues
		const projectKeys = [...new Set(sprintIssues.map(issue => issue.fields.project.key))];

		const queries = [
			...projectKeys.map(key => `text~"${key}" AND title~"documentation"`),
			...projectKeys.map(key => `text~"${key}" AND title~"process"`),
			`title~"team process"`,
			`title~"development process"`,
			`title~"definition of done"`,
			`title~"team guidelines"`
		];

		for (const query of queries) {
			if (token.isCancellationRequested) break;

			try {
				const searchResults = await this.searchConfluenceWithMCP(query, token);

				for (const result of searchResults) {
					if (this.isTeamDocumentation(result)) {
						const content = await this.getPageContentWithMCP(result.id, token);
						teamDocs.push({
							id: result.id,
							title: result.title,
							content: this.extractRelevantContent(content),
							space: result.space,
							url: result.url,
							type: 'documentation',
							relevanceScore: this.calculateSprintRelevanceScore(result, sprintName, sprintIssues)
						});
					}
				}
			} catch (error) {
				console.warn(`⚠️ [SprintServiceMCP] Team docs search failed for query "${query}":`, error);
			}
		}

		return teamDocs.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 2);
	}

	/**
	 * Search for sprint metrics and velocity information
	 */
	private async searchSprintMetrics(sprintName: string, sprintIssues: JiraIssue[], token: vscode.CancellationToken): Promise<SprintContextResource[]> {
		const metrics: SprintContextResource[] = [];

		const queries = [
			`title~"velocity" AND text~"sprint"`,
			`title~"metrics" AND text~"sprint"`,
			`title~"burndown" AND text~"sprint"`,
			`title~"team performance"`,
			`title~"sprint report"`
		];

		for (const query of queries) {
			if (token.isCancellationRequested) break;

			try {
				const searchResults = await this.searchConfluenceWithMCP(query, token);

				for (const result of searchResults) {
					if (this.isMetricsContent(result)) {
						const content = await this.getPageContentWithMCP(result.id, token);
						metrics.push({
							id: result.id,
							title: result.title,
							content: this.extractRelevantContent(content),
							space: result.space,
							url: result.url,
							type: 'metrics',
							relevanceScore: this.calculateSprintRelevanceScore(result, sprintName, sprintIssues)
						});
					}
				}
			} catch (error) {
				console.warn(`⚠️ [SprintServiceMCP] Metrics search failed for query "${query}":`, error);
			}
		}

		return metrics.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 2);
	}

	/**
	 * Generic Confluence search using MCP tools with fallback
	 */
	private async searchConfluenceWithMCP(query: string, token: vscode.CancellationToken): Promise<MCPSearchResult[]> {
		const possibleToolNames = [
			'confluence_search',
			'confluence-search',
			'search_confluence',
			'atlassian_confluence_search',
			'confluence.search'
		];

		for (const toolName of possibleToolNames) {
			try {
				const result = await vscode.lm.invokeTool(toolName, {
					input: {
						query: query,
						limit: 5
					},
					toolInvocationToken: undefined
				}, token);

				return this.parseMCPSearchResult(result);
			} catch (toolError: any) {
				if (toolError.message && toolError.message.includes('was not contributed')) {
					continue; // Try next tool name
				} else {
					throw toolError; // Re-throw non-availability errors
				}
			}
		}

		throw new Error('No Confluence search tools available from MCP server');
	}

	/**
	 * Get page content using MCP tools with fallback
	 */
	private async getPageContentWithMCP(pageId: string, token: vscode.CancellationToken): Promise<string> {
		const possibleToolNames = [
			'confluence_get_page',
			'confluence-get-page',
			'get_confluence_page',
			'atlassian_confluence_get_page',
			'confluence.get_page',
			'confluence_page'
		];

		for (const toolName of possibleToolNames) {
			try {
				const result = await vscode.lm.invokeTool(toolName, {
					input: {
						pageId: pageId,
						expand: 'body.storage'
					},
					toolInvocationToken: undefined
				}, token);

				return this.parseMCPContentResult(result);
			} catch (toolError: any) {
				if (toolError.message && toolError.message.includes('was not contributed')) {
					continue; // Try next tool name
				} else {
					console.warn(`⚠️ [SprintServiceMCP] Tool ${toolName} failed:`, toolError);
					throw toolError;
				}
			}
		}

		console.warn(`⚠️ [SprintServiceMCP] No page content tools available, returning empty content`);
		return '';
	}

	/**
	 * Parse MCP search result into structured format
	 */
	private parseMCPSearchResult(result: vscode.LanguageModelToolResult): MCPSearchResult[] {
		try {
			const content = result.content.map(item => {
				if (typeof item === 'object' && item !== null && 'value' in item) {
					return (item as any).value;
				}
				return String(item);
			}).join('');
			const parsed = JSON.parse(content);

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
			console.warn('⚠️ [SprintServiceMCP] Failed to parse MCP search result:', error);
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

			return parsed.body?.storage?.value ||
				parsed.body?.view?.value ||
				parsed.content ||
				content;
		} catch (error) {
			console.warn('⚠️ [SprintServiceMCP] Failed to parse MCP content result:', error);
			return result.content.map(item => {
				if (typeof item === 'object' && item !== null && 'value' in item) {
					return (item as any).value;
				}
				return String(item);
			}).join('');
		}
	}

	/**
	 * Check if content is retrospective-related
	 */
	private isRetrospectiveContent(result: MCPSearchResult): boolean {
		const title = result.title.toLowerCase();
		const excerpt = result.excerpt.toLowerCase();

		const retroKeywords = ['retrospective', 'retro', 'lessons learned', 'what went well', 'action items', 'improvement'];
		return retroKeywords.some(keyword => title.includes(keyword) || excerpt.includes(keyword));
	}

	/**
	 * Check if content is planning-related
	 */
	private isPlanningContent(result: MCPSearchResult): boolean {
		const title = result.title.toLowerCase();
		const excerpt = result.excerpt.toLowerCase();

		const planningKeywords = ['planning', 'plan', 'goals', 'objectives', 'commitment', 'capacity'];
		return planningKeywords.some(keyword => title.includes(keyword) || excerpt.includes(keyword));
	}

	/**
	 * Check if content is team documentation
	 */
	private isTeamDocumentation(result: MCPSearchResult): boolean {
		const title = result.title.toLowerCase();
		const excerpt = result.excerpt.toLowerCase();

		const docKeywords = ['documentation', 'process', 'guidelines', 'definition of done', 'standards', 'practices'];
		return docKeywords.some(keyword => title.includes(keyword) || excerpt.includes(keyword));
	}

	/**
	 * Check if content is metrics-related
	 */
	private isMetricsContent(result: MCPSearchResult): boolean {
		const title = result.title.toLowerCase();
		const excerpt = result.excerpt.toLowerCase();

		const metricsKeywords = ['velocity', 'metrics', 'burndown', 'performance', 'report', 'analytics'];
		return metricsKeywords.some(keyword => title.includes(keyword) || excerpt.includes(keyword));
	}

	/**
	 * Calculate relevance score for sprint context
	 */
	private calculateSprintRelevanceScore(result: MCPSearchResult, sprintName: string, sprintIssues: JiraIssue[]): number {
		let score = 0;
		const title = result.title.toLowerCase();
		const excerpt = result.excerpt.toLowerCase();

		// Sprint name match
		if (title.includes(sprintName.toLowerCase())) score += 50;
		if (excerpt.includes(sprintName.toLowerCase())) score += 30;

		// Project relevance
		const projectKeys = sprintIssues.map(issue => issue.fields.project.key.toLowerCase());
		for (const projectKey of projectKeys) {
			if (title.includes(projectKey) || excerpt.includes(projectKey)) {
				score += 20;
			}
		}

		// Recency (if we can determine from title/excerpt)
		const currentYear = new Date().getFullYear().toString();
		if (title.includes(currentYear) || excerpt.includes(currentYear)) score += 10;

		return score;
	}

	/**
	 * Extract relevant content snippet
	 */
	private extractRelevantContent(content: string): string {
		// Remove HTML tags and extract meaningful content
		const cleanContent = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

		// Return first 500 characters
		return cleanContent.length > 500 ? cleanContent.substring(0, 500) + '...' : cleanContent;
	}

	/**
	 * Send enhanced sprint analysis to AI chat
	 */
	private async sendSprintAnalysisToAI(sprintName: string, sprintIssues: JiraIssue[], contextResources: SprintContextResource[]): Promise<void> {
		try {
			const prompt = this.buildSprintAnalysisPrompt(sprintName, sprintIssues, contextResources);

			// Use the same pattern as other Jira AI features for Mirai chat integration
			try {
				await vscode.commands.executeCommand('void.openSidebar');
				await vscode.commands.executeCommand('void.sendChatMessage', prompt);
				vscode.window.showInformationMessage(`Enhanced sprint analysis for "${sprintName}" sent to Mirai chat! 💬`);
			} catch (commandError) {
				// Fallback: copy to clipboard and notify user
				await vscode.env.clipboard.writeText(prompt);
				vscode.window.showInformationMessage(
					`Enhanced sprint analysis for "${sprintName}" copied to clipboard! Please paste it into Mirai's chat. 📋`,
					'Open Mirai Chat'
				).then(action => {
					if (action === 'Open Mirai Chat') {
						vscode.commands.executeCommand('void.openSidebar');
					}
				});
			}

			console.log(`✅ [SprintServiceMCP] Enhanced sprint analysis sent to Mirai chat for "${sprintName}"`);

		} catch (error) {
			console.error('❌ [SprintServiceMCP] Failed to send to AI chat:', error);
			vscode.window.showErrorMessage(`Failed to send sprint analysis to chat: ${error instanceof Error ? error.message : 'Unknown error'}`);
		}
	}

	/**
	 * Build comprehensive sprint analysis prompt
	 */
	private buildSprintAnalysisPrompt(sprintName: string, sprintIssues: JiraIssue[], contextResources: SprintContextResource[]): string {
		let prompt = `# 🏃 Enhanced Sprint Analysis: "${sprintName}" (MCP-Powered)\n\n`;

		// Sprint Overview
		prompt += `## 📊 Sprint Overview\n`;
		prompt += `**Sprint Name:** ${sprintName}\n`;
		prompt += `**Total Issues:** ${sprintIssues.length}\n\n`;

		// Sprint Issues Analysis
		prompt += `## 📋 Sprint Issues Analysis\n`;
		const statusBreakdown = this.analyzeSprintIssues(sprintIssues);
		prompt += statusBreakdown + '\n\n';

		// Confluence Context (if available)
		if (contextResources.length > 0) {
			prompt += `## 📚 Confluence Context (via MCP)\n`;
			prompt += `Found ${contextResources.length} relevant documents:\n\n`;

			// Group by type
			const groupedResources = this.groupResourcesByType(contextResources);

			for (const [type, resources] of Object.entries(groupedResources)) {
				if (resources.length > 0) {
					prompt += `### ${this.getTypeIcon(type)} ${this.getTypeTitle(type)}\n`;
					for (const resource of resources) {
						prompt += `**${resource.title}** (${resource.space})\n`;
						prompt += `${resource.content}\n`;
						prompt += `[View in Confluence](${resource.url})\n\n`;
					}
				}
			}
		} else {
			prompt += `## ⚠️ Confluence Context\n`;
			prompt += `No additional context found from Confluence (MCP tools may be unavailable).\n\n`;
		}

		// Analysis Request
		prompt += `## 🎯 Comprehensive Sprint Analysis Request\n\n`;
		prompt += `Based on the sprint data and Confluence context above, please provide:\n\n`;
		prompt += `### 📈 Sprint Health Analysis\n`;
		prompt += `1. **Overall Sprint Progress** - Current completion status and trajectory\n`;
		prompt += `2. **Velocity Assessment** - How does this sprint compare to historical performance?\n`;
		prompt += `3. **Risk Assessment** - What blockers or challenges are evident?\n\n`;

		prompt += `### 👥 Team Performance Insights\n`;
		prompt += `4. **Workload Distribution** - Is work balanced across team members?\n`;
		prompt += `5. **Issue Type Analysis** - Story vs bug vs task distribution and implications\n`;
		prompt += `6. **Priority Management** - Are high-priority items being addressed?\n\n`;

		prompt += `### 🔍 Process & Quality Insights\n`;
		prompt += `7. **Process Adherence** - Based on team documentation, are processes being followed?\n`;
		prompt += `8. **Retrospective Learnings** - What lessons from past retrospectives apply?\n`;
		prompt += `9. **Improvement Opportunities** - Specific recommendations for this sprint\n\n`;

		prompt += `### 📊 Actionable Recommendations\n`;
		prompt += `10. **Immediate Actions** - What should the team do this sprint?\n`;
		prompt += `11. **Future Planning** - How can insights inform next sprint planning?\n`;
		prompt += `12. **Metrics to Track** - What should be measured going forward?\n\n`;

		if (contextResources.length > 0) {
			prompt += `**Note:** This analysis includes enhanced context from ${contextResources.length} Confluence documents retrieved via MCP tools, providing deeper insights into team processes, historical performance, and documented practices.\n`;
		}

		return prompt;
	}

	/**
	 * Analyze sprint issues and create summary
	 */
	private analyzeSprintIssues(issues: JiraIssue[]): string {
		const statusBreakdown: Record<string, number> = {};
		const priorityBreakdown: Record<string, number> = {};
		const typeBreakdown: Record<string, number> = {};
		const assigneeBreakdown: Record<string, number> = {};

		issues.forEach(issue => {
			// Status
			const status = issue.fields.status.name;
			statusBreakdown[status] = (statusBreakdown[status] || 0) + 1;

			// Priority
			const priority = issue.fields.priority?.name || 'None';
			priorityBreakdown[priority] = (priorityBreakdown[priority] || 0) + 1;

			// Type
			const type = issue.fields.issuetype.name;
			typeBreakdown[type] = (typeBreakdown[type] || 0) + 1;

			// Assignee
			const assignee = issue.fields.assignee?.displayName || 'Unassigned';
			assigneeBreakdown[assignee] = (assigneeBreakdown[assignee] || 0) + 1;
		});

		let analysis = `**Status Breakdown:**\n`;
		Object.entries(statusBreakdown).forEach(([status, count]) => {
			analysis += `- ${status}: ${count} issues\n`;
		});

		analysis += `\n**Priority Breakdown:**\n`;
		Object.entries(priorityBreakdown).forEach(([priority, count]) => {
			analysis += `- ${priority}: ${count} issues\n`;
		});

		analysis += `\n**Issue Type Breakdown:**\n`;
		Object.entries(typeBreakdown).forEach(([type, count]) => {
			analysis += `- ${type}: ${count} issues\n`;
		});

		analysis += `\n**Assignee Breakdown:**\n`;
		Object.entries(assigneeBreakdown).forEach(([assignee, count]) => {
			analysis += `- ${assignee}: ${count} issues\n`;
		});

		return analysis;
	}

	/**
	 * Group resources by type
	 */
	private groupResourcesByType(resources: SprintContextResource[]): Record<string, SprintContextResource[]> {
		const grouped: Record<string, SprintContextResource[]> = {
			retrospective: [],
			planning: [],
			documentation: [],
			metrics: [],
			general: []
		};

		resources.forEach(resource => {
			grouped[resource.type].push(resource);
		});

		return grouped;
	}

	/**
	 * Get icon for resource type
	 */
	private getTypeIcon(type: string): string {
		const icons: Record<string, string> = {
			retrospective: '🔍',
			planning: '📋',
			documentation: '📚',
			metrics: '📊',
			general: '📄'
		};
		return icons[type] || '📄';
	}

	/**
	 * Get title for resource type
	 */
	private getTypeTitle(type: string): string {
		const titles: Record<string, string> = {
			retrospective: 'Sprint Retrospectives',
			planning: 'Sprint Planning',
			documentation: 'Team Documentation',
			metrics: 'Sprint Metrics',
			general: 'General Context'
		};
		return titles[type] || 'General Context';
	}
}


