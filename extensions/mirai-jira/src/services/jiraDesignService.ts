import * as vscode from 'vscode';
import { JiraApiService, JiraIssue } from './jiraApiService';
import { ConfluenceApiService, ConfluenceTemplate, ConfluenceKnowledge } from './confluenceApiService';

export class JiraDesignService {
	constructor(
		private jiraApi: JiraApiService,
		private confluenceApi: ConfluenceApiService
	) {
		console.log('🎨 [DesignService] Initialized Jira Design Service');
	}

	/**
	 * Generate design document with AI using Confluence templates and knowledge
	 */
	public async generateDesignWithAI(issueKey: string): Promise<void> {
		try {
			console.log(`🎨 [DesignService] Starting design generation for ${issueKey}`);

			// Check if Confluence is configured
			if (!this.confluenceApi.isConfigured()) {
				const config = vscode.workspace.getConfiguration('mirai-jira');
				const jiraBaseUrl = config.get<string>('baseUrl') || config.get<string>('siteUrl');
				const accessToken = config.get<string>('oauthAccessToken');

				let errorMessage = 'Confluence integration not configured properly.\n\n';

				if (!jiraBaseUrl) {
					errorMessage += '❌ Jira URL not configured (checked baseUrl and siteUrl)\n';
				} else {
					errorMessage += `✅ Jira URL: ${jiraBaseUrl}\n`;
				}

				if (!accessToken) {
					errorMessage += '❌ OAuth access token not found\n';
				} else {
					errorMessage += '✅ OAuth access token present\n';
				}

				errorMessage += '\nPossible solutions:\n';
				errorMessage += '1. Ensure you have authenticated with Jira OAuth\n';
				errorMessage += '2. Check that your OAuth scopes include Confluence permissions\n';
				errorMessage += '3. Verify your Atlassian instance has both Jira and Confluence enabled';

				vscode.window.showWarningMessage(
					errorMessage,
					'Test Confluence Access', 'OAuth Setup Guide'
				).then(async action => {
					if (action === 'Test Confluence Access') {
						const testResult = await this.confluenceApi.testConfluenceAccess();
						const message = testResult.success
							? `✅ Confluence access test passed!\nPages accessible: ${testResult.details?.totalPages || 0}`
							: `❌ Confluence access test failed: ${testResult.error}`;
						vscode.window.showInformationMessage(message);
					} else if (action === 'OAuth Setup Guide') {
						vscode.env.openExternal(vscode.Uri.parse('https://developer.atlassian.com/cloud/confluence/rest/'));
					}
				});
				return;
			}

			// Test Confluence access before proceeding
			console.log(`🧪 [DesignService] Testing Confluence access before proceeding...`);
			const accessTest = await this.confluenceApi.testConfluenceAccess();

			if (!accessTest.success) {
				const choice = await vscode.window.showWarningMessage(
					`Confluence access failed: ${accessTest.error}\n\nWould you like to generate a design document without Confluence templates?`,
					'Generate Without Confluence', 'Provide URLs Manually', 'Cancel'
				);

				if (choice === 'Generate Without Confluence') {
					// Get issue first
					const issue = await this.jiraApi.getIssue(issueKey);
					await this.sendDesignRequestToAI(issue, [], []);
					return;
				} else if (choice === 'Provide URLs Manually') {
					const issue = await this.jiraApi.getIssue(issueKey);
					await this.handleNoResourcesFound(issue);
					return;
				}
				// If Cancel, just return
				return;
			}

			// Show progress indicator
			const result = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: `Generating design for ${issueKey}`,
				cancellable: false
			}, async (progress) => {
				// Step 1: Fetch Jira ticket details
				progress.report({ increment: 20, message: 'Fetching ticket details...' });
				const issue = await this.jiraApi.getIssue(issueKey);

				// Step 2: Search for design templates
				progress.report({ increment: 40, message: 'Searching design templates...' });
				const templates = await this.findDesignTemplates();

				// Step 3: Search for related knowledge
				progress.report({ increment: 40, message: 'Gathering domain knowledge...' });
				const knowledge = await this.searchRelatedKnowledge(issue);

				progress.report({ increment: 0, message: 'Search complete!' });

				return { issue, templates, knowledge };
			});

			// Handle results outside of progress dialog to avoid blocking user input
			const { issue, templates, knowledge } = result;

