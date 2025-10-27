import axios, { AxiosInstance } from 'axios';
import * as vscode from 'vscode';
import { JiraIssue } from './jiraApiService';

export interface ConfluenceSearchResult {
	id: string;
	title: string;
	type: string;
	space: {
		key: string;
		name: string;
	};
	body?: {
		storage?: {
			value: string;
			representation: string;
		};
	};
	_links: {
		webui: string;
		self: string;
	};
}

export interface ConfluenceTemplate {
	id: string;
	title: string;
	content: string;
	space: string;
	url: string;
}

export interface ConfluenceKnowledge {
	id: string;
	title: string;
	content: string;
	space: string;
	url: string;
	relevanceScore: number;
}

export class ConfluenceApiService {
	private axiosInstance: AxiosInstance | null = null;
	private baseUrl: string = '';

	constructor() {
		this.initializeFromConfig();
	}

	private initializeFromConfig(): void {
		// Get base URL from Jira configuration (try both baseUrl and siteUrl)
		const config = vscode.workspace.getConfiguration('mirai-jira');
		const jiraBaseUrl = config.get<string>('baseUrl') || config.get<string>('siteUrl');

		if (jiraBaseUrl) {
			// For Atlassian Cloud, Confluence is typically on the same domain
			// Examples:
			// Jira: https://company.atlassian.net -> Confluence: https://company.atlassian.net/wiki/rest/api
			// Jira: https://company.atlassian.net/jira -> Confluence: https://company.atlassian.net/wiki/rest/api
			let confluenceBaseUrl = jiraBaseUrl;

			// Remove /jira suffix if present
			if (confluenceBaseUrl.endsWith('/jira')) {
				confluenceBaseUrl = confluenceBaseUrl.replace('/jira', '');
			}

			// Remove trailing slash if present
			confluenceBaseUrl = confluenceBaseUrl.replace(/\/$/, '');

			// Primary: Use REST API v2 (modern)
			this.baseUrl = confluenceBaseUrl + '/wiki/api/v2';

			console.log(`🔗 [Confluence] Jira URL: ${jiraBaseUrl}`);
			console.log(`🔗 [Confluence] Confluence API v2 URL: ${this.baseUrl}`);

			// Also log fallback API versions
			console.log(`💡 [Confluence] Fallback API endpoints if v2 fails:`);
			console.log(`   - API v1: ${confluenceBaseUrl}/wiki/rest/api`);
			console.log(`   - Legacy: ${confluenceBaseUrl}/confluence/rest/api`);
		} else {
			console.log(`⚠️ [Confluence] No Jira URL found in configuration (checked baseUrl and siteUrl)`);
		}
	}

	public isConfigured(): boolean {
		const accessToken = vscode.workspace.getConfiguration('mirai-jira').get<string>('oauthAccessToken');
		const isConfigured = !!(this.baseUrl && accessToken);

		console.log(`🔍 [Confluence] Configuration check:`);
		console.log(`  - Base URL: ${this.baseUrl || 'NOT SET'}`);
		console.log(`  - Access Token: ${accessToken ? 'PRESENT' : 'NOT SET'}`);
		console.log(`  - Is Configured: ${isConfigured}`);

		return isConfigured;
	}

