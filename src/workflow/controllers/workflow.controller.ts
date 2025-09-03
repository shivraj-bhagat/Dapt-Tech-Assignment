import {
  Controller,
  Post,
  Get,
  UseInterceptors,
  InternalServerErrorException,
} from '@nestjs/common';
import { WorkflowEngineService } from '../workflow-engine.service';
import { WorkflowError } from '../errors';
import { WorkflowBuilder } from '../workflow.builder';
import { DataProcessingWorkflow } from '../examples/data-processing.workflow';
import { SimpleWorkflowExample } from '../examples/simple.workflow';
import { WorkflowResult } from '../interfaces';
import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { WorkflowResultInterceptor } from '../interceptors/workflow-result.interceptor';
import { WorkflowCleanupService } from '../workflow-cleanup.service';

// Controller for demonstrating workflow engine capabilities
@ApiTags('Workflow')
@Controller('workflow')
@UseInterceptors(WorkflowResultInterceptor)
export class WorkflowController {
  constructor(
    private readonly workflowEngine: WorkflowEngineService,
    private readonly workflowBuilder: WorkflowBuilder,
    private readonly cleanupService: WorkflowCleanupService,
  ) {}

  @Post('cleanup/emergency')
  @ApiOperation({ summary: 'Trigger emergency cleanup of all workflows' })
  async triggerEmergencyCleanup(): Promise<{
    message: string;
    cleanedWorkflows: number;
  }> {
    try {
      const runningWorkflows = this.workflowEngine.getRunningWorkflows();
      const workflowCount = runningWorkflows.length;

      if (workflowCount === 0) {
        return {
          message: 'No running workflows to clean up',
          cleanedWorkflows: 0,
        };
      }

      await this.cleanupService.emergencyCleanup();

      return {
        message: 'Emergency cleanup completed successfully',
        cleanedWorkflows: workflowCount,
      };
    } catch (error) {
      throw new InternalServerErrorException({
        message: 'Emergency cleanup failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  @Post('cleanup/manual')
  @ApiOperation({ summary: 'Trigger manual cleanup of expired workflows' })
  async triggerManualCleanup(): Promise<{
    message: string;
    expiredWorkflows: number;
  }> {
    try {
      const runningWorkflows = this.workflowEngine.getRunningWorkflows();
      const maxWorkflowAge = 24 * 60 * 60 * 1000; // 24 hours
      const now = new Date();
      let expiredCount = 0;

      for (const workflow of runningWorkflows) {
        const workflowAge = now.getTime() - workflow.startTime.getTime();

        if (workflowAge > maxWorkflowAge) {
          await this.workflowEngine.abortWorkflow(
            workflow.id,
            'Manual cleanup triggered',
          );
          expiredCount++;
        }
      }

      return {
        message: `Manual cleanup completed. ${expiredCount} expired workflows were cleaned up.`,
        expiredWorkflows: expiredCount,
      };
    } catch (error) {
      throw new InternalServerErrorException({
        message: 'Manual cleanup failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  @Post('data-processing')
  @ApiOperation({ summary: 'Run the data processing workflow with decorators' })
  async runDataProcessingWorkflow(): Promise<WorkflowResult> {
    try {
      console.log(
        '\n🚀 Starting Data Processing Workflow (with @TaskStep decorators)...\n',
      );

      // Create workflow instance
      const dataProcessor = new DataProcessingWorkflow();

      // Build workflow from decorated class
      const workflow = this.workflowBuilder
        .create('data-processing', 'Data Processing ETL Workflow')
        .withDescription(
          'Extract, Transform, and Load data with parallel processing',
        )
        .withMaxConcurrency(3)
        .addTasksFromClass(dataProcessor)
        .build();

      // Execute workflow with timeout
      const result = await this.workflowEngine.run(workflow, {
        continueOnError: false,
        timeoutMs: 60000, // 1 minute timeout
        onProgress: (taskId, status) => {
          console.log(`📊 Progress Update: Task ${taskId} is now ${status}`);
        },
      });

      console.log('\n✅ Data Processing Workflow completed!\n');
      return result;
    } catch (error) {
      console.error('\n❌ Data Processing Workflow failed:', error);

      if (error instanceof WorkflowError) {
        throw new InternalServerErrorException({
          message: 'Workflow execution failed',
          error: {
            code: error.code,
            message: error.message,
            context: error.context,
          },
        });
      }

      throw new InternalServerErrorException({
        message: 'Workflow execution failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  @Post('simple')
  @ApiOperation({ summary: 'Run the simple sequential workflow' })
  async runSimpleWorkflow(): Promise<WorkflowResult> {
    try {
      console.log('\n🚀 Starting Simple Sequential Workflow...\n');

      const workflow = SimpleWorkflowExample.createSimpleWorkflow();
      const result = await this.workflowEngine.run(workflow, {
        timeoutMs: 30000, // 30 second timeout
      });

      console.log('\n✅ Simple Workflow completed!\n');
      return result;
    } catch (error) {
      console.error('\n❌ Simple Workflow failed:', error);

      if (error instanceof WorkflowError) {
        throw new InternalServerErrorException({
          message: 'Workflow execution failed',
          error: {
            code: error.code,
            message: error.message,
            context: error.context,
          },
        });
      }

      throw new InternalServerErrorException({
        message: 'Workflow execution failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  @Post('parallel')
  @ApiOperation({ summary: 'Run the parallel workflow' })
  async runParallelWorkflow(): Promise<WorkflowResult> {
    try {
      console.log('\n🚀 Starting Parallel Workflow...\n');

      const workflow = SimpleWorkflowExample.createParallelWorkflow();
      const result = await this.workflowEngine.run(workflow, {
        timeoutMs: 30000, // 30 second timeout
      });

      console.log('\n✅ Parallel Workflow completed!\n');
      return result;
    } catch (error) {
      console.error('\n❌ Parallel Workflow failed:', error);

      if (error instanceof WorkflowError) {
        throw new InternalServerErrorException({
          message: 'Workflow execution failed',
          error: {
            code: error.code,
            message: error.message,
            context: error.context,
          },
        });
      }

      throw new InternalServerErrorException({
        message: 'Workflow execution failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  @Post('error-handling')
  @ApiOperation({
    summary: 'Run the workflow with error handling demonstration',
  })
  async runErrorHandlingWorkflow(): Promise<WorkflowResult> {
    try {
      console.log('\n🚀 Starting Error Handling Workflow...\n');

      const workflow = SimpleWorkflowExample.createErrorHandlingWorkflow();
      const result = await this.workflowEngine.run(workflow, {
        continueOnError: true, // Continue even if some tasks fail
        timeoutMs: 30000, // 30 second timeout
      });

      console.log('\n✅ Error Handling Workflow completed!\n');
      return result;
    } catch (error) {
      console.error('\n❌ Error Handling Workflow failed:', error);

      if (error instanceof WorkflowError) {
        throw new InternalServerErrorException({
          message: 'Workflow execution failed',
          error: {
            code: error.code,
            message: error.message,
            context: error.context,
          },
        });
      }

      throw new InternalServerErrorException({
        message: 'Workflow execution failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  @Get('status')
  @ApiOperation({ summary: 'Get status of all running workflows' })
  async getWorkflowStatus(): Promise<{
    runningWorkflows: number;
    workflows: any[];
    health: any;
  }> {
    try {
      const runningWorkflows = this.workflowEngine.getRunningWorkflows();
      const healthStatus = this.workflowEngine.getHealthStatus();

      return {
        runningWorkflows: runningWorkflows.length,
        workflows: runningWorkflows,
        health: healthStatus,
      };
    } catch (error) {
      throw new InternalServerErrorException({
        message: 'Failed to get workflow status',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
