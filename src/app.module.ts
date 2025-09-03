import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { WorkflowModule } from './workflow/workflow.module';
import appConfig from './config/app.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
    }),
    WorkflowModule,
  ],
  providers: [],
  controllers: [AppController],
})
export class AppModule {}
