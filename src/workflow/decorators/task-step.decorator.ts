import 'reflect-metadata';
import { TaskStepMetadata } from '../interfaces';

const TASK_STEP_METADATA_KEY = Symbol('task:step');

/**
 * Task registry entry interface
 */
export interface TaskRegistryEntry {
  metadata: TaskStepMetadata;
  target: any;
  propertyKey: string;
}

/**
 * Task registry service interface
 */
export interface ITaskRegistry {
  registerTask(
    metadata: TaskStepMetadata,
    target: any,
    propertyKey: string,
  ): void;
  getTask(metadataId: string): TaskRegistryEntry | undefined;
  getAllTasks(): Map<string, TaskRegistryEntry>;
  clear(): void;
}

/**
 * In-memory task registry implementation
 * Note: In production, this should be replaced with a database or Redis
 */
export class TaskRegistry implements ITaskRegistry {
  private readonly tasks = new Map<string, TaskRegistryEntry>();

  registerTask(
    metadata: TaskStepMetadata,
    target: any,
    propertyKey: string,
  ): void {
    this.tasks.set(metadata.id, { metadata, target, propertyKey });
  }

  getTask(metadataId: string): TaskRegistryEntry | undefined {
    return this.tasks.get(metadataId);
  }

  getAllTasks(): Map<string, TaskRegistryEntry> {
    return new Map(this.tasks);
  }

  clear(): void {
    this.tasks.clear();
  }
}

/**
 * Global task registry instance
 * Note: In production, inject this via dependency injection
 */
export const GlobalTaskRegistry = new TaskRegistry();

/**
 * Decorator for defining workflow task steps
 * @param metadata - Task step configuration
 * @returns A method decorator
 */
export function TaskStep(metadata: TaskStepMetadata): MethodDecorator {
  return (
    target: any,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ) => {
    if (typeof propertyKey !== 'string') {
      throw new Error(
        'TaskStep decorator can only be applied to methods with string names',
      );
    }

    // Validate the method is async
    const originalMethod = descriptor.value;
    if (typeof originalMethod !== 'function') {
      throw new Error(`TaskStep decorator can only be applied to methods`);
    }

    // Validate metadata
    if (!metadata.id || typeof metadata.id !== 'string') {
      throw new Error('Task ID is required and must be a string');
    }

    // Store metadata using reflect-metadata
    Reflect.defineMetadata(
      TASK_STEP_METADATA_KEY,
      metadata,
      target,
      propertyKey,
    );

    // Register in global registry
    GlobalTaskRegistry.registerTask(metadata, target, propertyKey);

    // Wrap the method to add validation and error handling
    descriptor.value = async function (...args: any[]) {
      try {
        // Ensure the method returns a promise
        const result = originalMethod.apply(this, args);
        if (!(result instanceof Promise)) {
          return Promise.resolve(result);
        }
        return result;
      } catch (error) {
        // Log error and rethrow with context
        console.error(`Task ${metadata.id} execution failed:`, error);
        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Get task metadata from a decorated method
 * @param target - The target object
 * @param propertyKey - The property key
 * @returns The task metadata
 */
export function getTaskMetadata(
  target: any,
  propertyKey: string,
): TaskStepMetadata | undefined {
  return Reflect.getMetadata(TASK_STEP_METADATA_KEY, target, propertyKey);
}

/**
 * Get all task metadata from a class
 * @param target - The target object
 * @returns A map of task metadata
 */
export function getAllTaskMetadata(target: any): Map<string, TaskStepMetadata> {
  const metadata = new Map<string, TaskStepMetadata>();

  // Get all property names including inherited ones
  const propertyNames = new Set<string>();
  let currentTarget = target;

  while (currentTarget && currentTarget !== Object.prototype) {
    Object.getOwnPropertyNames(currentTarget).forEach((name) =>
      propertyNames.add(name),
    );
    currentTarget = Object.getPrototypeOf(currentTarget);
  }

  // Check each property for task metadata
  for (const propertyName of propertyNames) {
    const taskMetadata = getTaskMetadata(target, propertyName);
    if (taskMetadata) {
      metadata.set(propertyName, taskMetadata);
    }
  }

  return metadata;
}

/**
 * Clear the task registry (useful for testing)
 * @returns void
 */
export function clearTaskRegistry(): void {
  GlobalTaskRegistry.clear();
}