	/**
	 * Test Confluence access and permissions
	 */
	public async testConfluenceAccess(): Promise<{ success: boolean; error?: string; details?: any }> {
		try {
			if (!this.isConfigured()) {
				return { success: false, error: 'Confluence not configured' };
			}

			// Generate curl commands for manual testing
			this.generateTestCurlCommands();

			const axios = this.getAxiosInstance();
			console.log(`🧪 [Confluence] Testing basic API access...`);

			// First, try to get the current user to verify authentication (v2 endpoint)
			try {
				console.log(`🧪 [Confluence] Testing user authentication (API v2)...`);
				const userResponse = await axios.get('/users/current');
				console.log(`✅ [Confluence] User authentication successful: ${userResponse.data?.displayName || 'Unknown'}`);
			} catch (userError: any) {
				console.warn(`⚠️ [Confluence] User endpoint failed:`, userError.response?.status, userError.response?.data);
			}

			// Test basic API access with minimal permissions (v2 endpoint)
			console.log(`🧪 [Confluence] Testing content API access (API v2)...`);
			const response = await axios.get('/pages', {
				params: {
					limit: 1
				}
			});

			console.log(`✅ [Confluence] Basic API test successful`);
			console.log(`📊 [Confluence] User has access to ${response.data?.size || 0} pages total`);

			if (response.data?.results?.length > 0) {
				const firstPage = response.data.results[0];
				console.log(`📄 [Confluence] Sample accessible page: "${firstPage.title}" in space ${firstPage.space?.name}`);
			}

			return {
				success: true,
				details: {
					totalPages: response.data?.size || 0,
					samplePage: response.data?.results?.[0]?.title,
					sampleSpace: response.data?.results?.[0]?.space?.name
				}
			};
		} catch (error: any) {
			const status = error.response?.status;
			const errorData = error.response?.data;

			console.error(`❌ [Confluence] API test failed:`, {
				status,
				statusText: error.response?.statusText,
				data: errorData,
				url: error.config?.url,
				baseURL: error.config?.baseURL
			});

			let errorMessage = `Confluence API test failed (Status: ${status})`;

			if (status === 403) {
				errorMessage = `Access denied to Confluence API. This could be due to:
1. OAuth token missing required Confluence scopes
2. User account doesn't have Confluence access
3. Confluence is not enabled for this Atlassian instance
4. OAuth app not approved for Confluence product access

Current scopes should include: read:confluence-content.all, search:confluence`;
			} else if (status === 401) {
				errorMessage = `Authentication failed. OAuth token may be expired or invalid.`;
			} else if (status === 404) {
				errorMessage = `Confluence API endpoint not found. This might indicate:
1. Confluence is not available at this URL
2. The instance doesn't have Confluence enabled
3. API endpoint URL is incorrect`;
			}

			return { success: false, error: errorMessage, details: { status, errorData } };
		}
	}

	private getAxiosInstance(): AxiosInstance {
		if (!this.axiosInstance) {
			const accessToken = vscode.workspace.getConfiguration('mirai-jira').get<string>('oauthAccessToken');

			if (!accessToken) {
				throw new Error('OAuth access token not found. Please authenticate with Jira first.');
			}

			console.log(`🔗 [Confluence] Creating Axios instance with base URL: ${this.baseUrl}`);
			console.log(`🔗 [Confluence] Using OAuth token: ${accessToken.substring(0, 20)}...`);

			this.axiosInstance = axios.create({
				baseURL: this.baseUrl,
				headers: {
					'Authorization': `Bearer ${accessToken}`,
					'Accept': 'application/json',
					'Content-Type': 'application/json',
					'X-Atlassian-Token': 'no-check'
				},
				timeout: 30000
			});

			// Add request interceptor for debugging
			this.axiosInstance.interceptors.request.use(request => {
				console.log(`🌐 [Confluence] Making request: ${request.method?.toUpperCase()} ${request.url}`);
				console.log(`🌐 [Confluence] Full URL: ${request.baseURL}${request.url}`);

				// Generate curl command for manual testing
				const curlCommand = this.generateCurlCommand(request);
				console.log(`🔧 [Confluence] Curl command to test manually:`);
				console.log(curlCommand);

				return request;
			});

			// Add response interceptor for debugging
			this.axiosInstance.interceptors.response.use(
				response => {
					console.log(`✅ [Confluence] Response: ${response.status} ${response.statusText}`);
					return response;
				},
				error => {
					console.error(`❌ [Confluence] Request failed:`, {
						status: error.response?.status,
						statusText: error.response?.statusText,
						url: error.config?.url,
						baseURL: error.config?.baseURL,
						fullURL: `${error.config?.baseURL}${error.config?.url}`,
						data: error.response?.data
					});
					return Promise.reject(error);
				}
			);
		}

		return this.axiosInstance;
	}

	/**
	 * Test both API v1 and v2 endpoints to see which works
	 */
	public async testBothApiVersions(): Promise<void> {
		const accessToken = vscode.workspace.getConfiguration('mirai-jira').get<string>('oauthAccessToken');

		if (!accessToken) {
			console.log('❌ No OAuth access token found');
			return;
		}

		const baseUrl = this.baseUrl.replace('/wiki/rest/api', '');

		console.log('🧪 [Confluence] Testing both API v1 and v2...');

		// Test API v1 endpoints
		const v1Endpoints = [
			`${baseUrl}/wiki/rest/api/user/current`,
			`${baseUrl}/wiki/rest/api/content?limit=1`
		];

		// Test API v2 endpoints
		const v2Endpoints = [
			`${baseUrl}/wiki/api/v2/users/current`,
			`${baseUrl}/wiki/api/v2/pages?limit=1`
		];

		console.log('🔧 [Confluence] API v1 curl commands:');
		v1Endpoints.forEach((endpoint, index) => {
			console.log(`${index + 1}. curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  "${endpoint}"`);
		});

		console.log('');
		console.log('🔧 [Confluence] API v2 curl commands:');
		v2Endpoints.forEach((endpoint, index) => {
			console.log(`${index + 1}. curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  "${endpoint}"`);
		});

		console.log('');
		console.log('💡 Try both sets of curl commands to see which API version works with your OAuth token!');
	}

