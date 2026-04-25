import { LockService } from '../../src/common/locks/lock.service';

describe('LockService', () => {
  it('serializes operations on the same key', async () => {
    const lock = new LockService();
    const order: string[] = [];

    const job = (label: string, ms: number) =>
      lock.withLock('emp-1', async () => {
        order.push(`${label}:start`);
        await new Promise((r) => setTimeout(r, ms));
        order.push(`${label}:end`);
      });

    await Promise.all([job('A', 30), job('B', 5), job('C', 5)]);

    expect(order).toEqual([
      'A:start',
      'A:end',
      'B:start',
      'B:end',
      'C:start',
      'C:end',
    ]);
  });

  it('does not block different keys', async () => {
    const lock = new LockService();
    const order: string[] = [];

    const a = lock.withLock('emp-A', async () => {
      order.push('A:start');
      await new Promise((r) => setTimeout(r, 30));
      order.push('A:end');
    });
    const b = lock.withLock('emp-B', async () => {
      order.push('B:start');
      await new Promise((r) => setTimeout(r, 5));
      order.push('B:end');
    });

    await Promise.all([a, b]);
    // B should finish before A
    expect(order.indexOf('B:end')).toBeLessThan(order.indexOf('A:end'));
  });

  it('releases the lock when the inner function throws', async () => {
    const lock = new LockService();
    await expect(
      lock.withLock('emp-1', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    let ran = false;
    await lock.withLock('emp-1', async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });
});
