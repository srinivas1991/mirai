/*--------------------------------------------------------------------------------------
 *  Additional Workflow Actions - Add these to your workflowActions.ts
 *  Location: src/vs/workbench/contrib/void/browser/workflowActions.ts
 *--------------------------------------------------------------------------------------*/

import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IWorkflowApiService } from './workflowApiService.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { localize2 } from '../../../../nls.js';

// Resume Workflow Action
registerAction2(class ResumeWorkflowAction extends Action2 {
	constructor() {
		super({
			id: 'void.workflow.resumeNode',
			title: localize2('resumeWorkflow', 'Resume Workflow Node'),
			f1: true,
		});
	}

	async run(accessor: ServicesAccessor, workflowId?: string, nodeId?: string): Promise<void> {
		const apiService = accessor.get(IWorkflowApiService);
		const notificationService = accessor.get(INotificationService);
		const quickInputService = accessor.get(IQuickInputService);

		// Prompt for IDs if not provided
		if (!workflowId) {
			workflowId = await quickInputService.input({ prompt: 'Enter Workflow ID' });
			if (!workflowId) return;
		}
		if (!nodeId) {
			nodeId = await quickInputService.input({ prompt: 'Enter Node ID' });
			if (!nodeId) return;
		}

		try {
			await apiService.resumeWorkflow(workflowId, nodeId);
			notificationService.info(`✅ Resumed workflow node: ${nodeId.substring(0, 8)}...`);
		} catch (error) {
			notificationService.error(`Failed to resume workflow: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
});

// Retry Failed Step Action
registerAction2(class RetryFailedStepAction extends Action2 {
	constructor() {
		super({
			id: 'void.workflow.retryStep',
			title: localize2('retryStep', 'Retry Failed Workflow Step'),
			f1: true,
		});
	}

	async run(accessor: ServicesAccessor, workflowId?: string, nodeId?: string, stepId?: string): Promise<void> {
		const apiService = accessor.get(IWorkflowApiService);
		const notificationService = accessor.get(INotificationService);
		const quickInputService = accessor.get(IQuickInputService);

		if (!workflowId) {
			workflowId = await quickInputService.input({ prompt: 'Enter Workflow ID' });
			if (!workflowId) return;
		}
		if (!nodeId) {
			nodeId = await quickInputService.input({ prompt: 'Enter Node ID' });
			if (!nodeId) return;
		}

		try {
			await apiService.retryStep(workflowId, nodeId, stepId);
			if (stepId) {
				notificationService.info(`🔄 Retrying step: ${stepId.substring(0, 8)}...`);
			} else {
				notificationService.info(`🔄 Retrying all failed steps in node: ${nodeId.substring(0, 8)}...`);
			}
		} catch (error) {
			notificationService.error(`Failed to retry step: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
});

// Update Workflow Inputs Action
registerAction2(class UpdateWorkflowInputsAction extends Action2 {
	constructor() {
		super({
			id: 'void.workflow.updateInputs',
			title: localize2('updateInputs', 'Update Workflow Node Inputs'),
			f1: true,
		});
	}

	async run(accessor: ServicesAccessor, workflowId?: string, nodeId?: string, inputs?: Record<string, any>): Promise<void> {
		const apiService = accessor.get(IWorkflowApiService);
		const notificationService = accessor.get(INotificationService);
		const quickInputService = accessor.get(IQuickInputService);

		if (!workflowId) {
			workflowId = await quickInputService.input({ prompt: 'Enter Workflow ID' });
			if (!workflowId) return;
		}
		if (!nodeId) {
			nodeId = await quickInputService.input({ prompt: 'Enter Node ID' });
			if (!nodeId) return;
		}
		if (!inputs) {
			const inputsJson = await quickInputService.input({
				prompt: 'Enter inputs as JSON (e.g. {"key": "value"})'
			});
			if (!inputsJson) return;
			try {
				inputs = JSON.parse(inputsJson);
			} catch (error) {
				notificationService.error('Invalid JSON format');
				return;
			}
		}

		try {
			await apiService.updateNodeInputs(workflowId, nodeId, inputs);
			notificationService.info(`🔧 Updated inputs for node: ${nodeId.substring(0, 8)}...`);
		} catch (error) {
			notificationService.error(`Failed to update inputs: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
});

// Get Workflow Status Action
registerAction2(class GetWorkflowStatusAction extends Action2 {
	constructor() {
		super({
			id: 'void.workflow.getStatus',
			title: localize2('getWorkflowStatus', 'Get Workflow Status'),
			f1: true,
		});
	}

	async run(accessor: ServicesAccessor, workflowId?: string): Promise<void> {
		const apiService = accessor.get(IWorkflowApiService);
		const notificationService = accessor.get(INotificationService);
		const quickInputService = accessor.get(IQuickInputService);

		if (!workflowId) {
			workflowId = await quickInputService.input({ prompt: 'Enter Workflow ID' });
			if (!workflowId) return;
		}

		try {
			const status = await apiService.getWorkflowStatus(workflowId);
			const message = `Workflow: ${status.state}\nSteps: ${status.stats.completed}/${status.stats.totalSteps} completed`;
			notificationService.info(message);
		} catch (error) {
			notificationService.error(`Failed to get status: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
});
