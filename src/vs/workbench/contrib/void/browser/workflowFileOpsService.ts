/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Glass Devtools, Inc. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { URI } from '../../../../base/common/uri.js';
import { VSBuffer } from '../../../../base/common/buffer.js';

export interface WorkflowFileOpParams {
	workflowId: string;
	nodeId: string;
	stepId: string;
}

export interface WorkflowFileOpResult {
	success: boolean;
	workflowId: string;
	nodeId: string;
	stepId: string;
	result?: any;
	error?: string;
}

export interface IWorkflowFileOpsService {
	readonly _serviceBrand: undefined;
	readFile(params: WorkflowFileOpParams & { filePath: string }): Promise<WorkflowFileOpResult>;
	writeFile(params: WorkflowFileOpParams & { filePath: string; content: string }): Promise<WorkflowFileOpResult>;
	mkdir(params: WorkflowFileOpParams & { dirPath: string }): Promise<WorkflowFileOpResult>;
	deleteFile(params: WorkflowFileOpParams & { filePath: string }): Promise<WorkflowFileOpResult>;
	listDir(params: WorkflowFileOpParams & { dirPath: string }): Promise<WorkflowFileOpResult>;
	fileExists(params: WorkflowFileOpParams & { filePath: string }): Promise<WorkflowFileOpResult>;
}

export const IWorkflowFileOpsService = createDecorator<IWorkflowFileOpsService>('workflowFileOpsService');

class WorkflowFileOpsService extends Disposable implements IWorkflowFileOpsService {
	_serviceBrand: undefined;

	constructor(
		@IFileService private readonly _fileService: IFileService,
	) {
		super();
	}

	async readFile(params: WorkflowFileOpParams & { filePath: string }): Promise<WorkflowFileOpResult> {
		const { workflowId, nodeId, stepId, filePath } = params;

		try {
			const uri = URI.file(filePath);
			const content = await this._fileService.readFile(uri);

			return {
				success: true,
				workflowId,
				nodeId,
				stepId,
				result: {
					content: content.value.toString(),
					size: content.value.byteLength,
				}
			};
		} catch (error) {
			return this._handleError(params, error, 'read_file');
		}
	}

	async writeFile(params: WorkflowFileOpParams & { filePath: string; content: string }): Promise<WorkflowFileOpResult> {
		const { workflowId, nodeId, stepId, filePath, content } = params;

		try {
			const uri = URI.file(filePath);
			const buffer = VSBuffer.fromString(content);

			await this._fileService.writeFile(uri, buffer);

			return {
				success: true,
				workflowId,
				nodeId,
				stepId,
				result: {
					filePath,
					bytesWritten: buffer.byteLength,
				}
			};
		} catch (error) {
			return this._handleError(params, error, 'write_file');
		}
	}

	async mkdir(params: WorkflowFileOpParams & { dirPath: string }): Promise<WorkflowFileOpResult> {
		const { workflowId, nodeId, stepId, dirPath } = params;

		try {
			const uri = URI.file(dirPath);
			await this._fileService.createFolder(uri);

			return {
				success: true,
				workflowId,
				nodeId,
				stepId,
				result: {
					dirPath,
				}
			};
		} catch (error) {
			return this._handleError(params, error, 'mkdir');
		}
	}

	async deleteFile(params: WorkflowFileOpParams & { filePath: string }): Promise<WorkflowFileOpResult> {
		const { workflowId, nodeId, stepId, filePath } = params;

		try {
			const uri = URI.file(filePath);
			await this._fileService.del(uri, { recursive: false, useTrash: false });

			return {
				success: true,
				workflowId,
				nodeId,
				stepId,
				result: {
					filePath,
				}
			};
		} catch (error) {
			return this._handleError(params, error, 'delete_file');
		}
	}

	async listDir(params: WorkflowFileOpParams & { dirPath: string }): Promise<WorkflowFileOpResult> {
		const { workflowId, nodeId, stepId, dirPath } = params;

		try {
			const uri = URI.file(dirPath);
			const stat = await this._fileService.resolve(uri, { resolveMetadata: false });

			if (!stat.children) {
				throw new Error('Not a directory or no children');
			}

			const entries = stat.children.map(child => ({
				name: child.name,
				isDirectory: child.isDirectory,
				size: child.size,
			}));

			return {
				success: true,
				workflowId,
				nodeId,
				stepId,
				result: {
					entries,
					count: entries.length,
				}
			};
		} catch (error) {
			return this._handleError(params, error, 'list_dir');
		}
	}

	async fileExists(params: WorkflowFileOpParams & { filePath: string }): Promise<WorkflowFileOpResult> {
		const { workflowId, nodeId, stepId, filePath } = params;

		try {
			const uri = URI.file(filePath);
			const exists = await this._fileService.exists(uri);

			return {
				success: true,
				workflowId,
				nodeId,
				stepId,
				result: {
					exists,
					filePath,
				}
			};
		} catch (error) {
			return this._handleError(params, error, 'file_exists');
		}
	}

	private _handleError(params: WorkflowFileOpParams, error: any, operation: string): WorkflowFileOpResult {
		const errorMessage = error instanceof Error ? error.message : String(error);

		console.error(`[WorkflowFileOps] ${operation} failed:`, errorMessage);

		// Update workflow node state to show error
		this._updateNodeStateOnError(params.nodeId, operation, errorMessage);

		return {
			success: false,
			workflowId: params.workflowId,
			nodeId: params.nodeId,
			stepId: params.stepId,
			error: errorMessage,
		};
	}

	private _updateNodeStateOnError(nodeId: string, operation: string, errorMessage: string): void {
		try {
			// The workflow tree will be updated via the stream service
			// We just log here for debugging
			console.log(`[WorkflowFileOps] Node ${nodeId} failed during ${operation}: ${errorMessage}`);
		} catch (error) {
			console.error('[WorkflowFileOps] Failed to update node state:', error);
		}
	}
}

registerSingleton(IWorkflowFileOpsService, WorkflowFileOpsService, InstantiationType.Delayed);

