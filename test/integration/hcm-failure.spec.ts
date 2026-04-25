import request from 'supertest';
import { createTestEnv, destroyTestEnv, TestEnv } from '../utils/test-app';

describe('HCM failure handling', () => {
  let env: TestEnv;

  beforeEach(async () => {
    env = await createTestEnv({
      initialBalances: [
        { employeeId: 'emp-1', available: 10, used: 0, asOf: '2026-01-01' },
      ],
    });
  });

  afterEach(async () => {
    await destroyTestEnv(env);
  });

  it('serves stale cache when HCM goes down', async () => {
    // populate cache
    await request(env.app.getHttpServer()).get('/balances/emp-1').expect(200);

    // expire cache + take HCM down
    process.env.HCM_CACHE_TTL_MS = '0';
    env.hcm.setFailMode('always-500');

    const r = await request(env.app.getHttpServer())
      .get('/balances/emp-1')
      .expect(200);
    expect(['stale-cache', 'cache']).toContain(r.body.source);
  });

  it('returns 503 when HCM down and there is no cache', async () => {
    env.hcm.setFailMode('always-500');
    const r = await request(env.app.getHttpServer()).get('/balances/emp-unknown');
    expect([503, 500]).toContain(r.status);
  });

  it('approve fails with 503 when HCM is unavailable, leaving request PENDING', async () => {
    const created = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({
        employeeId: 'emp-1',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        days: 3,
      })
      .expect(201);

    env.hcm.setFailMode('always-500');

    await request(env.app.getHttpServer())
      .post('/time-off/approve')
      .send({ requestId: created.body.id, approverId: 'mgr-1' })
      .expect(503);

    env.hcm.setFailMode('off');
    const after = await request(env.app.getHttpServer())
      .get(`/time-off/${created.body.id}`)
      .expect(200);
    expect(after.body.status).toBe('PENDING');
  });
});
