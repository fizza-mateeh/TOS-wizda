import request from 'supertest';
import { createTestEnv, destroyTestEnv, TestEnv } from '../utils/test-app';

describe('Time-Off full lifecycle (e2e)', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await createTestEnv({
      initialBalances: [
        { employeeId: 'emp-100', available: 15, used: 0, asOf: '2026-01-01' },
        { employeeId: 'emp-200', available: 2, used: 0, asOf: '2026-01-01' },
      ],
    });
  });

  afterAll(async () => {
    await destroyTestEnv(env);
  });

  it('runs request -> approve -> balance is updated and cache invalidated', async () => {
    const created = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({
        employeeId: 'emp-100',
        startDate: '2026-07-01',
        endDate: '2026-07-05',
        days: 5,
        reason: 'vacation',
      })
      .expect(201);

    expect(created.body.status).toBe('PENDING');

    const approved = await request(env.app.getHttpServer())
      .post('/time-off/approve')
      .send({ requestId: created.body.id, approverId: 'mgr-1' })
      .expect(201);
    expect(approved.body.status).toBe('APPROVED');

    // HCM should now reflect the deduction
    const updated = await request(env.app.getHttpServer())
      .get('/balances/emp-100')
      .expect(200);
    expect(updated.body.available).toBe(10);
    expect(updated.body.source).toBe('hcm');
  });

  it('runs request -> reject and HCM is not deducted', async () => {
    const created = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({
        employeeId: 'emp-100',
        startDate: '2026-08-01',
        endDate: '2026-08-03',
        days: 3,
      })
      .expect(201);

    const rejected = await request(env.app.getHttpServer())
      .post('/time-off/reject')
      .send({ requestId: created.body.id, approverId: 'mgr-1', reason: 'bad timing' })
      .expect(201);
    expect(rejected.body.status).toBe('REJECTED');
    expect(rejected.body.rejectionReason).toBe('bad timing');

    // Balance unchanged from previous test
    const after = await request(env.app.getHttpServer())
      .get('/balances/emp-100')
      .expect(200);
    expect(after.body.available).toBe(10);
  });

  it('approving rejects when HCM reports insufficient balance (inconsistent state)', async () => {
    // Create request when our cache says 2 days available
    const created = await request(env.app.getHttpServer())
      .post('/time-off/request')
      .send({
        employeeId: 'emp-200',
        startDate: '2026-09-01',
        endDate: '2026-09-02',
        days: 2,
      })
      .expect(201);

    // HCM balance changed underneath us — only 0 days now
    env.hcm.upsertBalance({
      employeeId: 'emp-200',
      available: 0,
      used: 2,
      asOf: '2026-09-01',
    });

    const res = await request(env.app.getHttpServer())
      .post('/time-off/approve')
      .send({ requestId: created.body.id, approverId: 'mgr-1' })
      .expect(409);

    expect(res.body.code).toBe('HTTP_409');
  });

  it('handles concurrent duplicate requests safely (race condition)', async () => {
    env.hcm.upsertBalance({
      employeeId: 'emp-race',
      available: 5,
      used: 0,
      asOf: '2026-01-01',
    });

    const body = {
      employeeId: 'emp-race',
      startDate: '2026-10-01',
      endDate: '2026-10-03',
      days: 3,
      requestKey: 'race-key-1',
    };

    const results = await Promise.all([
      request(env.app.getHttpServer()).post('/time-off/request').send(body),
      request(env.app.getHttpServer()).post('/time-off/request').send(body),
      request(env.app.getHttpServer()).post('/time-off/request').send(body),
    ]);

    const ids = new Set(results.map((r) => r.body.id));
    expect(ids.size).toBe(1);
    results.forEach((r) => expect(r.status).toBe(201));
  });

  it('batch sync populates cache for all employees', async () => {
    const r = await request(env.app.getHttpServer())
      .post('/sync/batch')
      .expect(201);
    expect(r.body.status).toBe('success');
    expect(r.body.totalRecords).toBeGreaterThanOrEqual(2);

    const runs = await request(env.app.getHttpServer())
      .get('/sync/runs')
      .expect(200);
    expect(runs.body.length).toBeGreaterThanOrEqual(1);
    expect(runs.body[0].trigger).toBe('manual');
  });
});
