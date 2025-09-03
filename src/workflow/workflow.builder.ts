import { Injectable } from '@nestjs/common';
import { TaskDefinition, TaskHandler, WorkflowDefinition } from './interfaces';
import {
  getAllTaskMetadata,
  GlobalTaskRegistry,
} from './decorators/task-step.decorator';

/**
 * Builder class for creating workflow definitions
 * Supports both decorator-based and programmatic task definition
 */
@Injectable()
export class WorkflowBuilder {
  private workflowId: string;
  private workflowName: string;
  private workflowDescription?: string;
  private tasks: TaskDefinition[] = [];
  private initialInput: any;
  private maxConcurrency?: number;

  /**
   * Start building a new workflow
   */
  create(id: string, name: string): WorkflowBuilder {
    this.workflowId = id;
    this.workflowName = name;
    this.tasks = [];
    return this;
  }

  /**
   * Set workflow description
   */
  withDescription(description: string): WorkflowBuilder {
    this.workflowDescription = description;
    return this;
  }

  /**
   * Set initial input for the workflow
   */
  withInitialInput<T>(input: T): WorkflowBuilder {
    this.initialInput = input;
    return this;
  }

  /**
   * Set maximum concurrency for parallel task execution
   */
  withMaxConcurrency(maxConcurrency: number): WorkflowBuilder {
    this.maxConcurrency = maxConcurrency;
    return this;
  }

  /**
   * Add a task to the workflow
   */
  addTask<T = any, R = any>(
    id: string,
    handler: TaskHandler<T, R>,
    options: {
      dependencies?: string[];
      retries?: number;
      timeoutMs?: number;
      metadata?: Record<string, any>;
    } = {},
  ): WorkflowBuilder {
    const task: TaskDefinition<T, R> = {
      id,
      handler,
      ...options,
    };
    this.tasks.push(task);
    return this;
  }

  /**
   * Add tasks from a class with @TaskStep decorators
   */
  addTasksFromClass(instance: any): WorkflowBuilder {
    const prototype = Object.getPrototypeOf(instance);
    const taskMetadata = getAllTaskMetadata(prototype);

    for (const [methodName, metadata] of taskMetadata) {
      const handler = instance[methodName].bind(instance);
      this.addTask(metadata.id, handler, {
        dependencies: metadata.dependencies,
        retries: metadata.retries,
        timeoutMs: metadata.timeoutMs,
        metadata: { description: metadata.description },
      });
    }

    return this;
  }

  /**
   * Add tasks from the global task registry
   */
  addTasksFromRegistry(taskIds?: string[]): WorkflowBuilder {
    const tasksToAdd =
      taskIds || Array.from(GlobalTaskRegistry.getAllTasks().keys());

    for (const taskId of tasksToAdd) {
      const entry = GlobalTaskRegistry.getTask(taskId);
      if (entry) {
        const { metadata, target, propertyKey } = entry;

        // Create an instance if target is a class
        const instance = typeof target === 'function' ? new target() : target;
        const handler = instance[propertyKey].bind(instance);

        this.addTask(metadata.id, handler, {
          dependencies: metadata.dependencies,
          retries: metadata.retries,
          timeoutMs: metadata.timeoutMs,
          metadata: { description: metadata.description },
        });
      }
    }

    return this;
  }

  /**
   * Build the workflow definition
   */
  build(): WorkflowDefinition {
    if (!this.workflowId || !this.workflowName) {
      throw new Error('Workflow ID and name are required');
    }

    if (this.tasks.length === 0) {
      throw new Error('Workflow must have at least one task');
    }

    return {
      id: this.workflowId,
      name: this.workflowName,
      description: this.workflowDescription,
      tasks: this.tasks,
      initialInput: this.initialInput,
      maxConcurrency: this.maxConcurrency,
    };
  }

  /**
   * Create a simple sequential workflow
   */
  static createSequential(
    id: string,
    name: string,
    tasks: Array<{
      id: string;
      handler: TaskHandler;
      retries?: number;
      timeoutMs?: number;
    }>,
  ): WorkflowDefinition {
    const builder = new WorkflowBuilder();
    builder.create(id, name);

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const dependencies = i > 0 ? [tasks[i - 1].id] : undefined;

      builder.addTask(task.id, task.handler, {
        dependencies,
        retries: task.retries,
        timeoutMs: task.timeoutMs,
      });
    }

    return builder.build();
  }

  /**
   * Create a parallel workflow (all tasks run concurrently)
   */
  static createParallel(
    id: string,
    name: string,
    tasks: Array<{
      id: string;
      handler: TaskHandler;
      retries?: number;
      timeoutMs?: number;
    }>,
    maxConcurrency?: number,
  ): WorkflowDefinition {
    const builder = new WorkflowBuilder();
    builder.create(id, name).withMaxConcurrency(maxConcurrency || tasks.length);

    for (const task of tasks) {
      builder.addTask(task.id, task.handler, {
        retries: task.retries,
        timeoutMs: task.timeoutMs,
      });
    }

    return builder.build();
  }

  /**
   * Create a fan-out/fan-in workflow pattern
   */
  static createFanOutFanIn(
    id: string,
    name: string,
    initialTask: {
      id: string;
      handler: TaskHandler;
    },
    parallelTasks: Array<{
      id: string;
      handler: TaskHandler;
      retries?: number;
      timeoutMs?: number;
    }>,
    finalTask: {
      id: string;
      handler: TaskHandler;
    },
  ): WorkflowDefinition {
    const builder = new WorkflowBuilder();
    builder.create(id, name);

    // Add initial task
    builder.addTask(initialTask.id, initialTask.handler);

    // Add parallel tasks (all depend on initial task)
    for (const task of parallelTasks) {
      builder.addTask(task.id, task.handler, {
        dependencies: [initialTask.id],
        retries: task.retries,
        timeoutMs: task.timeoutMs,
      });
    }

    // Add final task (depends on all parallel tasks)
    builder.addTask(finalTask.id, finalTask.handler, {
      dependencies: parallelTasks.map((t) => t.id),
    });

    return builder.build();
  }
}
