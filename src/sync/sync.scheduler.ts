import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SyncService } from './sync.service';

@Injectable()
export class SyncScheduler {
  private readonly logger = new Logger(SyncScheduler.name);

  constructor(private readonly sync: SyncService) {}

  /**
   * Default: every 15 minutes. Override the cron via env in production.
   * Disabled when DISABLE_SYNC_CRON is set (used by tests).
   */
  @Cron(CronExpression.EVERY_30_MINUTES, { name: 'hcm-batch-sync' })
  async handleCron(): Promise<void> {
    if (process.env.DISABLE_SYNC_CRON === '1') return;
    this.logger.log('Cron-triggered HCM batch sync starting');
    const result = await this.sync.runBatch('cron');
    this.logger.log(
      `Cron sync finished: ${result.status} ` +
        `(${result.successCount}/${result.totalRecords})`,
    );
  }
}
