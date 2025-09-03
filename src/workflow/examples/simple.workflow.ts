import { TaskContext, WorkflowDefinition } from '../interfaces';
import { WorkflowBuilder } from '../workflow.builder';

/**
 * Simple workflow example without decorators
 * Demonstrates programmatic workflow creation
 */
export class SimpleWorkflowExample {
  /**
   * Create a simple sequential workflow
   * @returns WorkflowDefinition
   */
  static createSimpleWorkflow(): WorkflowDefinition {
    const builder = new WorkflowBuilder();

    return (
      builder
        .create('simple-workflow', 'Simple Sequential Workflow')
        .withDescription(
          'A basic workflow demonstrating sequential task execution',
        )
        .withInitialInput({ message: 'Hello, Workflow!' })

        // Task 1: Initialize
        .addTask(
          'initialize',
          async (context: TaskContext) => {
            console.log('Initializing workflow with input:', context.input);
            await new Promise((resolve) => setTimeout(resolve, 500));
            return {
              initialized: true,
              timestamp: new Date().toISOString(),
              input: context.input,
            };
          },
          {
            retries: 1,
            timeoutMs: 2000,
          },
        )

        // Task 2: Process (depends on initialize)
        .addTask(
          'process',
          async (context: TaskContext) => {
            const initResult = context.previousResults.get('initialize');
            console.log('Processing data from initialization:', initResult);

            await new Promise((resolve) => setTimeout(resolve, 800));

            return {
              processed: true,
              message: `Processed: ${initResult.input.message}`,
              processedAt: new Date().toISOString(),
            };
          },
          {
            dependencies: ['initialize'],
            retries: 2,
            timeoutMs: 3000,
          },
        )

        // Task 3: Finalize (depends on process)
        .addTask(
          'finalize',
          async (context: TaskContext) => {
            const processResult = context.previousResults.get('process');
            console.log('Finalizing workflow:', processResult);

            await new Promise((resolve) => setTimeout(resolve, 300));

            return {
              finalized: true,
              summary: processResult.message,
              completedAt: new Date().toISOString(),
            };
          },
          {
            dependencies: ['process'],
            retries: 1,
            timeoutMs: 2000,
          },
        )

        .build()
    );
  }

  /**
   * Create a parallel workflow
   * @returns WorkflowDefinition
   */
  static createParallelWorkflow(): WorkflowDefinition {
    return WorkflowBuilder.createParallel(
      'parallel-workflow',
      'Parallel Task Execution',
      [
        {
          id: 'task1',
          handler: async () => {
            console.log('Task 1 executing...');
            await new Promise((resolve) => setTimeout(resolve, 1000));
            return { task: 1, result: 'Task 1 completed' };
          },
          retries: 2,
          timeoutMs: 2000,
        },
        {
          id: 'task2',
          handler: async () => {
            console.log('Task 2 executing...');
            await new Promise((resolve) => setTimeout(resolve, 800));
            return { task: 2, result: 'Task 2 completed' };
          },
          retries: 2,
          timeoutMs: 2000,
        },
        {
          id: 'task3',
          handler: async () => {
            console.log('Task 3 executing...');
            await new Promise((resolve) => setTimeout(resolve, 600));
            return { task: 3, result: 'Task 3 completed' };
          },
          retries: 2,
          timeoutMs: 2000,
        },
      ],
      3, // maxConcurrency
    );
  }

  /**
   * Create a workflow with error handling
   * @returns WorkflowDefinition
   */
  static createErrorHandlingWorkflow(): WorkflowDefinition {
    const builder = new WorkflowBuilder();

    return (
      builder
        .create('error-handling-workflow', 'Workflow with Error Handling')
        .withDescription('Demonstrates retry and error handling capabilities')

        // Task that might fail
        .addTask(
          'unreliableTask',
          async (context: TaskContext) => {
            console.log(`Unreliable task attempt ${context.attempt}...`);

            // Fail on first two attempts
            if (context.attempt < 3) {
              throw new Error(`Failed on attempt ${context.attempt}`);
            }

            return { success: true, attempt: context.attempt };
          },
          {
            retries: 3,
            timeoutMs: 2000,
          },
        )

        // Task with timeout
        .addTask(
          'slowTask',
          async (context: TaskContext) => {
            console.log('Starting slow task...');

            // This will timeout on first attempt
            const delay = context.attempt === 1 ? 3000 : 500;
            await new Promise((resolve) => setTimeout(resolve, delay));

            return { completed: true };
          },
          {
            dependencies: ['unreliableTask'],
            retries: 2,
            timeoutMs: 1000,
          },
        )

        .build()
    );
  }
}