	/**
	 * Generate curl commands for manual testing
	 */
	public generateTestCurlCommands(): void {
		const accessToken = vscode.workspace.getConfiguration('mirai-jira').get<string>('oauthAccessToken');

		if (!accessToken) {
			console.log('❌ No OAuth access token found');
			return;
		}

		console.log('🔧 [Confluence] Manual curl commands for testing (API v2):');
		console.log('');

		// User endpoint curl (v2)
		console.log('1. Test user authentication (API v2):');
		console.log(`curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  -H "Content-Type: application/json" \\
  -H "X-Atlassian-Token: no-check" \\
  "${this.baseUrl}/users/current"`);
		console.log('');

		// Content endpoint curl (v2)
		console.log('2. Test content access (API v2):');
		console.log(`curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  -H "Content-Type: application/json" \\
  -H "X-Atlassian-Token: no-check" \\
  "${this.baseUrl}/pages?limit=1"`);
		console.log('');

		// Search endpoint curl (v2)
		console.log('3. Test search access (API v2):');
		console.log(`curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  -H "Content-Type: application/json" \\
  -H "X-Atlassian-Token: no-check" \\
  "${this.baseUrl}/pages?q=title~\\"template\\"&limit=5"`);
		console.log('');

		// Fallback v1 endpoints for comparison
		console.log('--- Fallback v1 endpoints for comparison ---');
		const v1BaseUrl = this.baseUrl.replace('/wiki/api/v2', '/wiki/rest/api');

		console.log('4. Test user authentication (API v1):');
		console.log(`curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  "${v1BaseUrl}/user/current"`);
		console.log('');

		console.log('5. Test content access (API v1):');
		console.log(`curl -X GET \\
  -H "Authorization: Bearer ${accessToken}" \\
  -H "Accept: application/json" \\
  "${v1BaseUrl}/content?limit=1&expand=space"`);
		console.log('');

		console.log('💡 Copy and run these commands in your terminal to test Confluence API access manually.');
	}

	/**
	 * Generate curl command for manual testing
	 */
	private generateCurlCommand(request: any): string {
		const method = request.method?.toUpperCase() || 'GET';
		const fullUrl = `${request.baseURL}${request.url}`;
		const headers = request.headers || {};

		let curlCommand = `curl -X ${method}`;

		// Add headers
		Object.entries(headers).forEach(([key, value]) => {
			if (key === 'Authorization') {
				// Show the full authorization header for manual testing
				curlCommand += ` \\\n  -H "${key}: ${value}"`;
			} else {
				curlCommand += ` \\\n  -H "${key}: ${value}"`;
			}
		});

		// Add query parameters if present
		if (request.params) {
			const queryString = new URLSearchParams(request.params).toString();
			if (queryString) {
				curlCommand += ` \\\n  "${fullUrl}?${queryString}"`;
			} else {
				curlCommand += ` \\\n  "${fullUrl}"`;
			}
		} else {
			curlCommand += ` \\\n  "${fullUrl}"`;
		}

		return curlCommand;
	}

	/**
	 * Search for design templates in Confluence
	 */
	public async findDesignTemplates(): Promise<ConfluenceTemplate[]> {
		try {
			const axios = this.getAxiosInstance();
			const templates: ConfluenceTemplate[] = [];

			// Improved search queries for design templates (API v2)
			const templateQueries = [
				// Basic template searches
				'title~"template"',
				'title~"design"',
				'title~"architecture"',

				// Label-based searches (simpler for v2)
				'label="template"',
				'label="design-template"',

				// Content-based searches
				'text~"design document"',

				// Broader searches
				'title~"specification"'
			];

			console.log(`🔍 [Confluence] Searching for design templates with ${templateQueries.length} queries...`);

			for (const [index, query] of templateQueries.entries()) {
				try {
					console.log(`🔍 [Confluence] Template query ${index + 1}: ${query}`);

					const response = await axios.get('/pages', {
						params: {
							q: query,
							limit: 5
						}
					});

					console.log(`🔍 [Confluence] Query ${index + 1} returned ${response.data?.results?.length || 0} results`);

					if (response.data?.results) {
						for (const result of response.data.results) {
							// Avoid duplicates
							if (!templates.find(t => t.id === result.id)) {
								console.log(`📄 [Confluence] Found template: "${result.title}" in space ${result.space?.name}`);
								templates.push({
									id: result.id,
									title: result.title,
									content: result.body?.storage?.value || '',
									space: result.space?.name || 'Unknown',
									url: result._links?.webui || ''
								});
							}
						}
					}
				} catch (queryError: any) {
					const status = queryError.response?.status;
					const errorData = queryError.response?.data;

					if (status === 403) {
						console.warn(`[Confluence] Template search query forbidden (403): ${query} - This might be due to insufficient permissions or invalid CQL syntax`);
					} else {
						console.warn(`[Confluence] Template search query failed: ${query}`, status, errorData);
					}
					// Continue with other queries
				}
			}

			console.log(`🎨 [Confluence] Found ${templates.length} design templates total`);
			return templates.slice(0, 5); // Limit to top 5 templates
		} catch (error: any) {
			console.error('[Confluence] Failed to find design templates:', error.response?.status, error.response?.data);
			throw new Error(`Failed to search Confluence templates: ${error.message}`);
		}
	}

