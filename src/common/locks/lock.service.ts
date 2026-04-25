import { Injectable } from '@nestjs/common';

/**
 * Per-key in-memory mutex used to prevent race conditions when
 * mutating balances or time-off requests for the same employee.
 *
 * For multi-instance deployments, swap this for a distributed lock
 * (e.g. Redis with Redlock) — the interface is intentionally compatible.
 */
@Injectable()
export class LockService {
  private readonly locks = new Map<string, Promise<void>>();

  async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) || Promise.resolve();
    let release: () => void = () => {};
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(key, previous.then(() => current));

    await previous;
    try {
      return await fn();
    } finally {
      release();
      // cleanup if no further work is queued
      if (this.locks.get(key) === previous.then(() => current)) {
        this.locks.delete(key);
      }
    }
  }
}
