import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdempotencyKey } from './entities/idempotency-key.entity';
import { IdempotencyService } from './services/idempotency.service';
import { LockService } from './locks/lock.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([IdempotencyKey])],
  providers: [IdempotencyService, LockService],
  exports: [IdempotencyService, LockService, TypeOrmModule],
})
export class CommonModule {}
