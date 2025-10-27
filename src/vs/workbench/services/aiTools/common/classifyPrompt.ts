/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Local intent classifier for prompt analysis
 * Uses lightweight regex patterns and keyword matching
 */

export interface IntentClassificationResult {
	/** Detected intent categories */
	intents: string[];
	/** Confidence score (0-1) */
	confidence: number;
	/** Extracted entities (files, URLs, etc.) */
	entities: {
		files: string[];
		urls: string[];
		commands: string[];
		technologies: string[];
	};
}

/**
 * Classify user prompts to determine tool relevance
 */
export function classifyPrompt(text: string): IntentClassificationResult {
	const intents: string[] = [];
	const entities = {
		files: [] as string[],
		urls: [] as string[],
		commands: [] as string[],
		technologies: [] as string[]
	};

	// Intent patterns with confidence weights
	const INTENT_PATTERNS = {
		file_read: {
			patterns: [/\b(read|show|display|view|check|examine|open|cat)\b.*\b(file|document)\b/i,
				/\bread\s+[\w\-\.\/]+\.(ts|js|json|md|txt|py|java|cpp|h|css|html)/i],
			weight: 0.9
		},
		file_write: {
			patterns: [/\b(write|update|modify|change|edit|save|create)\b.*\b(file|document)\b/i,
				/\b(update|modify|edit)\s+[\w\-\.\/]+\.(ts|js|json|md|txt|py|java|cpp|h|css|html)/i],
			weight: 0.9
		},
		file_list: {
			patterns: [/\b(list|show|display)\b.*\b(files|directory|folder|contents)\b/i,
				/\bls\b|\bdir\b/i],
			weight: 0.8
		},
		web_search: {
			patterns: [/\b(search|find|look\s+up|google|bing)\b.*\b(online|internet|web)\b/i,
				/\bsearch\s+for\b/i,
				/\bfind.*\btutorial|documentation|guide\b/i],
			weight: 0.8
		},
		web_fetch: {
			patterns: [/\b(download|get|fetch|retrieve)\b.*\b(from|url|website)\b/i,
				/https?:\/\/[^\s]+/i],
			weight: 0.7
		},
		code_analysis: {
			patterns: [/\b(analyze|understand|explain|review)\b.*\b(code|codebase|structure)\b/i,
				/\bwhat\s+does.*\bdo\b/i,
				/\bhow\s+does.*\bwork\b/i],
			weight: 0.7
		},
		terminal_command: {
			patterns: [/\b(run|execute|launch|start)\b.*\b(command|script|program)\b/i,
				/\b(npm|yarn|pip|cargo|go|mvn|gradle)\s+\w+/i,
				/\binstall\b|\bbuild\b|\btest\b|\bdeploy\b/i],
			weight: 0.8
		},
		git_operations: {
			patterns: [/\b(git|commit|push|pull|merge|branch|checkout)\b/i,
				/\bversion\s+control\b/i],
			weight: 0.8
		},
		database_query: {
			patterns: [/\b(query|select|insert|update|delete)\b.*\b(database|db|sql)\b/i,
				/\bSQL\b|\bMySQL\b|\bPostgreSQL\b|\bMongoDB\b/i],
			weight: 0.7
		},
		api_call: {
			patterns: [/\b(api|rest|graphql|endpoint)\b/i,
				/\bmake.*\b(request|call)\b/i,
				/\bpost|get|put|delete\b.*\bto\b/i],
			weight: 0.6
		}
	};

	// Extract entities
	// Files
	const fileMatches = text.match(/[\w\-\.\/]+\.(ts|js|json|md|txt|py|java|cpp|h|css|html|xml|yaml|yml|toml|ini|cfg|conf)/gi);
	if (fileMatches) {
		entities.files = [...new Set(fileMatches)];
	}

	// URLs
	const urlMatches = text.match(/https?:\/\/[^\s]+/gi);
	if (urlMatches) {
		entities.urls = [...new Set(urlMatches)];
	}

	// Commands
	const commandMatches = text.match(/\b(npm|yarn|pip|cargo|go|mvn|gradle|git|docker|kubectl|aws|gcloud)\s+[\w\-]+/gi);
	if (commandMatches) {
		entities.commands = [...new Set(commandMatches)];
	}

	// Technologies
	const techPatterns = /\b(react|vue|angular|node|python|java|typescript|javascript|rust|go|kotlin|swift|cpp|c\+\+|csharp|c#|php|ruby|scala|clojure|haskell|elm|svelte|next\.js|express|fastapi|django|flask|spring|laravel)\b/gi;
	const techMatches = text.match(techPatterns);
	if (techMatches) {
		entities.technologies = [...new Set(techMatches.map(t => t.toLowerCase()))];
	}

	// Classify intents
	let totalConfidence = 0;
	for (const [intent, config] of Object.entries(INTENT_PATTERNS)) {
		for (const pattern of config.patterns) {
			if (pattern.test(text)) {
				intents.push(intent);
				totalConfidence += config.weight;
				break; // Only count each intent once
			}
		}
	}

	// Normalize confidence
	const confidence = Math.min(totalConfidence / Math.max(intents.length, 1), 1.0);

	return {
		intents,
		confidence,
		entities
	};
}

/**
 * Map intents to tool categories
 */
export const INTENT_TO_TOOL_MAPPING: Record<string, string[]> = {
	file_read: ['read_file', 'list_directory'],
	file_write: ['write_file', 'read_file'],
	file_list: ['list_directory', 'search_files'],
	web_search: ['web_search', 'search_engine'],
	web_fetch: ['fetch_url', 'download_file'],
	code_analysis: ['analyze_code', 'read_file', 'list_directory'],
	terminal_command: ['terminal_command', 'run_command'],
	git_operations: ['git_command', 'terminal_command'],
	database_query: ['database_query', 'sql_execute'],
	api_call: ['api_request', 'http_client']
};

/**
 * Get suggested tool names based on classified intents
 */
export function getToolSuggestionsFromIntents(intents: string[]): string[] {
	const suggestions = new Set<string>();

	for (const intent of intents) {
		const toolNames = INTENT_TO_TOOL_MAPPING[intent];
		if (toolNames) {
			toolNames.forEach(name => suggestions.add(name));
		}
	}

	return Array.from(suggestions);
}
