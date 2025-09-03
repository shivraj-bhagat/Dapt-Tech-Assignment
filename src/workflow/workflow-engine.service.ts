import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  TaskDefinition,
  TaskResult,
  TaskContext,
  WorkflowDefinition,
  WorkflowResult,
  WorkflowExecutionOptions,
} from './interfaces';
import { WorkflowEvent, TaskStatus } from './enums/events.enum';
import { WorkflowError } from './errors';

// Configuration constants
const WORKFLOW_CONFIG = {
  DEFAULT_MAX_CONCURRENCY: 5,
  DEFAULT_TASK_RETRIES: 3,
  DEFAULT_TASK_TIMEOUT_MS: 30000,
  MAX_RETRY_DELAY_MS: 10000,
  TASK_POLLING_INTERVAL_MS: 100,
  EXPONENTIAL_BACKOFF_BASE_MS: 1000,
} as const;

// Internal task execution state
interface TaskExecutionState {
  task: TaskDefinition;
  status: TaskStatus;
  result?: any;
  error?: Error;
  attempts: number;
  startTime?: Date;
  endTime?: Date;
}

// Workflow execution context
interface WorkflowExecutionContext {
  workflowId: string;
  tasks: Map<string, TaskExecutionState>;
  results: Map<string, any>;
  startTime: Date;
  abortController: AbortController;
  timeoutId?: NodeJS.Timeout;
}

// Task execution tracking
interface TaskExecutionTracker {
  pendingTasks: Set<string>;
  runningTasks: Set<string>;
  completedTasks: Set<string>;
  failedTasks: Set<string>;
}

@Injectable()
export class WorkflowEngineService {
  private readonly logger = new Logger(WorkflowEngineService.name);
  private readonly runningWorkflows = new Map<
    string,
    WorkflowExecutionContext
  >();

  constructor(private readonly eventEmitter: EventEmitter2) {}

  /**
   * Execute a workflow with the given definition
   * @param workflow - The workflow definition
   * @param options - The workflow execution options
   * @returns The workflow execution result
   */
  async run<T>(
    workflow: WorkflowDefinition<T>,
    options: WorkflowExecutionOptions = {},
  ): Promise<WorkflowResult> {
    const startTime = new Date();
    const context = this.createExecutionContext(workflow);

    // Set workflow timeout if specified
    this.setWorkflowTimeout(workflow, context, options);

    this.runningWorkflows.set(workflow.id, context);

    try {
      // Emit workflow started event
      this.emitWorkflowEvent(WorkflowEvent.WORKFLOW_STARTED, {
        workflowId: workflow.id,
        name: workflow.name,
        timestamp: startTime,
      });

      // Initialize and validate workflow
      this.initializeTaskStates(workflow, context);
      this.validateWorkflowDependencies(workflow);

      // Execute tasks
      await this.executeWorkflowTasks(workflow, context, options);

      // Prepare and return result
      const result = this.prepareWorkflowResult(workflow, context, startTime);

      // Emit workflow completed event
      this.emitWorkflowEvent(WorkflowEvent.WORKFLOW_COMPLETED, {
        workflowId: workflow.id,
        result,
        timestamp: new Date(),
      });

      return result;
    } catch (error) {
      await this.handleWorkflowError(workflow, error, startTime);
      throw error;
    } finally {
      this.cleanupWorkflow(context);
    }
  }

  /**
   * Abort a running workflow
   */
  async abortWorkflow(workflowId: string, reason?: string): Promise<void> {
    const context = this.runningWorkflows.get(workflowId);
    if (context) {
      context.abortController.abort();

      this.emitWorkflowEvent(WorkflowEvent.WORKFLOW_ABORTED, {
        workflowId,
        reason: reason || 'Manual abort',
        timestamp: new Date(),
      });

      this.logger.warn(`Workflow ${workflowId} aborted: ${reason}`);
    }
  }

