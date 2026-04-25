import { Controller, Get, Post } from '@nestjs/common';
import { SyncService } from './sync.service';

@Controller('sync')
export class SyncController {
  constructor(private readonly service: SyncService) {}

  @Post('batch')
  async batch() {
    return this.service.runBatch('manual');
  }

  @Get('runs')
  async runs() {
    return this.service.lastRuns(20);
  }
}
