/*--------------------------------------------------------------------------------------
 *  Workflow API Service - Add this to your VSCode codebase
 *  Location: src/vs/workbench/contrib/void/browser/workflowApiService.ts
 *--------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { IVoidSettingsService } from '../common/voidSettingsService.js';

export interface IWorkflowApiService {
	readonly _serviceBrand: undefined;
	resumeWorkflow(workflowId: string, nodeId: string): Promise<void>;
	retryStep(workflowId: string, nodeId: string, stepId?: string): Promise<void>;
	updateNodeInputs(workflowId: string, nodeId: string, inputs: Record<string, any>): Promise<void>;
	getWorkflowStatus(workflowId: string): Promise<any>;
}

export const IWorkflowApiService = createDecorator<IWorkflowApiService>('workflowApiService');

class WorkflowApiService extends Disposable implements IWorkflowApiService {
	_serviceBrand: undefined;

	constructor(
		@IVoidSettingsService private readonly _settingsService: IVoidSettingsService,
	) {
		super();
	}

	private _getBackendEndpoint(): string {
		return this._settingsService.state.settingsOfProvider.backendProxy?.endpoint || 'http://localhost:5173';
	}

	async resumeWorkflow(workflowId: string, nodeId: string): Promise<void> {
		const endpoint = this._getBackendEndpoint();
		const response = await fetch(`${endpoint}/api/v1/workflow/${workflowId}/node/${nodeId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ operation: 'resume' })
		});

		if (!response.ok) {
			throw new Error(`Failed to resume workflow: ${response.statusText}`);
		}
	}

	async retryStep(workflowId: string, nodeId: string, stepId?: string): Promise<void> {
		const endpoint = this._getBackendEndpoint();
		const body: any = { operation: 'retry' };
		if (stepId) {
			body.stepId = stepId;
		}

		const response = await fetch(`${endpoint}/api/v1/workflow/${workflowId}/node/${nodeId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});

		if (!response.ok) {
			throw new Error(`Failed to retry step: ${response.statusText}`);
		}
	}

	async updateNodeInputs(workflowId: string, nodeId: string, inputs: Record<string, any>): Promise<void> {
		const endpoint = this._getBackendEndpoint();
		const response = await fetch(`${endpoint}/api/v1/workflow/${workflowId}/node/${nodeId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				operation: 'update_inputs',
				inputs
			})
		});

		if (!response.ok) {
			throw new Error(`Failed to update inputs: ${response.statusText}`);
		}
	}

	async getWorkflowStatus(workflowId: string): Promise<any> {
		const endpoint = this._getBackendEndpoint();
		const response = await fetch(`${endpoint}/api/v1/workflow`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'status',
				workflowId
			})
		});

		if (!response.ok) {
			throw new Error(`Failed to get workflow status: ${response.statusText}`);
		}

		return response.json();
	}
}

registerSingleton(IWorkflowApiService, WorkflowApiService, InstantiationType.Delayed);
