import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from, of, switchMap } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { IdempotencyService } from '../services/idempotency.service';

export const IDEMPOTENCY_HEADER = 'idempotency-key';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly idem: IdempotencyService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const key = req.header(IDEMPOTENCY_HEADER);
    if (!key) return next.handle();

    const scope = `${req.method}:${req.route?.path || req.url}`;
    return from(this.idem.find(key, scope)).pipe(
      switchMap((cached) => {
        if (cached) {
          res.status(cached.statusCode);
          res.setHeader('x-idempotent-replay', 'true');
          return of(cached.body);
        }
        return next.handle().pipe(
          tap(async (body) => {
            await this.idem.store(key, scope, res.statusCode || 200, body);
          }),
        );
      }),
    );
  }
}
