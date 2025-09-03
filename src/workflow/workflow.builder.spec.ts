import { Test, TestingModule } from '@nestjs/testing';
import { WorkflowBuilder } from './workflow.builder';
import { TaskStep, clearTaskRegistry } from './decorators/task-step.decorator';
import { TaskContext } from './interfaces';

describe('WorkflowBuilder', () => {
  let builder: WorkflowBuilder;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [WorkflowBuilder],
    }).compile();

    builder = module.get<WorkflowBuilder>(WorkflowBuilder);
    clearTaskRegistry(); // Clear global registry before each test
  });

  it('should be defined', () => {
    expect(builder).toBeDefined();
  });

  describe('Basic Workflow Building', () => {
    it('should create a simple workflow', () => {
      const workflow = builder
        .create('test-id', 'Test Workflow')
        .withDescription('A test workflow')
        .addTask('task1', async () => 'result')
        .build();

      expect(workflow.id).toBe('test-id');
      expect(workflow.name).toBe('Test Workflow');
      expect(workflow.description).toBe('A test workflow');
      expect(workflow.tasks.length).toBe(1);
      expect(workflow.tasks[0].id).toBe('task1');
    });

    it('should set initial input and max concurrency', () => {
      const initialInput = { data: 'test' };

      const workflow = builder
        .create('test', 'Test')
        .withInitialInput(initialInput)
        .withMaxConcurrency(5)
        .addTask('dummy', async () => 'result') // Add a task to satisfy validation
        .build();

      expect(workflow.initialInput).toEqual(initialInput);
      expect(workflow.maxConcurrency).toBe(5);
    });

    it('should add multiple tasks with dependencies', () => {
      const workflow = builder
        .create('multi-task', 'Multi Task')
        .addTask('task1', async () => 'result1')
        .addTask('task2', async () => 'result2', {
          dependencies: ['task1'],
          retries: 3,
          timeoutMs: 5000,
        })
        .build();

      expect(workflow.tasks.length).toBe(2);
      expect(workflow.tasks[1].dependencies).toEqual(['task1']);
      expect(workflow.tasks[1].retries).toBe(3);
      expect(workflow.tasks[1].timeoutMs).toBe(5000);
    });

    it('should throw error when building without ID or name', () => {
      expect(() => {
        new WorkflowBuilder().build();
      }).toThrow('Workflow ID and name are required');
    });

    it('should throw error when building without tasks', () => {
      expect(() => {
        builder.create('test', 'Test').build();
      }).toThrow('Workflow must have at least one task');
    });
  });

  describe('Decorator-based Task Addition', () => {
    class TestWorkflow {
      @TaskStep({
        id: 'decoratedTask1',
        description: 'First decorated task',
        retries: 2,
        timeoutMs: 3000,
      })
      async task1(context: TaskContext): Promise<string> {
        return 'task1-result';
      }

      @TaskStep({
        id: 'decoratedTask2',
        description: 'Second decorated task',
        dependencies: ['decoratedTask1'],
      })
      async task2(context: TaskContext): Promise<string> {
        const result1 = context.previousResults.get('decoratedTask1');
        return `task2-${result1}`;
      }

      // Non-decorated method
      async helperMethod(): Promise<void> {
        // This should not be added as a task
      }
    }

    it('should add tasks from decorated class methods', () => {
      const instance = new TestWorkflow();

      const workflow = builder
        .create('decorated', 'Decorated Workflow')
        .addTasksFromClass(instance)
        .build();

      expect(workflow.tasks.length).toBe(2);

      const task1 = workflow.tasks.find((t) => t.id === 'decoratedTask1');
      expect(task1).toBeDefined();
      expect(task1?.retries).toBe(2);
      expect(task1?.timeoutMs).toBe(3000);
      expect(task1?.metadata?.description).toBe('First decorated task');

      const task2 = workflow.tasks.find((t) => t.id === 'decoratedTask2');
      expect(task2).toBeDefined();
      expect(task2?.dependencies).toEqual(['decoratedTask1']);
    });

    it('should bind methods correctly when adding from class', async () => {
      class StatefulWorkflow {
        private counter = 0;

        @TaskStep({ id: 'incrementTask' })
        async increment(): Promise<number> {
          this.counter++;
          return this.counter;
        }
      }

      const instance = new StatefulWorkflow();

      const workflow = builder
        .create('stateful', 'Stateful')
        .addTasksFromClass(instance)
        .build();

      // Execute the task handler
      const task = workflow.tasks[0];
      const result = await task.handler({
        input: {},
        previousResults: new Map(),
        metadata: {},
        attempt: 1,
      });

      expect(result).toBe(1);
    });
  });

  describe('Static Factory Methods', () => {
    it('should create sequential workflow', () => {
      const workflow = WorkflowBuilder.createSequential(
        'seq-id',
        'Sequential Workflow',
        [
          { id: 'task1', handler: async () => 'result1' },
          { id: 'task2', handler: async () => 'result2', retries: 2 },
          { id: 'task3', handler: async () => 'result3' },
        ],
      );

      expect(workflow.tasks.length).toBe(3);
      expect(workflow.tasks[0].dependencies).toBeUndefined();
      expect(workflow.tasks[1].dependencies).toEqual(['task1']);
      expect(workflow.tasks[2].dependencies).toEqual(['task2']);
      expect(workflow.tasks[1].retries).toBe(2);
    });

    it('should create parallel workflow', () => {
      const workflow = WorkflowBuilder.createParallel(
        'parallel-id',
        'Parallel Workflow',
        [
          { id: 'task1', handler: async () => 'result1' },
          { id: 'task2', handler: async () => 'result2' },
          { id: 'task3', handler: async () => 'result3' },
        ],
        5,
      );

      expect(workflow.tasks.length).toBe(3);
      expect(workflow.maxConcurrency).toBe(5);
      // No task should have dependencies
      workflow.tasks.forEach((task) => {
        expect(task.dependencies).toBeUndefined();
      });
    });

    it('should create fan-out/fan-in workflow', () => {
      const workflow = WorkflowBuilder.createFanOutFanIn(
        'fanout-id',
        'Fan-Out/Fan-In',
        { id: 'initial', handler: async () => 'initial' },
        [
          { id: 'parallel1', handler: async () => 'p1' },
          { id: 'parallel2', handler: async () => 'p2' },
          { id: 'parallel3', handler: async () => 'p3' },
        ],
        { id: 'final', handler: async () => 'final' },
      );

      expect(workflow.tasks.length).toBe(5);

      // Initial task has no dependencies
      const initial = workflow.tasks.find((t) => t.id === 'initial');
      expect(initial?.dependencies).toBeUndefined();

      // Parallel tasks depend on initial
      const parallel1 = workflow.tasks.find((t) => t.id === 'parallel1');
      expect(parallel1?.dependencies).toEqual(['initial']);

      // Final task depends on all parallel tasks
      const final = workflow.tasks.find((t) => t.id === 'final');
      expect(final?.dependencies).toEqual([
        'parallel1',
        'parallel2',
        'parallel3',
      ]);
    });
  });

  describe('Global Registry Integration', () => {
    it('should add tasks from global registry', () => {
      // Register some tasks globally
      class GlobalWorkflow {
        @TaskStep({ id: 'globalTask1', retries: 3 })
        async task1(): Promise<string> {
          return 'global1';
        }

        @TaskStep({ id: 'globalTask2', dependencies: ['globalTask1'] })
        async task2(): Promise<string> {
          return 'global2';
        }
      }

      // Create instance to trigger decorator registration
      new GlobalWorkflow();

      const workflow = builder
        .create('registry', 'Registry Workflow')
        .addTasksFromRegistry(['globalTask1', 'globalTask2'])
        .build();

      expect(workflow.tasks.length).toBe(2);
      expect(workflow.tasks[0].id).toBe('globalTask1');
      expect(workflow.tasks[0].retries).toBe(3);
      expect(workflow.tasks[1].dependencies).toEqual(['globalTask1']);
    });

    it('should add all tasks from registry when no IDs specified', () => {
      clearTaskRegistry(); // Clear any previous registrations

      class AllTasksWorkflow {
        @TaskStep({ id: 'allTask1' })
        async task1(): Promise<string> {
          return 'all1';
        }

        @TaskStep({ id: 'allTask2' })
        async task2(): Promise<string> {
          return 'all2';
        }
      }

      new AllTasksWorkflow();

      const workflow = builder
        .create('all', 'All Tasks')
        .addTasksFromRegistry()
        .build();

      expect(workflow.tasks.length).toBe(2);
      const taskIds = workflow.tasks.map((t) => t.id);
      expect(taskIds).toContain('allTask1');
      expect(taskIds).toContain('allTask2');
    });
  });

  describe('Method Chaining', () => {
    it('should support fluent API chaining', () => {
      const workflow = builder
        .create('chain', 'Chained Workflow')
        .withDescription('Testing method chaining')
        .withInitialInput({ test: true })
        .withMaxConcurrency(10)
        .addTask('t1', async () => 1)
        .addTask('t2', async () => 2, { dependencies: ['t1'] })
        .addTask('t3', async () => 3, { dependencies: ['t2'] })
        .build();

      expect(workflow.id).toBe('chain');
      expect(workflow.description).toBe('Testing method chaining');
      expect(workflow.initialInput).toEqual({ test: true });
      expect(workflow.maxConcurrency).toBe(10);
      expect(workflow.tasks.length).toBe(3);
    });
  });
});
