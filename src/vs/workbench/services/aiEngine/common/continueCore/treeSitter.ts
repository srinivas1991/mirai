/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Extracted and adapted from Continue.dev core/util/treeSitter.ts
// Removed VS Code dependencies and simplified for Void IDE integration

export enum LanguageName {
	CPP = "cpp",
	C_SHARP = "c_sharp",
	C = "c",
	CSS = "css",
	PHP = "php",
	BASH = "bash",
	JSON = "json",
	TYPESCRIPT = "typescript",
	TSX = "tsx",
	JAVASCRIPT = "javascript",
	PYTHON = "python",
	GO = "go",
	HTML = "html",
	JAVA = "java",
	RUST = "rust",
	TOML = "toml",
}

export const supportedLanguages: { [key: string]: LanguageName } = {
	cpp: LanguageName.CPP,
	hpp: LanguageName.CPP,
	cc: LanguageName.CPP,
	cxx: LanguageName.CPP,
	cs: LanguageName.C_SHARP,
	c: LanguageName.C,
	h: LanguageName.C,
	css: LanguageName.CSS,
	php: LanguageName.PHP,
	sh: LanguageName.BASH,
	bash: LanguageName.BASH,
	json: LanguageName.JSON,
	ts: LanguageName.TYPESCRIPT,
	tsx: LanguageName.TSX,
	js: LanguageName.JAVASCRIPT,
	jsx: LanguageName.JAVASCRIPT,
	py: LanguageName.PYTHON,
	go: LanguageName.GO,
	html: LanguageName.HTML,
	htm: LanguageName.HTML,
	java: LanguageName.JAVA,
	rs: LanguageName.RUST,
	toml: LanguageName.TOML,
};

export function getLanguageFromFilepath(filepath: string): LanguageName | undefined {
	const extension = filepath.split('.').pop()?.toLowerCase();
	if (!extension) {
		return undefined;
	}
	return supportedLanguages[extension];
}

export function isCodeFile(filepath: string): boolean {
	return getLanguageFromFilepath(filepath) !== undefined;
}

