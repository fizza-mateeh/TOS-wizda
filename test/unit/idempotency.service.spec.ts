import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdempotencyKey } from '../../src/common/entities/idempotency-key.entity';
import { IdempotencyService } from '../../src/common/services/idempotency.service';

describe('IdempotencyService', () => {
  let service: IdempotencyService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'better-sqlite3',
          database: ':memory:',
          entities: [IdempotencyKey],
          synchronize: true,
        }),
        TypeOrmModule.forFeature([IdempotencyKey]),
      ],
      providers: [IdempotencyService],
    }).compile();

    service = moduleRef.get(IdempotencyService);
    await moduleRef.init();
  });

  it('returns null when key not seen', async () => {
    expect(await service.find('k1', 'POST:/x')).toBeNull();
  });

  it('stores and returns prior response', async () => {
    await service.store('k1', 'POST:/x', 201, { id: 'abc' });
    const found = await service.find('k1', 'POST:/x');
    expect(found).toEqual({ statusCode: 201, body: { id: 'abc' } });
  });

  it('store is idempotent on duplicate inserts', async () => {
    await service.store('k2', 'POST:/x', 200, { ok: true });
    await service.store('k2', 'POST:/x', 200, { ok: true });
    const found = await service.find('k2', 'POST:/x');
    expect(found?.body).toEqual({ ok: true });
  });
});
