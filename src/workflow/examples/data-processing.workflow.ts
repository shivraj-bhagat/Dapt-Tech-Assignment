import { Injectable } from '@nestjs/common';
import { TaskStep } from '../decorators';
import { TaskContext } from '../interfaces';

/**
 * Example data processing workflow using @TaskStep decorators
 * Demonstrates a typical ETL (Extract, Transform, Load) pattern
 */
@Injectable()
export class DataProcessingWorkflow {
  /**
   * Fetch data from a remote API
   */
  @TaskStep({
    id: 'fetchData',
    description: 'Fetch data from remote API',
    retries: 3,
    timeoutMs: 5000,
  })
  async fetchData(context: TaskContext): Promise<any> {
    console.log(`Fetching data... (Attempt ${context.attempt})`);

    // Simulate API call
    await this.delay(1000);

    // Randomly fail to demonstrate retry logic
    if (Math.random() < 0.3 && context.attempt === 1) {
      throw new Error('Network error: Failed to fetch data');
    }

    return {
      users: [
        { id: 1, name: 'John Doe', email: 'john@example.com' },
        { id: 2, name: 'Jane Smith', email: 'jane@example.com' },
        { id: 3, name: 'Bob Johnson', email: 'bob@example.com' },
      ],
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Validate the fetched data
   */
  @TaskStep({
    id: 'validateData',
    description: 'Validate data integrity',
    dependencies: ['fetchData'],
    retries: 1,
    timeoutMs: 2000,
  })
  async validateData(context: TaskContext): Promise<any> {
    console.log('Validating data...');

    const fetchedData = context.previousResults.get('fetchData');

    if (
      !fetchedData ||
      !fetchedData.users ||
      !Array.isArray(fetchedData.users)
    ) {
      throw new Error('Invalid data structure');
    }

    // Validate each user
    for (const user of fetchedData.users) {
      if (!user.id || !user.name || !user.email) {
        throw new Error(`Invalid user data: ${JSON.stringify(user)}`);
      }

      if (!this.isValidEmail(user.email)) {
        throw new Error(`Invalid email format: ${user.email}`);
      }
    }

    await this.delay(500);

    return {
      valid: true,
      recordCount: fetchedData.users.length,
      validatedAt: new Date().toISOString(),
    };
  }

  /**
   * Transform the data (parallel with enrichData)
   */
  @TaskStep({
    id: 'transformData',
    description: 'Transform data to target format',
    dependencies: ['validateData'],
    retries: 2,
    timeoutMs: 3000,
  })
  async transformData(context: TaskContext): Promise<any> {
    console.log('Transforming data...');

    const fetchedData = context.previousResults.get('fetchData');

    await this.delay(800);

    const transformed = fetchedData.users.map((user: any) => ({
      userId: user.id,
      fullName: user.name.toUpperCase(),
      emailAddress: user.email.toLowerCase(),
      processedAt: new Date().toISOString(),
      metadata: {
        source: 'API',
        version: '1.0',
      },
    }));

    return transformed;
  }

  /**
   * Enrich data with additional information (parallel with transformData)
   */
  @TaskStep({
    id: 'enrichData',
    description: 'Enrich data with additional metadata',
    dependencies: ['validateData'],
    retries: 2,
    timeoutMs: 3000,
  })
  async enrichData(context: TaskContext): Promise<any> {
    console.log('Enriching data...');

    const fetchedData = context.previousResults.get('fetchData');

    await this.delay(700);

    const enriched = fetchedData.users.map((user: any) => ({
      ...user,
      country: this.getRandomCountry(),
      accountType: this.getRandomAccountType(),
      riskScore: Math.floor(Math.random() * 100),
    }));

    return enriched;
  }

  /**
   * Merge transformed and enriched data
   */
  @TaskStep({
    id: 'mergeData',
    description: 'Merge transformed and enriched data',
    dependencies: ['transformData', 'enrichData'],
    retries: 1,
    timeoutMs: 2000,
  })
  async mergeData(context: TaskContext): Promise<any> {
    console.log('Merging data...');

    const transformed = context.previousResults.get('transformData');
    const enriched = context.previousResults.get('enrichData');

    await this.delay(500);

    const merged = transformed.map((item: any, index: number) => ({
      ...item,
      enrichment: {
        country: enriched[index].country,
        accountType: enriched[index].accountType,
        riskScore: enriched[index].riskScore,
      },
    }));

    return merged;
  }

  /**
   * Save the processed data
   */
  @TaskStep({
    id: 'saveData',
    description: 'Persist data to database',
    dependencies: ['mergeData'],
    retries: 3,
    timeoutMs: 5000,
  })
  async saveData(context: TaskContext): Promise<any> {
    console.log('Saving data...');

    const mergedData = context.previousResults.get('mergeData');

    // Simulate database save
    await this.delay(1200);

    // Randomly fail to demonstrate retry
    if (Math.random() < 0.2 && context.attempt === 1) {
      throw new Error('Database connection error');
    }

    return {
      saved: true,
      recordCount: mergedData.length,
      savedAt: new Date().toISOString(),
      location: 'database://processed_users',
    };
  }

  /**
   * Send notifications about the processing
   */
  @TaskStep({
    id: 'sendNotifications',
    description: 'Send completion notifications',
    dependencies: ['saveData'],
    retries: 2,
    timeoutMs: 3000,
  })
  async sendNotifications(context: TaskContext): Promise<any> {
    console.log('Sending notifications...');

    const saveResult = context.previousResults.get('saveData');

    await this.delay(600);

    return {
      notificationsSent: true,
      recipients: ['admin@example.com', 'team@example.com'],
      message: `Data processing completed. ${saveResult.recordCount} records processed.`,
      sentAt: new Date().toISOString(),
    };
  }

  // Helper methods
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private getRandomCountry(): string {
    const countries = ['USA', 'UK', 'Canada', 'Australia', 'Germany'];
    return countries[Math.floor(Math.random() * countries.length)];
  }

  private getRandomAccountType(): string {
    const types = ['Basic', 'Premium', 'Enterprise'];
    return types[Math.floor(Math.random() * types.length)];
  }
}
