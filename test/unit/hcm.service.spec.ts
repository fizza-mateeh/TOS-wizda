import { Test } from '@nestjs/testing';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { HcmService } from '../../src/hcm/hcm.service';
import {
  HcmInsufficientBalanceException,
  HcmUnavailableException,
} from '../../src/hcm/exceptions/hcm.exception';
import { MockHcmServer } from '../mock-hcm/mock-hcm-server';
import configuration from '../../src/config/configuration';

describe('HcmService (with mock HCM)', () => {
  let mock: MockHcmServer;
  let service: HcmService;

  beforeEach(async () => {
    mock = new MockHcmServer({
      initialBalances: [
        { employeeId: 'e1', available: 10, used: 0, asOf: '2026-01-01' },
        { employeeId: 'e2', available: 0, used: 5, asOf: '2026-01-01' },
      ],
    });
    const url = await mock.start();
    process.env.HCM_BASE_URL = url;
    process.env.HCM_TIMEOUT_MS = '1000';
    process.env.HCM_MAX_RETRIES = '1';
    process.env.HCM_FAIL_THRESHOLD = '3';
    process.env.HCM_COOLDOWN_MS = '500';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
        HttpModule.register({ timeout: 1000 }),
      ],
      providers: [HcmService],
    }).compile();

    service = moduleRef.get(HcmService);
  });

  afterEach(async () => {
    await mock.stop();
  });

  it('fetches balance from HCM', async () => {
    const result = await service.getBalance('e1');
    expect(result.available).toBe(10);
  });

  it('deducts balance', async () => {
    const result = await service.deduct({
      employeeId: 'e1',
      days: 3,
      requestId: 'r1',
    });
    expect(result.available).toBe(7);
  });

  it('throws HcmInsufficientBalanceException on 409 and does NOT retry', async () => {
    const before = mock.getCallCount();
    await expect(
      service.deduct({ employeeId: 'e2', days: 5, requestId: 'r1' }),
    ).rejects.toBeInstanceOf(HcmInsufficientBalanceException);
    // exactly one call — no retry
    expect(mock.getCallCount() - before).toBe(1);
  });

  it('retries on transient failures', async () => {
    mock.failNextN(1);
    const result = await service.getBalance('e1');
    expect(result.available).toBe(10);
  });

  it('throws HcmUnavailableException after exhausting retries', async () => {
    mock.setFailMode('always-500');
    await expect(service.getBalance('e1')).rejects.toBeInstanceOf(
      HcmUnavailableException,
    );
  });

  it('opens circuit after threshold and short-circuits subsequent calls', async () => {
    mock.setFailMode('always-500');
    for (let i = 0; i < 3; i += 1) {
      await expect(service.getBalance('e1')).rejects.toBeInstanceOf(
        HcmUnavailableException,
      );
    }
    expect(service.isCircuitOpen()).toBe(true);

    const callsBefore = mock.getCallCount();
    await expect(service.getBalance('e1')).rejects.toBeInstanceOf(
      HcmUnavailableException,
    );
    // No HCM call should have happened — circuit short-circuited
    expect(mock.getCallCount()).toBe(callsBefore);
  });

  it('paginates getBatch', async () => {
    for (let i = 0; i < 5; i += 1) {
      mock.upsertBalance({
        employeeId: `b-${i}`,
        available: i,
        used: 0,
        asOf: '2026-01-01',
      });
    }
    const page1 = await service.getBatch(null, 3);
    expect(page1.balances.length).toBe(3);
    expect(page1.cursor).toBeTruthy();
    const page2 = await service.getBatch(page1.cursor, 100);
    expect(page2.balances.length).toBeGreaterThanOrEqual(1);
    expect(page2.cursor).toBeNull();
  });
});