			// Check if we found any templates or knowledge
			if (templates.length === 0 && knowledge.length === 0) {
				await this.handleNoResourcesFound(issue);
				return;
			} else if (templates.length === 0) {
				// No templates but found knowledge - ask if user wants to provide template
				const userWantsTemplate = await vscode.window.showInformationMessage(
					`Found ${knowledge.length} related knowledge articles but no design templates. Would you like to provide a design template URL?`,
					'Provide Template', 'Continue Without Template'
				);

				if (userWantsTemplate === 'Provide Template') {
					const templateUrl = await this.askForTemplateUrl();
					if (templateUrl) {
						const userTemplate = await this.fetchUserProvidedTemplate(templateUrl);
						if (userTemplate) {
							templates.push(userTemplate);
						}
					}
				}
			} else if (knowledge.length === 0) {
				// Found templates but no knowledge - ask if user wants to provide knowledge
				const userWantsKnowledge = await vscode.window.showInformationMessage(
					`Found ${templates.length} design templates but no related knowledge. Would you like to provide additional context URLs?`,
					'Provide Context', 'Continue Without Context'
				);

				if (userWantsKnowledge === 'Provide Context') {
					const contextUrls = await this.askForKnowledgeUrls();
					if (contextUrls.length > 0) {
						const userKnowledge = await this.fetchUserProvidedKnowledge(contextUrls);
						knowledge.push(...userKnowledge);
					}
				}
			}

