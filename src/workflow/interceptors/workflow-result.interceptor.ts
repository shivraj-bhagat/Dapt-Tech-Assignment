import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { WorkflowResult } from '../interfaces';

/**
 * Interceptor for transforming workflow results to a more readable format
 */
@Injectable()
export class WorkflowResultInterceptor implements NestInterceptor {
  /**
   * Intercept the workflow result and transform it to a more readable format
   * @param context - The execution context
   * @param next - The next handler
   * @returns An observable of the transformed result
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((data: WorkflowResult) => {
        if (!data || !data.results) {
          return data;
        }

        // Convert Map to plain object for JSON serialization
        const resultsObject: Record<string, any> = {};
        if (data.results instanceof Map) {
          data.results.forEach((value, key) => {
            resultsObject[key] = value;
          });
        }

        return {
          ...data,
          results: resultsObject,
        };
      }),
    );
  }
}
