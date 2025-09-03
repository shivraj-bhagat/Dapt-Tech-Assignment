import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { WorkflowEngineService } from './workflow-engine.service';
import { WorkflowBuilder } from './workflow.builder';
import { TaskContext, WorkflowDefinition } from './interfaces';
import { WorkflowEvent, TaskStatus } from './enums/events.enum';

describe('WorkflowEngineService', () => {
  let service: WorkflowEngineService;
  let eventEmitter: EventEmitter2;
  let builder: WorkflowBuilder;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [WorkflowEngineService, WorkflowBuilder],
    }).compile();

    service = module.get<WorkflowEngineService>(WorkflowEngineService);
    eventEmitter = module.get<EventEmitter2>(EventEmitter2);
    builder = module.get<WorkflowBuilder>(WorkflowBuilder);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Simple Workflow Execution', () => {
    it('should execute a simple sequential workflow', async () => {
      const workflow: WorkflowDefinition = builder
        .create('test-workflow', 'Test Workflow')
        .addTask('task1', async () => {
          return { result: 'task1-result' };
        })
        .addTask(
          'task2',
          async (context: TaskContext) => {
            const task1Result = context.previousResults.get('task1');
            return { result: `task2-result-${task1Result.result}` };
          },
          { dependencies: ['task1'] },
        )
        .build();

      const result = await service.run(workflow);

      expect(result.status).toBe('completed');
      expect(result.results.size).toBe(2);
      expect(result.results.get('task1')?.status).toBe(TaskStatus.COMPLETED);
      expect(result.results.get('task2')?.status).toBe(TaskStatus.COMPLETED);
      expect(result.results.get('task2')?.result).toEqual({
        result: 'task2-result-task1-result',
      });
    });

    it('should execute tasks in parallel when no dependencies exist', async () => {
      const executionOrder: string[] = [];

      const workflow: WorkflowDefinition = builder
        .create('parallel-test', 'Parallel Test')
        .withMaxConcurrency(3)
        .addTask('task1', async () => {
          executionOrder.push('task1-start');
          await new Promise((resolve) => setTimeout(resolve, 100));
          executionOrder.push('task1-end');
          return 'task1';
        })
        .addTask('task2', async () => {
          executionOrder.push('task2-start');
          await new Promise((resolve) => setTimeout(resolve, 50));
          executionOrder.push('task2-end');
          return 'task2';
        })
        .addTask('task3', async () => {
          executionOrder.push('task3-start');
          await new Promise((resolve) => setTimeout(resolve, 75));
          executionOrder.push('task3-end');
          return 'task3';
        })
        .build();

      const result = await service.run(workflow);

      expect(result.status).toBe('completed');
      // Tasks should start in parallel
      expect(executionOrder[0]).toMatch(/task\d-start/);
      expect(executionOrder[1]).toMatch(/task\d-start/);
      expect(executionOrder[2]).toMatch(/task\d-start/);
      // Task2 should finish first (shortest delay)
      expect(executionOrder[3]).toBe('task2-end');
    });
  });

  describe('Error Handling and Retries', () => {
    it('should retry failed tasks', async () => {
      let attempts = 0;

      const workflow: WorkflowDefinition = builder
        .create('retry-test', 'Retry Test')
        .addTask(
          'retryTask',
          async (context: TaskContext) => {
            attempts++;
            if (attempts < 3) {
              throw new Error(`Attempt ${attempts} failed`);
            }
            return { success: true, attempts };
          },
          { retries: 3 },
        )
        .build();

      const result = await service.run(workflow);

      expect(result.status).toBe('completed');
      expect(attempts).toBe(3);
      expect(result.results.get('retryTask')?.attempts).toBe(3);
      expect(result.results.get('retryTask')?.status).toBe(
        TaskStatus.COMPLETED,
      );
    });

    it('should fail workflow when task exceeds retry limit', async () => {
      let attempts = 0;

      const workflow: WorkflowDefinition = builder
        .create('fail-test', 'Fail Test')
        .addTask(
          'failingTask',
          async () => {
            attempts++;
            throw new Error('Always fails');
          },
          { retries: 2 },
        )
        .build();

      // The workflow should fail and throw an error
      await expect(service.run(workflow)).rejects.toThrow('Always fails');
      expect(attempts).toBe(2); // 2 attempts (retries: 2 means maxRetries = 2)
    });

    it('should continue on error when configured', async () => {
      const workflow: WorkflowDefinition = builder
        .create('continue-on-error', 'Continue on Error')
        .addTask(
          'task1',
          async () => {
            throw new Error('Task 1 fails');
          },
          { retries: 1 },
        )
        .addTask('task2', async () => {
          return { success: true };
        })
        .addTask(
          'task3',
          async () => {
            return { success: true };
          },
          { dependencies: ['task2'] },
        )
        .build();

      const result = await service.run(workflow, { continueOnError: true });

      expect(result.status).toBe('failed');
      expect(result.results.get('task1')?.status).toBe(TaskStatus.FAILED);
      expect(result.results.get('task2')?.status).toBe(TaskStatus.COMPLETED);
      expect(result.results.get('task3')?.status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('Timeout Handling', () => {
    it('should timeout long-running tasks', async () => {
      const workflow: WorkflowDefinition = builder
        .create('timeout-test', 'Timeout Test')
        .addTask(
          'slowTask',
          async () => {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            return { result: 'should not reach here' };
          },
          { timeoutMs: 500, retries: 1 },
        ) // 1 retry to ensure it fails after timeout
        .build();

      // The workflow should fail with a timeout error
      await expect(service.run(workflow)).rejects.toThrow(
        'Task execution timeout after 500ms',
      );
    });

    it('should succeed on retry after timeout', async () => {
      let attempt = 0;

      const workflow: WorkflowDefinition = builder
        .create('timeout-retry', 'Timeout Retry')
        .addTask(
          'adaptiveTask',
          async (context: TaskContext) => {
            attempt++;
            const delay = attempt === 1 ? 1000 : 100;
            await new Promise((resolve) => setTimeout(resolve, delay));
            return { success: true, attempt };
          },
          { timeoutMs: 500, retries: 2 },
        )
        .build();

      const result = await service.run(workflow);

      expect(result.status).toBe('completed');
      expect(attempt).toBe(2);
      expect(result.results.get('adaptiveTask')?.status).toBe(
        TaskStatus.COMPLETED,
      );
    });
  });

  describe('Dependency Resolution', () => {
    it('should validate missing dependencies', async () => {
      const workflow: WorkflowDefinition = {
        id: 'invalid-deps',
        name: 'Invalid Dependencies',
        tasks: [
          {
            id: 'task1',
            handler: async () => 'result',
            dependencies: ['nonexistent'],
          },
        ],
      };

      await expect(service.run(workflow)).rejects.toThrow('invalid dependency');
    });

    it('should detect circular dependencies', async () => {
      const workflow: WorkflowDefinition = {
        id: 'circular-deps',
        name: 'Circular Dependencies',
        tasks: [
          {
            id: 'task1',
            handler: async () => 'result1',
            dependencies: ['task2'],
          },
          {
            id: 'task2',
            handler: async () => 'result2',
            dependencies: ['task3'],
          },
          {
            id: 'task3',
            handler: async () => 'result3',
            dependencies: ['task1'],
          },
        ],
      };

      await expect(service.run(workflow)).rejects.toThrow(
        'Circular dependency',
      );
    });

    it('should handle complex dependency chains', async () => {
      const executionOrder: string[] = [];

      const workflow: WorkflowDefinition = builder
        .create('complex-deps', 'Complex Dependencies')
        .addTask('a', async () => {
          executionOrder.push('a');
          return 'a';
        })
        .addTask(
          'b',
          async () => {
            executionOrder.push('b');
            return 'b';
          },
          { dependencies: ['a'] },
        )
        .addTask(
          'c',
          async () => {
            executionOrder.push('c');
            return 'c';
          },
          { dependencies: ['a'] },
        )
        .addTask(
          'd',
          async () => {
            executionOrder.push('d');
            return 'd';
          },
          { dependencies: ['b', 'c'] },
        )
        .addTask(
          'e',
          async () => {
            executionOrder.push('e');
            return 'e';
          },
          { dependencies: ['d'] },
        )
        .build();

      const result = await service.run(workflow);

      expect(result.status).toBe('completed');
      expect(executionOrder[0]).toBe('a');
      expect(executionOrder.slice(1, 3).sort()).toEqual(['b', 'c']);
      expect(executionOrder[3]).toBe('d');
      expect(executionOrder[4]).toBe('e');
    });
  });

  describe('Event Emission', () => {
    it('should emit lifecycle events', async () => {
      const events: Array<{ type: string; payload: any }> = [];

      // Subscribe to all workflow events
      Object.values(WorkflowEvent).forEach((eventType) => {
        eventEmitter.on(eventType, (payload) => {
          events.push({ type: eventType, payload });
        });
      });

      const workflow: WorkflowDefinition = builder
        .create('event-test', 'Event Test')
        .addTask('task1', async () => 'result')
        .build();

      await service.run(workflow);

      // Check that expected events were emitted
      const eventTypes = events.map((e) => e.type);
      expect(eventTypes).toContain(WorkflowEvent.WORKFLOW_STARTED);
      expect(eventTypes).toContain(WorkflowEvent.TASK_STARTED);
      expect(eventTypes).toContain(WorkflowEvent.TASK_COMPLETED);
      expect(eventTypes).toContain(WorkflowEvent.WORKFLOW_COMPLETED);

      // Verify event payloads
      const workflowStarted = events.find(
        (e) => e.type === WorkflowEvent.WORKFLOW_STARTED,
      );
      expect(workflowStarted?.payload.workflowId).toBe('event-test');
      expect(workflowStarted?.payload.name).toBe('Event Test');
    });

    it('should emit retry events', async () => {
      const retryEvents: any[] = [];

      eventEmitter.on(WorkflowEvent.TASK_RETRY, (payload) => {
        retryEvents.push(payload);
      });

      let attempts = 0;
      const workflow: WorkflowDefinition = builder
        .create('retry-event-test', 'Retry Event Test')
        .addTask(
          'retryTask',
          async () => {
            attempts++;
            if (attempts < 3) {
              throw new Error('Retry needed');
            }
            return 'success';
          },
          { retries: 3 },
        )
        .build();

      await service.run(workflow);

      expect(retryEvents.length).toBe(2); // 2 retries before success
      expect(retryEvents[0].attempt).toBe(1);
      expect(retryEvents[1].attempt).toBe(2);
    });
  });

  describe('Progress Callback', () => {
    it('should call progress callback on task state changes', async () => {
      const progressUpdates: Array<{ taskId: string; status: TaskStatus }> = [];

      const workflow: WorkflowDefinition = builder
        .create('progress-test', 'Progress Test')
        .addTask('task1', async () => 'result1')
        .addTask('task2', async () => 'result2', { dependencies: ['task1'] })
        .build();

      await service.run(workflow, {
        onProgress: (taskId, status) => {
          progressUpdates.push({ taskId, status });
        },
      });

      expect(progressUpdates).toContainEqual({
        taskId: 'task1',
        status: TaskStatus.COMPLETED,
      });
      expect(progressUpdates).toContainEqual({
        taskId: 'task2',
        status: TaskStatus.COMPLETED,
      });
    });
  });
});