	/**
	 * Search for knowledge related to a Jira ticket
	 */
	public async searchRelatedKnowledge(ticket: JiraIssue): Promise<ConfluenceKnowledge[]> {
		try {
			const axios = this.getAxiosInstance();
			const knowledge: ConfluenceKnowledge[] = [];

			// Build search queries from ticket context
			const knowledgeQueries = this.buildKnowledgeQueries(ticket);

			console.log(`🔍 [Confluence] Searching for knowledge with ${knowledgeQueries.length} queries...`);

			for (const [index, query] of knowledgeQueries.entries()) {
				try {
					console.log(`🔍 [Confluence] Knowledge query ${index + 1}: ${query}`);

					const response = await axios.get('/pages', {
						params: {
							q: query,
							limit: 3
						}
					});

					console.log(`🔍 [Confluence] Query ${index + 1} returned ${response.data?.results?.length || 0} results`);

					if (response.data?.results) {
						for (const result of response.data.results) {
							// Avoid duplicates
							if (!knowledge.find(k => k.id === result.id)) {
								console.log(`📚 [Confluence] Found knowledge: "${result.title}" in space ${result.space?.name}`);
								knowledge.push({
									id: result.id,
									title: result.title,
									content: this.extractRelevantContent(result.body?.storage?.value || ''),
									space: result.space?.name || 'Unknown',
									url: result._links?.webui || '',
									relevanceScore: this.calculateRelevanceScore(result, ticket)
								});
							}
						}
					}
				} catch (queryError: any) {
					const status = queryError.response?.status;
					const errorData = queryError.response?.data;

					if (status === 403) {
						console.warn(`[Confluence] Knowledge search query forbidden (403): ${query} - This might be due to insufficient permissions or invalid CQL syntax`);
					} else {
						console.warn(`[Confluence] Knowledge search query failed: ${query}`, status, errorData);
					}
					// Continue with other queries
				}
			}

			// Sort by relevance score and return top results
			const sortedKnowledge = knowledge
				.sort((a, b) => b.relevanceScore - a.relevanceScore)
				.slice(0, 8);

			console.log(`📚 [Confluence] Found ${sortedKnowledge.length} relevant knowledge articles`);
			return sortedKnowledge;
		} catch (error: any) {
			console.error('[Confluence] Failed to search related knowledge:', error.response?.status, error.response?.data);
			throw new Error(`Failed to search Confluence knowledge: ${error.message}`);
		}
	}

	/**
	 * Build search queries based on ticket context
	 */
	private buildKnowledgeQueries(ticket: JiraIssue): string[] {
		const queries: string[] = [];

		// Extract key terms from title and description
		const title = ticket.fields.summary || '';
		const description = ticket.fields.description || '';
		const components = ticket.fields.components?.map((c: any) => c.name).join(' ') || '';
		const labels = ticket.fields.labels?.join(' ') || '';

		// Simplified title-based searches for v2 API (remove type=page)
		if (title.length > 0) {
			const titleTerms = this.extractKeyTerms(title);
			if (titleTerms.length > 0) {
				// Search in title only
				queries.push(`title~"${titleTerms.slice(0, 2).join(' ')}"`);
				// Search in content only
				queries.push(`text~"${titleTerms.slice(0, 2).join(' ')}"`);
			}
		}

		// Component-based search (simplified)
		if (components.length > 0) {
			queries.push(`text~"${components}"`);
		}

		// Label-based search (simplified)
		if (labels.length > 0) {
			const labelList = ticket.fields.labels?.slice(0, 2); // Limit to first 2 labels
			if (labelList && labelList.length > 0) {
				for (const label of labelList) {
					queries.push(`label="${label}"`);
				}
			}
		}

		// Project-specific search (simplified)
		if (ticket.fields.project?.key) {
			queries.push(`text~"${ticket.fields.project.key}"`);
		}

		// Generic searches for common design/architecture content
		queries.push('title~"requirements"');
		queries.push('title~"architecture"');

		return queries.filter(q => q.length > 0).slice(0, 6); // Limit to 6 queries max
	}

