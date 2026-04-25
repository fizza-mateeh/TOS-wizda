import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { MockHcmServer } from '../mock-hcm/mock-hcm-server';
import * as path from 'path';
import * as fs from 'fs';

export interface TestEnv {
  app: INestApplication;
  hcm: MockHcmServer;
  dbPath: string;
}

export async function createTestEnv(opts: {
  initialBalances?: { employeeId: string; available: number; used: number; asOf: string }[];
  hcmTimeoutMs?: number;
} = {}): Promise<TestEnv> {
  const hcm = new MockHcmServer({ initialBalances: opts.initialBalances ?? [] });
  const hcmUrl = await hcm.start();

  const dbPath = path.join(
    __dirname,
    `../../.test-db-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`,
  );

  process.env.DB_PATH = dbPath;
  process.env.HCM_BASE_URL = hcmUrl;
  process.env.HCM_TIMEOUT_MS = String(opts.hcmTimeoutMs ?? 1000);
  process.env.HCM_MAX_RETRIES = '1';
  process.env.HCM_CACHE_TTL_MS = '60000';
  process.env.DISABLE_SYNC_CRON = '1';

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();

  return { app, hcm, dbPath };
}

export async function destroyTestEnv(env: TestEnv): Promise<void> {
  await env.app.close();
  await env.hcm.stop();
  try {
    fs.unlinkSync(env.dbPath);
  } catch {
    // ignore
  }
}