  /**
   * Execute tasks respecting dependencies and concurrency
   */
  private async executeWorkflowTasks<T>(
    workflow: WorkflowDefinition<T>,
    context: WorkflowExecutionContext,
    options: WorkflowExecutionOptions,
  ): Promise<void> {
    const maxConcurrency =
      options.maxConcurrency ||
      workflow.maxConcurrency ||
      WORKFLOW_CONFIG.DEFAULT_MAX_CONCURRENCY;
    const tracker = this.createTaskExecutionTracker(workflow);

    while (this.hasRemainingTasks(tracker)) {
      // Check for abort signal
      if (options.signal?.aborted) {
        throw new Error('Workflow execution aborted');
      }

      // Find and execute ready tasks
      const readyTasks = this.findReadyTasks(
        workflow,
        tracker,
        maxConcurrency - tracker.runningTasks.size,
      );
      await this.executeReadyTasks(
        readyTasks,
        workflow,
        context,
        options,
        tracker,
      );
    }

    // Check for blocked tasks
    this.checkForBlockedTasks(tracker);
  }

  /**
   * Find tasks that are ready to execute
   */
  private findReadyTasks(
    workflow: WorkflowDefinition,
    tracker: TaskExecutionTracker,
    maxCount: number,
  ): string[] {
    const readyTasks: string[] = [];

    for (const taskId of tracker.pendingTasks) {
      if (readyTasks.length >= maxCount) break;

      const task = workflow.tasks.find((t) => t.id === taskId)!;
      if (this.isTaskReady(task, tracker)) {
        readyTasks.push(taskId);
      }
    }

    return readyTasks;
  }

  /**
   * Check if a task is ready to execute
   */
  private isTaskReady(
    task: TaskDefinition,
    tracker: TaskExecutionTracker,
  ): boolean {
    const dependencies = task.dependencies || [];
    const dependenciesMet = dependencies.every((dep) =>
      tracker.completedTasks.has(dep),
    );
    const hasFailedDependency = dependencies.some((dep) =>
      tracker.failedTasks.has(dep),
    );

    return dependenciesMet && !hasFailedDependency;
  }

  /**
   * Execute a set of ready tasks
   */
  private async executeReadyTasks(
    readyTasks: string[],
    workflow: WorkflowDefinition,
    context: WorkflowExecutionContext,
    options: WorkflowExecutionOptions,
    tracker: TaskExecutionTracker,
  ): Promise<void> {
    const taskPromises = readyTasks.map(async (taskId) => {
      tracker.pendingTasks.delete(taskId);
      tracker.runningTasks.add(taskId);

      try {
        const task = workflow.tasks.find((t) => t.id === taskId)!;
        const result = await this.executeSingleTask(
          task,
          workflow,
          context,
          options,
        );

        tracker.completedTasks.add(taskId);
        context.results.set(taskId, result);
      } catch (error) {
        tracker.failedTasks.add(taskId);

        if (!options.continueOnError) {
          throw error;
        }
      } finally {
        tracker.runningTasks.delete(taskId);
      }
    });

    // Wait for at least one task to complete if we have running tasks
    if (taskPromises.length > 0) {
      await Promise.race(taskPromises);
    } else if (tracker.runningTasks.size > 0) {
      // Wait for any running task to complete
      await this.delay(WORKFLOW_CONFIG.TASK_POLLING_INTERVAL_MS);
    }
  }

  /**
   * Execute a single task with retries and timeout
   */
  private async executeSingleTask<T>(
    task: TaskDefinition<T>,
    workflow: WorkflowDefinition<T>,
    context: WorkflowExecutionContext,
    options: WorkflowExecutionOptions,
  ): Promise<any> {
    const state = context.tasks.get(task.id)!;
    const maxRetries = task.retries ?? WORKFLOW_CONFIG.DEFAULT_TASK_RETRIES;
    const timeoutMs = task.timeoutMs ?? WORKFLOW_CONFIG.DEFAULT_TASK_TIMEOUT_MS;

    this.initializeTaskExecution(state);

    // Emit task started event
    this.emitTaskEvent(WorkflowEvent.TASK_STARTED, {
      workflowId: workflow.id,
      taskId: task.id,
      timestamp: state.startTime!,
    });

    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      state.attempts = attempt;

      try {
        const result = await this.executeTaskWithTimeout(
          task,
          workflow,
          context,
          timeoutMs,
        );
        return this.handleTaskSuccess(
          state,
          task,
          workflow,
          result,
          attempt,
          options,
        );
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        this.logger.warn(
          `Task ${task.id} failed on attempt ${attempt}/${maxRetries}: ${lastError.message}`,
        );

        if (attempt < maxRetries) {
          await this.handleTaskRetry(
            task,
            workflow,
            attempt,
            maxRetries,
            lastError,
          );
        }
      }
    }

