import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WorkflowEngineService } from './workflow-engine.service';

// Configuration constants for workflow cleanup
const CLEANUP_CONFIG = {
  MAX_WORKFLOW_AGE_MS: 24 * 60 * 60 * 1000, // 24 hours
  STUCK_WORKFLOW_THRESHOLD_MS: 12 * 60 * 60 * 1000, // 12 hours
  MEMORY_CLEANUP_INTERVAL: '0 */6 * * *', // Every 6 hours
} as const;

// Service for cleaning up expired workflows and memory
@Injectable()
export class WorkflowCleanupService {
  private readonly logger = new Logger(WorkflowCleanupService.name);

  constructor(private readonly workflowEngine: WorkflowEngineService) {}

  // Run cleanup every hour to remove expired workflows
  @Cron(CronExpression.EVERY_HOUR)
  async cleanupExpiredWorkflows(): Promise<void> {
    try {
      this.logger.log('Starting scheduled cleanup of expired workflows...');

      const expiredCount = await this.cleanupWorkflowsByAge(
        CLEANUP_CONFIG.MAX_WORKFLOW_AGE_MS,
        'Workflow expired during scheduled cleanup',
      );

      if (expiredCount > 0) {
        this.logger.log(`Cleaned up ${expiredCount} expired workflows`);
      }

      // Log memory usage
      this.logMemoryUsage('Scheduled cleanup');

      this.logger.log('Scheduled cleanup completed');
    } catch (error) {
      this.logger.error('Error during scheduled cleanup:', error);
    }
  }

  //  Run memory cleanup every 6 hours
  @Cron(CLEANUP_CONFIG.MEMORY_CLEANUP_INTERVAL)
  async cleanupMemory(): Promise<void> {
    try {
      this.logger.log('Starting memory cleanup...');

      // Get memory status before cleanup
      const healthStatusBefore = this.workflowEngine.getHealthStatus();
      this.logger.log(
        `Memory before cleanup: ${JSON.stringify(healthStatusBefore.memoryUsage)}`,
      );

      // Force garbage collection if available
      this.triggerGarbageCollection('Memory cleanup');

      // Clean up stuck workflows
      const stuckCount = await this.cleanupWorkflowsByAge(
        CLEANUP_CONFIG.STUCK_WORKFLOW_THRESHOLD_MS,
        'Workflow stuck during memory cleanup',
      );

      if (stuckCount > 0) {
        this.logger.warn(
          `Found and cleaned up ${stuckCount} potentially stuck workflows`,
        );
      }

      // Log memory status after cleanup and calculate improvement
      this.logMemoryUsage('Memory cleanup', healthStatusBefore);

      this.logger.log('Memory cleanup completed');
    } catch (error) {
      this.logger.error('Error during memory cleanup:', error);
    }
  }

  /**
   * Emergency cleanup method that can be called manually
   */
  async emergencyCleanup(): Promise<void> {
    try {
      this.logger.warn('Starting emergency cleanup...');

      const runningWorkflows = this.workflowEngine.getRunningWorkflows();
      this.logger.warn(
        `Emergency cleanup: Found ${runningWorkflows.length} running workflows`,
      );

      // Abort all running workflows
      await this.abortAllWorkflows('Emergency cleanup triggered');

      // Force garbage collection
      this.triggerGarbageCollection('Emergency cleanup');

      this.logger.warn('Emergency cleanup completed');
    } catch (error) {
      this.logger.error('Error during emergency cleanup:', error);
      throw error;
    }
  }

  /**
   * Helper method to cleanup workflows by age
   * @param maxAgeMs - The maximum age of the workflows in milliseconds
   * @param reason - The reason for cleaning up the workflows
   * @returns The number of workflows cleaned up
   */
  private async cleanupWorkflowsByAge(
    maxAgeMs: number,
    reason: string,
  ): Promise<number> {
    const runningWorkflows = this.workflowEngine.getRunningWorkflows();
    this.logger.log(`Found ${runningWorkflows.length} running workflows`);

    let expiredCount = 0;
    const now = new Date();

    for (const workflow of runningWorkflows) {
      const workflowAge = now.getTime() - workflow.startTime.getTime();

      if (workflowAge > maxAgeMs) {
        this.logger.warn(
          `Aborting expired workflow: ${workflow.id} (age: ${workflowAge}ms)`,
        );
        await this.safeAbortWorkflow(workflow.id, reason);
        expiredCount++;
      }
    }

    return expiredCount;
  }

  /**
   * Helper method to abort all running workflows
   * @param reason - The reason for aborting the workflows
   * @returns void
   */
  private async abortAllWorkflows(reason: string): Promise<void> {
    const runningWorkflows = this.workflowEngine.getRunningWorkflows();

    for (const workflow of runningWorkflows) {
      await this.safeAbortWorkflow(workflow.id, reason);
    }
  }

  /**
   * Helper method to safely abort a workflow with error handling
   * @param workflowId - The ID of the workflow
   * @param reason - The reason for aborting the workflow
   * @returns void
   */
  private async safeAbortWorkflow(
    workflowId: string,
    reason: string,
  ): Promise<void> {
    try {
      await this.workflowEngine.abortWorkflow(workflowId, reason);
    } catch (error) {
      this.logger.error(`Failed to abort workflow ${workflowId}:`, error);
    }
  }

  /**
   * Helper method to trigger garbage collection
   * @param context - The context of the garbage collection
   * @returns void
   */
  private triggerGarbageCollection(context: string): void {
    if (global.gc) {
      global.gc();
      this.logger.log(`${context}: Garbage collection triggered`);
    }
  }

  /**
   * Helper method to log memory usage
   * @param context - The context of the memory usage
   * @param healthStatusBefore - The health status before the memory usage
   * @returns void
   */
  private logMemoryUsage(context: string, healthStatusBefore?: any): void {
    const healthStatus = this.workflowEngine.getHealthStatus();
    this.logger.log(
      `${context}: Memory usage: ${JSON.stringify(healthStatus.memoryUsage)}`,
    );

    // Calculate memory improvement if before status is provided
    if (healthStatusBefore) {
      const memoryReduction =
        healthStatusBefore.memoryUsage.heapUsed -
        healthStatus.memoryUsage.heapUsed;
      if (memoryReduction > 0) {
        this.logger.log(
          `Memory cleanup freed approximately ${Math.round(memoryReduction / 1024 / 1024)}MB`,
        );
      }
    }
  }
}
