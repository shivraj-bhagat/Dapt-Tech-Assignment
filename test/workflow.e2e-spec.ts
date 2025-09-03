import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

describe('WorkflowController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('/workflow/simple (POST)', () => {
    it('should execute simple sequential workflow', () => {
      return request(app.getHttpServer())
        .post('/workflow/simple')
        .expect(201)
        .expect((res) => {
          expect(res.body).toHaveProperty('workflowId');
          expect(res.body).toHaveProperty('status');
          expect(res.body).toHaveProperty('results');
          expect(res.body.status).toBe('completed');
          expect(res.body.workflowId).toBe('simple-workflow');

          // Check that all tasks completed
          const results = res.body.results;
          expect(Object.keys(results)).toContain('initialize');
          expect(Object.keys(results)).toContain('process');
          expect(Object.keys(results)).toContain('finalize');
        });
    });
  });

  describe('/workflow/parallel (POST)', () => {
    it('should execute parallel workflow', () => {
      return request(app.getHttpServer())
        .post('/workflow/parallel')
        .expect(201)
        .expect((res) => {
          expect(res.body.status).toBe('completed');
          expect(res.body.workflowId).toBe('parallel-workflow');

          const results = res.body.results;
          expect(Object.keys(results).length).toBe(3);
          expect(results.task1.status).toBe('COMPLETED');
          expect(results.task2.status).toBe('COMPLETED');
          expect(results.task3.status).toBe('COMPLETED');
        });
    });
  });

  describe('/workflow/error-handling (POST)', () => {
    it('should handle errors with retries', () => {
      return request(app.getHttpServer())
        .post('/workflow/error-handling')
        .expect(201)
        .expect((res) => {
          // The workflow should complete even with errors when continueOnError is true
          expect(res.body).toHaveProperty('workflowId');
          expect(res.body.workflowId).toBe('error-handling-workflow');

          const results = res.body.results;
          // The unreliableTask should succeed after retries
          expect(results.unreliableTask.status).toBe('COMPLETED');
          expect(results.unreliableTask.attempts).toBe(3);
        });
    }, 10000); // Increase timeout to 10 seconds
  });

  describe('/workflow/data-processing (POST)', () => {
    it('should execute data processing workflow with decorators', () => {
      return request(app.getHttpServer())
        .post('/workflow/data-processing')
        .expect(201)
        .expect((res) => {
          expect(res.body.status).toBe('completed');
          expect(res.body.workflowId).toBe('data-processing');

          const results: Record<string, any> = res.body.results;
          // Check all ETL steps completed
          expect(Object.keys(results)).toContain('fetchData');
          expect(Object.keys(results)).toContain('validateData');
          expect(Object.keys(results)).toContain('transformData');
          expect(Object.keys(results)).toContain('enrichData');
          expect(Object.keys(results)).toContain('mergeData');
          expect(Object.keys(results)).toContain('saveData');
          expect(Object.keys(results)).toContain('sendNotifications');

          // Verify final notification was sent
          expect(results.sendNotifications.result.notificationsSent).toBe(true);
        });
    }, 10000); // Increase timeout for this test as it has many steps
  });
});