    // Task failed after all retries
    return this.handleTaskFailure(
      state,
      task,
      workflow,
      lastError!,
      maxRetries,
      options,
    );
  }

  /**
   * Execute task with timeout and abort signal
   */
  private async executeTaskWithTimeout<T>(
    task: TaskDefinition<T>,
    workflow: WorkflowDefinition<T>,
    context: WorkflowExecutionContext,
    timeoutMs: number,
  ): Promise<any> {
    const taskContext: TaskContext<T> = {
      input: workflow.initialInput as T,
      previousResults: new Map(context.results),
      metadata: task.metadata || {},
      attempt: context.tasks.get(task.id)!.attempts,
    };

    return this.executeWithTimeout(
      () => task.handler(taskContext),
      timeoutMs,
      context.abortController.signal,
    );
  }

  /**
   * Handle successful task execution
   */
  private handleTaskSuccess(
    state: TaskExecutionState,
    task: TaskDefinition,
    workflow: WorkflowDefinition,
    result: any,
    attempt: number,
    options: WorkflowExecutionOptions,
  ): any {
    state.status = TaskStatus.COMPLETED;
    state.result = result;
    state.endTime = new Date();

    // Emit task completed event
    this.emitTaskEvent(WorkflowEvent.TASK_COMPLETED, {
      workflowId: workflow.id,
      taskId: task.id,
      result,
      duration: state.endTime.getTime() - state.startTime!.getTime(),
      attempts: attempt,
      timestamp: state.endTime,
    });

    // Call progress callback if provided
    if (options.onProgress) {
      options.onProgress(task.id, TaskStatus.COMPLETED);
    }

    return result;
  }

  /**
   * Handle task retry
   */
  private async handleTaskRetry(
    task: TaskDefinition,
    workflow: WorkflowDefinition,
    attempt: number,
    maxRetries: number,
    error: Error,
  ): Promise<void> {
    // Emit retry event
    this.emitTaskEvent(WorkflowEvent.TASK_RETRY, {
      workflowId: workflow.id,
      taskId: task.id,
      attempt,
      maxRetries,
      error: error.message,
      timestamp: new Date(),
    });

    // Wait before retry (exponential backoff)
    const delayMs = Math.min(
      WORKFLOW_CONFIG.EXPONENTIAL_BACKOFF_BASE_MS * Math.pow(2, attempt - 1),
      WORKFLOW_CONFIG.MAX_RETRY_DELAY_MS,
    );
    await this.delay(delayMs);
  }

  /**
   * Handle task failure after all retries
   */
  private handleTaskFailure(
    state: TaskExecutionState,
    task: TaskDefinition,
    workflow: WorkflowDefinition,
    error: Error,
    maxRetries: number,
    options: WorkflowExecutionOptions,
  ): never {
    state.status = TaskStatus.FAILED;
    state.error = error;
    state.endTime = new Date();

    // Emit task failed event
    this.emitTaskEvent(WorkflowEvent.TASK_FAILED, {
      workflowId: workflow.id,
      taskId: task.id,
      error: error.message,
      attempts: maxRetries,
      timestamp: state.endTime,
    });

    // Call progress callback if provided
    if (options.onProgress) {
      options.onProgress(task.id, TaskStatus.FAILED);
    }

    throw error;
  }

  /**
   * Execute a function with timeout
   */
  private async executeWithTimeout<R>(
    fn: () => Promise<R>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      let timeoutId: NodeJS.Timeout;
      let abortHandler: (() => void) | undefined;

      const cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        if (abortHandler && signal) {
          signal.removeEventListener('abort', abortHandler);
        }
      };

      // Set timeout
      timeoutId = setTimeout(() => {
        cleanup();
        reject(new Error(`Task execution timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      // Handle abort signal
      if (signal) {
        abortHandler = () => {
          cleanup();
          reject(new Error('Task execution aborted'));
        };
        signal.addEventListener('abort', abortHandler);
      }

      // Execute function
      fn()
        .then((result) => {
          cleanup();
          resolve(result);
        })
        .catch((error) => {
          cleanup();
          reject(error);
        });
    });
  }

  /**
   * Create execution context for a workflow
   */
  private createExecutionContext(
    workflow: WorkflowDefinition,
  ): WorkflowExecutionContext {
    return {
      workflowId: workflow.id,
      tasks: new Map(),
      results: new Map(),
      startTime: new Date(),
      abortController: new AbortController(),
    };
  }

  /**
   * Create task execution tracker
   */
  private createTaskExecutionTracker(
    workflow: WorkflowDefinition,
  ): TaskExecutionTracker {
    return {
      pendingTasks: new Set(workflow.tasks.map((t) => t.id)),
      runningTasks: new Set<string>(),
      completedTasks: new Set<string>(),
      failedTasks: new Set<string>(),
    };
  }

  /**
   * Set workflow timeout
   */
  private setWorkflowTimeout(
    workflow: WorkflowDefinition,
    context: WorkflowExecutionContext,
    options: WorkflowExecutionOptions,
  ): void {
    if (options.timeoutMs) {
      context.timeoutId = setTimeout(() => {
        this.abortWorkflow(
          workflow.id,
          `Workflow timeout after ${options.timeoutMs}ms`,
        );
      }, options.timeoutMs);
    }
  }

  /**
   * Initialize task states
   */
  private initializeTaskStates(
    workflow: WorkflowDefinition,
    context: WorkflowExecutionContext,
  ): void {
    for (const task of workflow.tasks) {
      context.tasks.set(task.id, {
        task,
        status: TaskStatus.PENDING,
        attempts: 0,
      });
    }
  }

  /**
   * Initialize task execution
   */
  private initializeTaskExecution(state: TaskExecutionState): void {
    state.startTime = new Date();
    state.status = TaskStatus.RUNNING;
  }

  /**
   * Validate workflow dependencies
   */
  private validateWorkflowDependencies(workflow: WorkflowDefinition): void {
    this.validateTaskDependencies(workflow);
    this.checkCircularDependencies(workflow);
  }

  /**
   * Validate task dependencies
   */
  private validateTaskDependencies(workflow: WorkflowDefinition): void {
    const taskIds = new Set(workflow.tasks.map((t) => t.id));

    for (const task of workflow.tasks) {
      if (task.dependencies) {
        for (const dep of task.dependencies) {
          if (!taskIds.has(dep)) {
            throw new Error(
              `Task ${task.id} has invalid dependency: ${dep} does not exist`,
            );
          }
        }
      }
    }
  }

  /**
   * Check for circular dependencies using DFS
   */
  private checkCircularDependencies(workflow: WorkflowDefinition): void {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (taskId: string): boolean => {
      visited.add(taskId);
      recursionStack.add(taskId);

      const task = workflow.tasks.find((t) => t.id === taskId);
      if (task?.dependencies) {
        for (const dep of task.dependencies) {
          if (!visited.has(dep)) {
            if (hasCycle(dep)) return true;
          } else if (recursionStack.has(dep)) {
            return true;
          }
        }
      }

      recursionStack.delete(taskId);
      return false;
    };

    for (const task of workflow.tasks) {
      if (!visited.has(task.id)) {
        if (hasCycle(task.id)) {
          throw new Error(
            `Circular dependency detected involving task: ${task.id}`,
          );
        }
      }
    }
  }

  /**
   * Check if there are remaining tasks to process
   */
  private hasRemainingTasks(tracker: TaskExecutionTracker): boolean {
    return tracker.pendingTasks.size > 0 || tracker.runningTasks.size > 0;
  }

  /**
   * Check for blocked tasks
   */
  private checkForBlockedTasks(tracker: TaskExecutionTracker): void {
    if (tracker.pendingTasks.size > 0) {
      const blockedTasks = Array.from(tracker.pendingTasks);
      throw new Error(
        `Tasks blocked due to failed dependencies: ${blockedTasks.join(', ')}`,
      );
    }
  }

  /**
   * Handle workflow error
   */
  private async handleWorkflowError(
    workflow: WorkflowDefinition,
    error: any,
    startTime: Date,
  ): Promise<void> {
    // Create structured error with context
    const workflowError = new WorkflowError(
      `Workflow execution failed: ${error instanceof Error ? error.message : String(error)}`,
      'WORKFLOW_EXECUTION_FAILED',
      {
        workflowId: workflow.id,
        workflowName: workflow.name,
        startTime,
        endTime: new Date(),
      },
      error instanceof Error ? error : undefined,
    );

    // Emit workflow failed event with structured error
    this.emitWorkflowEvent(WorkflowEvent.WORKFLOW_FAILED, {
      workflowId: workflow.id,
      error: {
        message: workflowError.message,
        code: workflowError.code,
        context: workflowError.context,
      },
      timestamp: new Date(),
    });

    throw workflowError;
  }

  /**
   * Cleanup workflow resources
   */
  private cleanupWorkflow(context: WorkflowExecutionContext): void {
    if (context.timeoutId) {
      clearTimeout(context.timeoutId);
    }
    this.runningWorkflows.delete(context.workflowId);
  }

  /**
   * Prepare workflow execution result
   */
  private prepareWorkflowResult(
    workflow: WorkflowDefinition,
    context: WorkflowExecutionContext,
    startTime: Date,
  ): WorkflowResult {
    const endTime = new Date();
    const results = new Map<string, TaskResult>();
    const errors: Array<{ taskId: string; error: Error }> = [];

    for (const [taskId, state] of context.tasks) {
      const taskResult: TaskResult = {
        taskId,
        status: state.status,
        result: state.result,
        error: state.error,
        startTime: state.startTime || startTime,
        endTime: state.endTime || endTime,
        duration:
          state.endTime && state.startTime
            ? state.endTime.getTime() - state.startTime.getTime()
            : 0,
        attempts: state.attempts,
      };

      results.set(taskId, taskResult);

      if (state.error) {
        errors.push({ taskId, error: state.error });
      }
    }

    const hasFailures = errors.length > 0;
    const allCompleted = Array.from(context.tasks.values()).every(
      (s) => s.status === TaskStatus.COMPLETED,
    );

    return {
      workflowId: workflow.id,
      status: allCompleted ? 'completed' : hasFailures ? 'failed' : 'partial',
      results,
      startTime,
      endTime,
      duration: endTime.getTime() - startTime.getTime(),
      errors,
    };
  }

  /**
   * Emit workflow lifecycle event with logging
   */
  private emitWorkflowEvent(event: WorkflowEvent, payload: any): void {
    this.emitEvent(event, payload);
  }

  /**
   * Emit task lifecycle event with logging
   */
  private emitTaskEvent(event: WorkflowEvent, payload: any): void {
    this.emitEvent(event, payload);
  }

  /**
   * Emit lifecycle event with logging
   */
  private emitEvent(event: WorkflowEvent, payload: any): void {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${event}: ${JSON.stringify(payload, null, 2)}`;

    // Log to console
    this.logger.log(logMessage);

    // Emit event for external listeners
    this.eventEmitter.emit(event, payload);
  }

  /**
   * Utility function for delays
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get workflow status and statistics
   */
  getWorkflowStatus(
    workflowId: string,
  ): { status: string; startTime: Date; duration: number } | null {
    const context = this.runningWorkflows.get(workflowId);
    if (!context) return null;

    const now = new Date();
    const duration = now.getTime() - context.startTime.getTime();

    return {
      status: 'running',
      startTime: context.startTime,
      duration,
    };
  }

  /**
   * Get all running workflows
   */
  getRunningWorkflows(): Array<{
    id: string;
    startTime: Date;
    duration: number;
  }> {
    const now = new Date();
    return Array.from(this.runningWorkflows.entries()).map(([id, context]) => ({
      id,
      startTime: context.startTime,
      duration: now.getTime() - context.startTime.getTime(),
    }));
  }

  /**
   * Health check method
   */
  getHealthStatus(): {
    status: string;
    runningWorkflows: number;
    memoryUsage: NodeJS.MemoryUsage;
  } {
    return {
      status: 'healthy',
      runningWorkflows: this.runningWorkflows.size,
      memoryUsage: process.memoryUsage(),
    };
  }
}
