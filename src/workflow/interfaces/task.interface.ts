import { TaskStatus } from '../enums';

/**
 * Task handler function type
 */
export type TaskHandler<T = any, R = any> = (
  context: TaskContext<T>,
) => Promise<R>;

/**
 * Task context passed to handler functions
 */
export interface TaskContext<T = any> {
  input: T;
  previousResults: Map<string, any>;
  metadata: Record<string, any>;
  attempt: number;
}

/**
 * Task definition interface
 */
export interface TaskDefinition<T = any, R = any> {
  id: string;
  handler: TaskHandler<T, R>;
  dependencies?: string[];
  retries?: number;
  timeoutMs?: number;
  metadata?: Record<string, any>;
}

/**
 * Task execution result
 */
export interface TaskResult<R = any> {
  taskId: string;
  status: TaskStatus;
  result?: R;
  error?: Error;
  startTime: Date;
  endTime: Date;
  duration: number;
  attempts: number;
}

/**
 * Task step metadata for decorator
 */
export interface TaskStepMetadata {
  id: string;
  dependencies?: string[];
  retries?: number;
  timeoutMs?: number;
  description?: string;
}

/**
 * Workflow definition interface
 */
export interface WorkflowDefinition<T = any> {
  id: string;
  name: string;
  description?: string;
  tasks: TaskDefinition<T>[];
  initialInput?: T;
  maxConcurrency?: number;
}

/**
 * Workflow execution result
 */
export interface WorkflowResult {
  workflowId: string;
  status: 'completed' | 'failed' | 'partial';
  results: Map<string, TaskResult>;
  startTime: Date;
  endTime: Date;
  duration: number;
  errors: Array<{ taskId: string; error: Error }>;
}

/**
 * Task execution options
 */
export interface TaskExecutionOptions {
  signal?: AbortSignal;
  onProgress?: (taskId: string, status: TaskStatus) => void;
}

/**
 * Workflow execution options
 */
export interface WorkflowExecutionOptions extends TaskExecutionOptions {
  maxConcurrency?: number;
  continueOnError?: boolean;
  timeoutMs?: number;
}
