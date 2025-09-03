/**
 * Custom error classes for workflow engine error handling
 * Provides structured error information with context and categorization
 */

/**
 * Base error class for workflow-related errors
 * @param message - The error message
 * @param code - The error code
 * @param context - The error context
 * @param originalError - The original error
 */
export class WorkflowError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly context: Record<string, any>,
    public readonly originalError?: Error,
  ) {
    super(message);
    this.name = 'WorkflowError';
  }
}

/**
 * Error thrown when task execution fails
 * @param message - The error message
 * @param taskId - The ID of the task
 * @param attempt - The attempt number
 * @param originalError - The original error
 */
export class TaskExecutionError extends Error {
  constructor(
    message: string,
    public readonly taskId: string,
    public readonly attempt: number,
    public readonly originalError?: Error,
  ) {
    super(message);
    this.name = 'TaskExecutionError';
  }
}

/**
 * Error thrown when workflow execution times out
 * @param message - The error message
 * @param workflowId - The ID of the workflow
 * @param timeoutMs - The timeout in milliseconds
 */
export class WorkflowTimeoutError extends Error {
  constructor(
    message: string,
    public readonly workflowId: string,
    public readonly timeoutMs: number,
  ) {
    super(message);
    this.name = 'WorkflowTimeoutError';
  }
}
