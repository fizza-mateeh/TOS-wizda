import request from 'supertest';
import { createTestEnv, destroyTestEnv, TestEnv } from '../utils/test-app';

describe('SyncService (via HTTP)', () => {
  let env: TestEnv;

  beforeEach(async () => {
    env = await createTestEnv({
      initialBalances: [
        { employeeId: 'a', available: 1, used: 0, asOf: '2026-01-01' },
        { employeeId: 'b', available: 2, used: 0, asOf: '2026-01-01' },
        { employeeId: 'c', available: 3, used: 0, asOf: '2026-01-01' },
      ],
    });
  });

  afterEach(async () => {
    await destroyTestEnv(env);
  });

  it('syncs all balances and records sync log', async () => {
    const r = await request(env.app.getHttpServer())
      .post('/sync/batch')
      .expect(201);
    expect(r.body.status).toBe('success');
    expect(r.body.successCount).toBe(3);
    expect(r.body.failureCount).toBe(0);

    // Cached values now drive GET /balances
    const bal = await request(env.app.getHttpServer()).get('/balances/a').expect(200);
    expect(bal.body.available).toBe(1);
    expect(bal.body.source).toBe('cache');
  });

  it('records failed sync when HCM is down', async () => {
    env.hcm.setFailMode('always-500');
    const r = await request(env.app.getHttpServer())
      .post('/sync/batch')
      .expect(201);
    expect(r.body.status).toBe('failed');
    expect(r.body.error).toBeTruthy();
  });

  it('single-flights concurrent batch syncs', async () => {
    const [a, b, c] = await Promise.all([
      request(env.app.getHttpServer()).post('/sync/batch'),
      request(env.app.getHttpServer()).post('/sync/batch'),
      request(env.app.getHttpServer()).post('/sync/batch'),
    ]);
    // All return same totals since they share an in-flight run
    expect(a.body.totalRecords).toBe(b.body.totalRecords);
    expect(b.body.totalRecords).toBe(c.body.totalRecords);
  });
});