			// Generate AI prompt and send to chat
			await this.sendDesignRequestToAI(issue, templates, knowledge);

		} catch (error) {
			console.error(`[DesignService] Failed to generate design for ${issueKey}:`, error);
			vscode.window.showErrorMessage(`Failed to generate design: ${error}`);
		}
	}

	/**
	 * Find design templates from Confluence
	 */
	private async findDesignTemplates(): Promise<ConfluenceTemplate[]> {
		try {
			const templates = await this.confluenceApi.findDesignTemplates();
			console.log(`🎨 [DesignService] Found ${templates.length} design templates`);
			return templates;
		} catch (error) {
			console.warn('[DesignService] Failed to find design templates:', error);
			// Return empty array to continue with knowledge search
			return [];
		}
	}

	/**
	 * Search for related knowledge in Confluence
	 */
	private async searchRelatedKnowledge(issue: JiraIssue): Promise<ConfluenceKnowledge[]> {
		try {
			const knowledge = await this.confluenceApi.searchRelatedKnowledge(issue);
			console.log(`🎨 [DesignService] Found ${knowledge.length} relevant knowledge articles`);
			return knowledge;
		} catch (error) {
			console.warn('[DesignService] Failed to search related knowledge:', error);
			// Return empty array to continue with template-only generation
			return [];
		}
	}

	/**
	 * Send design request to AI chat
	 */
	private async sendDesignRequestToAI(
		issue: JiraIssue,
		templates: ConfluenceTemplate[],
		knowledge: ConfluenceKnowledge[]
	): Promise<void> {
		const aiPrompt = this.buildDesignPrompt(issue, templates, knowledge);

		try {
			// Send to Void chat for AI processing
			await vscode.commands.executeCommand('void.openSidebar');
			await vscode.commands.executeCommand('void.sendChatMessage', aiPrompt);

			vscode.window.showInformationMessage(
				`🎨 Design generation for ${issue.key} sent to AI chat! Check the AI's design document.`,
				'View Chat'
			).then(action => {
				if (action === 'View Chat') {
					vscode.commands.executeCommand('void.openSidebar');
				}
			});
		} catch (commandError) {
			// Fallback: copy to clipboard
			await vscode.env.clipboard.writeText(aiPrompt);
			vscode.window.showInformationMessage(
				`Design generation request copied to clipboard! Paste it into Void chat.`,
				'Open Void Chat'
			).then(action => {
				if (action === 'Open Void Chat') {
					vscode.commands.executeCommand('void.openSidebar');
				}
			});
		}
	}

	/**
	 * Build comprehensive AI prompt for design generation
	 */
	private buildDesignPrompt(
		issue: JiraIssue,
		templates: ConfluenceTemplate[],
		knowledge: ConfluenceKnowledge[]
	): string {
		const ticketContext = this.buildTicketContext(issue);
		const templateContext = this.buildTemplateContext(templates);
		const knowledgeContext = this.buildKnowledgeContext(knowledge);

		return `# 🎨 Design Document Generation Request

## JIRA TICKET TO DESIGN
${ticketContext}

${templateContext}

${knowledgeContext}

## 🎯 DESIGN GENERATION TASK

Please create a comprehensive design document for this Jira ticket using the following approach:

### 1. **Structure & Format**
${templates.length > 0
				? '- Use the design template structures found in Confluence as a guide\n- Follow proven patterns and sections from existing design documents\n- Maintain consistency with organizational design standards'
				: '- Create a well-structured design document with standard sections:\n  - Overview & Requirements\n  - System Architecture\n  - Technical Specifications\n  - Implementation Plan\n  - Testing Strategy\n  - Risk Assessment'
			}

### 2. **Content Requirements**
- **Address all requirements** from the Jira ticket description
- **Incorporate domain knowledge** from related Confluence pages
- **Consider existing constraints** and architectural patterns
- **Provide actionable implementation guidance**
- **Include technical specifications** relevant to the ticket components

### 3. **Design Document Sections**
Please include these sections in your design:

1. **Executive Summary**
   - Brief overview of what needs to be designed
   - Key objectives and success criteria

2. **Requirements Analysis**
   - Functional requirements from the ticket
   - Non-functional requirements (performance, security, etc.)
   - Constraints and assumptions

3. **System Architecture**
   - High-level architecture overview
   - Component interactions
   - Data flow diagrams (described textually)

4. **Technical Specifications**
   - Detailed technical requirements
   - API specifications (if applicable)
   - Database schema changes (if applicable)
   - Integration points

5. **Implementation Plan**
   - Development phases
   - Task breakdown
   - Dependencies and prerequisites
   - Estimated timeline

6. **Testing Strategy**
   - Unit testing approach
   - Integration testing plan
   - User acceptance criteria

7. **Risk Assessment**
   - Potential risks and mitigation strategies
   - Technical challenges
   - Dependencies on external systems

8. **Conclusion & Next Steps**
   - Summary of the design approach
   - Immediate next actions
   - Long-term considerations

### 4. **Output Format**
- Use clear markdown formatting
- Include code snippets where relevant
- Add diagrams descriptions (ASCII art if helpful)
- Make it ready to copy into a Confluence page

### 5. **Context Integration**
- Reference relevant existing documentation found in Confluence
- Build upon established patterns and practices
- Ensure consistency with project architecture

Please generate a comprehensive, professional design document that addresses all aspects of the Jira ticket while leveraging the available templates and domain knowledge.`;
	}

	/**
	 * Build ticket context section
	 */
	private buildTicketContext(issue: JiraIssue): string {
		const components = issue.fields.components?.map((c: any) => c.name).join(', ') || 'None';
		const labels = issue.fields.labels?.join(', ') || 'None';
		const assignee = issue.fields.assignee?.displayName || 'Unassigned';
		const reporter = issue.fields.reporter?.displayName || 'Unknown';
		const priority = issue.fields.priority?.name || 'Unknown';
		const status = issue.fields.status?.name || 'Unknown';

		return `**Issue:** ${issue.key} - ${issue.fields.summary}
**Type:** ${issue.fields.issuetype?.name || 'Unknown'}
**Priority:** ${priority}
**Status:** ${status}
**Assignee:** ${assignee}
**Reporter:** ${reporter}
**Components:** ${components}
**Labels:** ${labels}

**Description:**
${this.extractTextFromDescription(issue.fields.description)}

**Project:** ${issue.fields.project?.name || 'Unknown'} (${issue.fields.project?.key || 'Unknown'})
**Issue URL:** ${this.buildJiraUrl(issue.key)}`;
	}

	/**
	 * Build template context section
	 */
	private buildTemplateContext(templates: ConfluenceTemplate[]): string {
		if (templates.length === 0) {
			return `## 📋 DESIGN TEMPLATES
No design templates found in Confluence. Will use standard design document structure.`;
		}

		let context = `## 📋 DESIGN TEMPLATES FOUND (${templates.length})

The following design templates were found in Confluence to guide the structure:

`;

		templates.forEach((template, index) => {
			context += `### Template ${index + 1}: ${template.title}
**Space:** ${template.space}
**URL:** ${template.url}

**Template Structure/Content:**
${this.extractTemplateStructure(template.content)}

---

`;
		});

		return context;
	}

	/**
	 * Build knowledge context section
	 */
	private buildKnowledgeContext(knowledge: ConfluenceKnowledge[]): string {
		if (knowledge.length === 0) {
			return `## 📚 RELATED KNOWLEDGE
No related knowledge found in Confluence. Design will be based on ticket requirements only.`;
		}

		let context = `## 📚 RELATED CONFLUENCE KNOWLEDGE (${knowledge.length} articles)

The following relevant information was found in Confluence:

`;

		knowledge.forEach((article, index) => {
			context += `### ${index + 1}. ${article.title}
**Space:** ${article.space}
**Relevance Score:** ${article.relevanceScore}
**URL:** ${article.url}

**Content Summary:**
${article.content}

---

`;
		});

		return context;
	}

	/**
	 * Extract template structure from HTML content
	 */
	private extractTemplateStructure(htmlContent: string, maxLength: number = 800): string {
		// Extract headers and structure from HTML
		const headers = htmlContent.match(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi) || [];
		const cleanHeaders = headers.map(h => h.replace(/<[^>]*>/g, '').trim()).filter(h => h.length > 0);

		if (cleanHeaders.length > 0) {
			let structure = 'Template Structure:\n';
			cleanHeaders.forEach((header, index) => {
				structure += `${index + 1}. ${header}\n`;
			});

			// Add some content context
			const textContent = htmlContent
				.replace(/<[^>]*>/g, ' ')
				.replace(/\s+/g, ' ')
				.trim()
				.substring(0, maxLength);

			structure += `\nContent Preview:\n${textContent}${textContent.length >= maxLength ? '...' : ''}`;
			return structure;
		}

		// Fallback: just extract text content
		const textContent = htmlContent
			.replace(/<[^>]*>/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();

		return textContent.length > maxLength
			? textContent.substring(0, maxLength) + '...'
			: textContent;
	}

	/**
	 * Extract text from Jira description (handles various formats)
	 */
	private extractTextFromDescription(description: any): string {
		if (!description) {
			return 'No description provided.';
		}

		if (typeof description === 'string') {
			return description;
		}

		// Handle Atlassian Document Format (ADF)
		if (description.content && Array.isArray(description.content)) {
			return this.extractTextFromADF(description.content);
		}

		// Fallback
		return JSON.stringify(description, null, 2);
	}

	/**
	 * Extract text from Atlassian Document Format
	 */
	private extractTextFromADF(content: any[]): string {
		let text = '';

		for (const node of content) {
			if (node.type === 'paragraph' && node.content) {
				for (const textNode of node.content) {
					if (textNode.type === 'text') {
						text += textNode.text + ' ';
					}
				}
				text += '\n';
			} else if (node.type === 'heading' && node.content) {
				text += '\n## ';
				for (const textNode of node.content) {
					if (textNode.type === 'text') {
						text += textNode.text;
					}
				}
				text += '\n';
			} else if (node.type === 'bulletList' && node.content) {
				for (const listItem of node.content) {
					if (listItem.content) {
						text += '- ';
						for (const paragraph of listItem.content) {
							if (paragraph.content) {
								for (const textNode of paragraph.content) {
									if (textNode.type === 'text') {
										text += textNode.text;
									}
								}
							}
						}
						text += '\n';
					}
				}
			}
		}

		return text.trim();
	}

	/**
	 * Handle case when no templates or knowledge are found
	 */
	private async handleNoResourcesFound(issue: JiraIssue): Promise<void> {
		const choice = await vscode.window.showWarningMessage(
			`No design templates or related knowledge found in Confluence for "${issue.fields.summary}". Would you like to:`,
			'Provide URLs Manually', 'Generate Without Context', 'Cancel'
		);

		if (choice === 'Provide URLs Manually') {
			await this.askForUserResources(issue);
		} else if (choice === 'Generate Without Context') {
			await this.sendDesignRequestToAI(issue, [], []);
		}
		// If Cancel, just return and do nothing
	}

	/**
	 * Ask user for both template and knowledge URLs
	 */
	private async askForUserResources(issue: JiraIssue): Promise<void> {
		const templates: ConfluenceTemplate[] = [];
		const knowledge: ConfluenceKnowledge[] = [];

		// Ask for template URL
		const templateUrl = await this.askForTemplateUrl();
		if (templateUrl) {
			const userTemplate = await this.fetchUserProvidedTemplate(templateUrl);
			if (userTemplate) {
				templates.push(userTemplate);
			}
		}

		// Ask for knowledge URLs
		const contextUrls = await this.askForKnowledgeUrls();
		if (contextUrls.length > 0) {
			const userKnowledge = await this.fetchUserProvidedKnowledge(contextUrls);
			knowledge.push(...userKnowledge);
		}

		// Generate design with user-provided resources
		await this.sendDesignRequestToAI(issue, templates, knowledge);
	}

	/**
	 * Ask user for a design template URL
	 */
	private async askForTemplateUrl(): Promise<string | undefined> {
		return await vscode.window.showInputBox({
			prompt: 'Enter Confluence design template URL',
			placeHolder: 'https://your-company.atlassian.net/wiki/spaces/SPACE/pages/123456/Design+Template',
			validateInput: (value) => {
				if (!value) return undefined;
				try {
					new URL(value);
					if (!value.includes('atlassian.net') && !value.includes('confluence')) {
						return 'Please enter a valid Confluence URL';
					}
					return undefined;
				} catch {
					return 'Please enter a valid URL';
				}
			}
		});
	}

	/**
	 * Ask user for knowledge/context URLs
	 */
	private async askForKnowledgeUrls(): Promise<string[]> {
		const urls: string[] = [];

		while (true) {
			const url = await vscode.window.showInputBox({
				prompt: `Enter Confluence knowledge URL ${urls.length > 0 ? `(${urls.length} added)` : ''}`,
				placeHolder: 'https://your-company.atlassian.net/wiki/spaces/SPACE/pages/123456/Requirements',
				validateInput: (value) => {
					if (!value) return undefined;
					try {
						new URL(value);
						if (!value.includes('atlassian.net') && !value.includes('confluence')) {
							return 'Please enter a valid Confluence URL';
						}
						return undefined;
					} catch {
						return 'Please enter a valid URL';
					}
				}
			});

			if (!url) break; // User cancelled or left empty

			urls.push(url);

			// Ask if they want to add more
			const addMore = await vscode.window.showInformationMessage(
				`Added ${urls.length} knowledge URL(s). Add another?`,
				'Add Another', 'Done'
			);

			if (addMore !== 'Add Another') break;
		}

		return urls;
	}

	/**
	 * Fetch user-provided template from URL
	 */
	private async fetchUserProvidedTemplate(url: string): Promise<ConfluenceTemplate | null> {
		try {
			// Extract page ID from URL
			const pageIdMatch = url.match(/pages\/(\d+)/);
			if (!pageIdMatch) {
				vscode.window.showErrorMessage('Could not extract page ID from URL');
				return null;
			}

			const pageId = pageIdMatch[1];
			const content = await this.confluenceApi.getPageContent(pageId);

			return {
				id: pageId,
				title: 'User-provided Template',
				content: content,
				space: 'User-provided',
				url: url
			};
		} catch (error) {
			vscode.window.showErrorMessage(`Failed to fetch template: ${error}`);
			return null;
		}
	}

	/**
	 * Fetch user-provided knowledge from URLs
	 */
	private async fetchUserProvidedKnowledge(urls: string[]): Promise<ConfluenceKnowledge[]> {
		const knowledge: ConfluenceKnowledge[] = [];

		for (const url of urls) {
			try {
				// Extract page ID from URL
				const pageIdMatch = url.match(/pages\/(\d+)/);
				if (!pageIdMatch) {
					console.warn(`Could not extract page ID from URL: ${url}`);
					continue;
				}

				const pageId = pageIdMatch[1];
				const content = await this.confluenceApi.getPageContent(pageId);

				knowledge.push({
					id: pageId,
					title: 'User-provided Knowledge',
					content: content.substring(0, 1000), // Limit content length
					space: 'User-provided',
					url: url,
					relevanceScore: 100 // High relevance since user provided it
				});
			} catch (error) {
				console.warn(`Failed to fetch knowledge from ${url}:`, error);
				// Continue with other URLs
			}
		}

		return knowledge;
	}

	/**
	 * Build Jira URL for the issue
	 */
	private buildJiraUrl(issueKey: string): string {
		const config = vscode.workspace.getConfiguration('mirai-jira');
		const baseUrl = config.get<string>('baseUrl') || config.get<string>('siteUrl');
		if (baseUrl) {
			return `${baseUrl}/browse/${issueKey}`;
		}
		return `[Configure Jira base URL to see direct link]`;
	}
}