	/**
	 * Extract key terms from text for search
	 */
	private extractKeyTerms(text: string): string[] {
		// Remove common words and extract meaningful terms
		const commonWords = ['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'a', 'an'];

		return text
			.toLowerCase()
			.replace(/[^\w\s]/g, ' ')
			.split(/\s+/)
			.filter(word => word.length > 2 && !commonWords.includes(word))
			.slice(0, 10); // Limit to top 10 terms
	}

	/**
	 * Extract relevant content from Confluence page (first few paragraphs)
	 */
	private extractRelevantContent(htmlContent: string, maxLength: number = 1000): string {
		// Simple HTML tag removal and content extraction
		const textContent = htmlContent
			.replace(/<[^>]*>/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();

		if (textContent.length <= maxLength) {
			return textContent;
		}

		// Try to break at sentence boundary
		const truncated = textContent.substring(0, maxLength);
		const lastSentence = truncated.lastIndexOf('.');

		if (lastSentence > maxLength * 0.7) {
			return truncated.substring(0, lastSentence + 1);
		}

		return truncated + '...';
	}

	/**
	 * Calculate relevance score for a search result
	 */
	private calculateRelevanceScore(result: ConfluenceSearchResult, ticket: JiraIssue): number {
		let score = 0;

		// Title relevance
		const titleLower = result.title.toLowerCase();
		const ticketTitleLower = ticket.fields.summary.toLowerCase();

		// Exact title match gets high score
		if (titleLower.includes(ticketTitleLower) || ticketTitleLower.includes(titleLower)) {
			score += 50;
		}

		// Component matches
		if (ticket.fields.components) {
			for (const component of ticket.fields.components) {
				if (titleLower.includes(component.name.toLowerCase())) {
					score += 20;
				}
			}
		}

		// Label matches
		if (ticket.fields.labels) {
			for (const label of ticket.fields.labels) {
				if (titleLower.includes(label.toLowerCase())) {
					score += 15;
				}
			}
		}

		// Space relevance (same project)
		if (result.space?.key === ticket.fields.project?.key) {
			score += 25;
		}

		// Design-related keywords get bonus
		const designKeywords = ['design', 'architecture', 'specification', 'requirements', 'technical', 'system'];
		for (const keyword of designKeywords) {
			if (titleLower.includes(keyword)) {
				score += 10;
			}
		}

		return score;
	}

	/**
	 * Get full page content by ID (API v2)
	 */
	public async getPageContent(pageId: string): Promise<string> {
		try {
			const axios = this.getAxiosInstance();
			console.log(`📄 [Confluence] Fetching page content for ID: ${pageId} (API v2)`);

			const response = await axios.get(`/pages/${pageId}`, {
				params: {
					'body-format': 'storage'
				}
			});

			console.log(`✅ [Confluence] Successfully fetched page content for ID: ${pageId}`);
			return response.data?.body?.storage?.value || response.data?.body || '';
		} catch (error: any) {
			const status = error.response?.status;
			const errorData = error.response?.data;

			console.error(`❌ [Confluence] Failed to get page content for ${pageId}:`, {
				status,
				statusText: error.response?.statusText,
				data: errorData,
				url: error.config?.url
			});

			if (status === 403) {
				throw new Error(`Access denied to Confluence page ${pageId}. This could be due to:
1. OAuth token missing required Confluence permissions (read:confluence-content.all)
2. User doesn't have access to this specific page or space
3. Page is restricted or in a private space
4. OAuth app not approved for Confluence access

Please check:
- OAuth scopes include: read:confluence-content.all, write:confluence-content, read:user:confluence
- User has access to the page/space in Confluence web interface
- OAuth app has been granted Confluence permissions`);
			} else if (status === 401) {
				throw new Error(`Authentication failed for Confluence. OAuth token may be expired or invalid.`);
			} else if (status === 404) {
				throw new Error(`Confluence page ${pageId} not found. Check if the page ID is correct and the page exists.`);
			} else {
				throw new Error(`Failed to get Confluence page content: ${error.message} (Status: ${status})`);
			}
		}
	}
}
