import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';

import { TimeOffRequest } from './time-off/entities/time-off-request.entity';
import { BalanceCache } from './balances/entities/balance-cache.entity';
import { SyncLog } from './sync/entities/sync-log.entity';
import { IdempotencyKey } from './common/entities/idempotency-key.entity';

import { TimeOffModule } from './time-off/time-off.module';
import { BalancesModule } from './balances/balances.module';
import { HcmModule } from './hcm/hcm.module';
import { SyncModule } from './sync/sync.module';
import { CommonModule } from './common/common.module';
import configuration from './config/configuration';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        type: 'better-sqlite3' as const,
        database: process.env.DB_PATH || 'time-off.sqlite',
        entities: [TimeOffRequest, BalanceCache, SyncLog, IdempotencyKey],
        synchronize: true,
        logging: false,
      }),
    }),
    CommonModule,
    HcmModule,
    BalancesModule,
    TimeOffModule,
    SyncModule,
  ],
})
export class AppModule {}
