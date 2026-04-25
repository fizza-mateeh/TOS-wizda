import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { SyncLog } from './entities/sync-log.entity';
import { HcmService } from '../hcm/hcm.service';
import { BalancesService } from '../balances/balances.service';
import { HcmUnavailableException } from '../hcm/exceptions/hcm.exception';

export interface SyncResult {
  status: 'success' | 'partial' | 'failed';
  totalRecords: number;
  successCount: number;
  failureCount: number;
  durationMs: number;
  error?: string;
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private inFlight: Promise<SyncResult> | null = null;
  private readonly batchSize: number;

  constructor(
    @InjectRepository(SyncLog)
    private readonly repo: Repository<SyncLog>,
    private readonly hcm: HcmService,
    private readonly balances: BalancesService,
    private readonly config: ConfigService,
  ) {
    this.batchSize = this.config.get<number>('sync.batchSize') ?? 100;
  }

  /** Single-flight: concurrent sync requests share the same in-flight run. */
  async runBatch(trigger: 'cron' | 'manual' = 'manual'): Promise<SyncResult> {
    if (this.inFlight) {
      this.logger.log('Sync already in progress; returning in-flight result');
      return this.inFlight;
    }
    this.inFlight = this.execute(trigger).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async execute(trigger: 'cron' | 'manual'): Promise<SyncResult> {
    const start = Date.now();
    let total = 0;
    let success = 0;
    let failure = 0;
    let cursor: string | null = null;
    let lastError: string | undefined;

    try {
      do {
        const page = await this.hcm.getBatch(cursor, this.batchSize);
        for (const balance of page.balances) {
          total += 1;
          try {
            await this.balances.upsert(balance);
            success += 1;
          } catch (err) {
            failure += 1;
            lastError = (err as Error).message;
            this.logger.warn(
              `Failed to upsert balance for ${balance.employeeId}: ${lastError}`,
            );
          }
        }
        cursor = page.cursor;
      } while (cursor);
    } catch (err) {
      lastError = (err as Error).message;
      const status: SyncResult['status'] =
        err instanceof HcmUnavailableException || total === 0 ? 'failed' : 'partial';
      const result: SyncResult = {
        status,
        totalRecords: total,
        successCount: success,
        failureCount: failure,
        durationMs: Date.now() - start,
        error: lastError,
      };
      await this.persist(trigger, result);
      return result;
    }

    const status: SyncResult['status'] =
      failure === 0 ? 'success' : success === 0 ? 'failed' : 'partial';
    const result: SyncResult = {
      status,
      totalRecords: total,
      successCount: success,
      failureCount: failure,
      durationMs: Date.now() - start,
      error: lastError,
    };
    await this.persist(trigger, result);
    return result;
  }

  private async persist(
    trigger: 'cron' | 'manual',
    result: SyncResult,
  ): Promise<void> {
    await this.repo.insert({
      trigger,
      status: result.status,
      totalRecords: result.totalRecords,
      successCount: result.successCount,
      failureCount: result.failureCount,
      durationMs: result.durationMs,
      error: result.error ?? null,
    });
  }

  async lastRuns(limit = 10): Promise<SyncLog[]> {
    return this.repo.find({ order: { createdAt: 'DESC' }, take: limit });
  }
}
