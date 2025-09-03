import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { WorkflowEngineService } from './workflow-engine.service';
import { WorkflowEventListener } from './workflow-event.listener';
import { WorkflowBuilder } from './workflow.builder';
import { WorkflowController } from './controllers';
import { WorkflowCleanupService } from './workflow-cleanup.service';

@Module({
  imports: [
    EventEmitterModule.forRoot({
      wildcard: false,
      delimiter: '.',
      newListener: false,
      removeListener: false,
      maxListeners: 10,
      verboseMemoryLeak: false,
      ignoreErrors: false,
    }),
    ScheduleModule.forRoot(),
  ],
  providers: [
    WorkflowEngineService,
    WorkflowEventListener,
    WorkflowBuilder,
    WorkflowCleanupService,
  ],
  controllers: [WorkflowController],
})
export class WorkflowModule {}
