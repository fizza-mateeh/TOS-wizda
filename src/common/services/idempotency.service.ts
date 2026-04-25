import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdempotencyKey } from '../entities/idempotency-key.entity';

export interface CachedResponse {
  statusCode: number;
  body: unknown;
}

@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(
    @InjectRepository(IdempotencyKey)
    private readonly repo: Repository<IdempotencyKey>,
  ) {}

  async find(key: string, scope: string): Promise<CachedResponse | null> {
    const found = await this.repo.findOne({ where: { key, scope } });
    if (!found) return null;
    try {
      return { statusCode: found.statusCode, body: JSON.parse(found.responseBody) };
    } catch {
      return null;
    }
  }

  async store(
    key: string,
    scope: string,
    statusCode: number,
    body: unknown,
  ): Promise<void> {
    try {
      await this.repo.insert({
        key,
        scope,
        statusCode,
        responseBody: JSON.stringify(body),
      });
    } catch (err) {
      // unique violation = already stored; safe to ignore
      this.logger.debug(`Idempotency key ${key} already exists`);
    }
  }
}
