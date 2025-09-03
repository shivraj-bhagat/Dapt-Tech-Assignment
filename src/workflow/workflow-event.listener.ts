import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WorkflowEvent } from './enums/events.enum';

/**
 * Event listener for workflow lifecycle events
 * Provides centralized logging and monitoring
 */
@Injectable()
export class WorkflowEventListener {
  // Event statistics
  private eventStats = {
    workflowsStarted: 0,
    workflowsCompleted: 0,
    workflowsFailed: 0,
    tasksStarted: 0,
    tasksCompleted: 0,
    tasksFailed: 0,
    taskRetries: 0,
  };
  private readonly logger = new Logger(WorkflowEventListener.name);

  @OnEvent(WorkflowEvent.WORKFLOW_STARTED)
  handleWorkflowStarted(payload: any): void {
    this.logger.log(
      `🚀 Workflow Started: ${payload.workflowId} - ${payload.name}`,
    );
  }

  @OnEvent(WorkflowEvent.WORKFLOW_COMPLETED)
  handleWorkflowCompleted(payload: any): void {
    const duration = payload.result?.duration || 0;
    this.logger.log(
      `✅ Workflow Completed: ${payload.workflowId} - Duration: ${duration}ms`,
    );
  }

  @OnEvent(WorkflowEvent.WORKFLOW_FAILED)
  handleWorkflowFailed(payload: any): void {
    this.logger.error(
      `❌ Workflow Failed: ${payload.workflowId} - Error: ${payload.error}`,
    );
  }

  @OnEvent(WorkflowEvent.TASK_STARTED)
  handleTaskStarted(payload: any): void {
    this.logger.debug(
      `▶️  Task Started: ${payload.taskId} in workflow ${payload.workflowId}`,
    );
  }

  @OnEvent(WorkflowEvent.TASK_COMPLETED)
  handleTaskCompleted(payload: any): void {
    this.logger.debug(
      `✔️  Task Completed: ${payload.taskId} - Duration: ${payload.duration}ms - Attempts: ${payload.attempts}`,
    );
  }

  @OnEvent(WorkflowEvent.TASK_FAILED)
  handleTaskFailed(payload: any): void {
    this.logger.warn(
      `❌ Task Failed: ${payload.taskId} - Error: ${payload.error} - Attempts: ${payload.attempts}`,
    );
  }

  @OnEvent(WorkflowEvent.TASK_RETRY)
  handleTaskRetry(payload: any): void {
    this.logger.debug(
      `🔄 Task Retry: ${payload.taskId} - Attempt ${payload.attempt}/${payload.maxRetries}`,
    );
  }

  @OnEvent(WorkflowEvent.WORKFLOW_STARTED)
  updateWorkflowStartedStats(): void {
    this.eventStats.workflowsStarted++;
  }

  @OnEvent(WorkflowEvent.WORKFLOW_COMPLETED)
  updateWorkflowCompletedStats(): void {
    this.eventStats.workflowsCompleted++;
  }

  @OnEvent(WorkflowEvent.WORKFLOW_FAILED)
  updateWorkflowFailedStats(): void {
    this.eventStats.workflowsFailed++;
  }

  @OnEvent(WorkflowEvent.TASK_STARTED)
  updateTaskStartedStats(): void {
    this.eventStats.tasksStarted++;
  }

  @OnEvent(WorkflowEvent.TASK_COMPLETED)
  updateTaskCompletedStats(): void {
    this.eventStats.tasksCompleted++;
  }

  @OnEvent(WorkflowEvent.TASK_FAILED)
  updateTaskFailedStats(): void {
    this.eventStats.tasksFailed++;
  }

  @OnEvent(WorkflowEvent.TASK_RETRY)
  updateTaskRetryStats(): void {
    this.eventStats.taskRetries++;
  }

  /**
   * Get current event statistics
   * @returns Event statistics
   */
  getStats(): typeof this.eventStats {
    return { ...this.eventStats };
  }
}
