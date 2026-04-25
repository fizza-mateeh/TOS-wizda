import request from 'supertest';
import { createTestEnv, destroyTestEnv, TestEnv } from '../utils/test-app';

describe('Time-Off API integration flow', () => {
  let env: TestEnv;

  beforeEach(async () => {
    env = await createTestEnv({
      initialBalances: [
        { employeeId: 'emp-1', available: 10, used: 0, asOf: '2026-01-01' },
        { employeeId: 'emp-2', available: 1, used: 9, asOf: '2026-01-01' },
      ],
    });
  });

  afterEach(async () => {
    await destroyTestEnv(env);
  });

  it('GET /balances/:employeeId returns balance from HCM and caches it', async () => {
    const r1 = await request(env.app.getHttpServer())
      .get('/balances/emp-1')
      .expect(200);
    expect(r1.body.available).toBe(10);
    expect(r1.body.source).toBe('hcm');

    const r2 = await request(env.app.getHttpServer())
      .get('/balances/emp-1')
      .expect(200);
    expect(r2.body.source).toBe('cache');
  });

  it('POST /time-off/request validates input', async () => {
    await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({ employeeId: 'emp-1' })
      .expect(400);
  });

  it('POST /time-off/request rejects when not enough balance (incl. pending)', async () => {
    await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({
        employeeId: 'emp-1',
        startDate: '2026-06-01',
        endDate: '2026-06-08',
        days: 8,
      })
      .expect(201);

    // 10 - 8 (pending) = 2 effective; asking for 5 should 409
    await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({
        employeeId: 'emp-1',
        startDate: '2026-07-01',
        endDate: '2026-07-05',
        days: 5,
      })
      .expect(409);
  });

  it('POST /time-off/request returns same record for repeated requestKey', async () => {
    const body = {
      employeeId: 'emp-1',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
      days: 3,
      requestKey: 'unique-key-1',
    };
    const r1 = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send(body)
      .expect(201);
    const r2 = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send(body)
      .expect(201);
    expect(r2.body.id).toBe(r1.body.id);
  });

  it('Idempotency-Key header replays previous response', async () => {
    const r1 = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .set('Idempotency-Key', 'header-key-1')
      .send({
        employeeId: 'emp-1',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        days: 3,
      })
      .expect(201);

    const r2 = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .set('Idempotency-Key', 'header-key-1')
      .send({
        employeeId: 'emp-1',
        startDate: '2026-09-01',
        endDate: '2026-09-03',
        days: 3,
      })
      .expect(201);

    expect(r2.body.id).toBe(r1.body.id);
    expect(r2.headers['x-idempotent-replay']).toBe('true');
  });

  it('POST /sync/batch syncs HCM into cache', async () => {
    const r = await request(env.app.getHttpServer())
      .post('/sync/batch')
      .expect(201);
    expect(r.body.status).toBe('success');
    expect(r.body.successCount).toBe(2);
  });
});
