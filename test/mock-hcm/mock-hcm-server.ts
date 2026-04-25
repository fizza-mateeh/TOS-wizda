import express, { Request, Response } from 'express';
import { Server } from 'http';

export interface MockBalance {
  employeeId: string;
  available: number;
  used: number;
  asOf: string;
}

export interface MockHcmOptions {
  port?: number;
  initialBalances?: MockBalance[];
}

/**
 * Mock HCM server used by tests. Implements:
 *   GET  /hcm/balance/:employeeId
 *   POST /hcm/deduct
 *   GET  /hcm/batch?cursor&limit
 *
 * Failure simulation knobs:
 *   - setFailMode('always-500' | 'always-timeout' | 'flaky' | 'off')
 *   - setLatency(ms)
 *   - failNextN(n)
 */
export class MockHcmServer {
  private readonly app = express();
  private server: Server | null = null;
  private balances = new Map<string, MockBalance>();
  private failMode: 'off' | 'always-500' | 'always-timeout' | 'flaky' = 'off';
  private latencyMs = 0;
  private failNext = 0;
  private callCount = 0;
  private readonly port: number;

  constructor(options: MockHcmOptions = {}) {
    this.port = options.port ?? 0;
    for (const b of options.initialBalances ?? []) {
      this.balances.set(b.employeeId, { ...b });
    }
    this.app.use(express.json());
    this.registerRoutes();
  }

  // ---- Test controls ----
  setFailMode(mode: typeof this.failMode): void {
    this.failMode = mode;
  }
  setLatency(ms: number): void {
    this.latencyMs = ms;
  }
  failNextN(n: number): void {
    this.failNext = n;
  }
  reset(): void {
    this.failMode = 'off';
    this.latencyMs = 0;
    this.failNext = 0;
    this.callCount = 0;
  }
  upsertBalance(b: MockBalance): void {
    this.balances.set(b.employeeId, { ...b });
  }
  getBalance(employeeId: string): MockBalance | undefined {
    return this.balances.get(employeeId);
  }
  getCallCount(): number {
    return this.callCount;
  }
  getUrl(): string {
    if (!this.server) throw new Error('Server not started');
    const addr = this.server.address();
    if (typeof addr === 'string' || !addr) throw new Error('Bad address');
    return `http://127.0.0.1:${addr.port}`;
  }

  start(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.server = this.app.listen(this.port, '127.0.0.1', () => {
        resolve(this.getUrl());
      });
      this.server.on('error', reject);
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
      this.server = null;
    });
  }

  // ---- Routes ----
  private async maybeFail(res: Response): Promise<boolean> {
    this.callCount += 1;
    if (this.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this.latencyMs));
    }
    if (this.failMode === 'always-500' || this.failNext > 0) {
      if (this.failNext > 0) this.failNext -= 1;
      res.status(500).json({ code: 'HCM_DOWN', message: 'simulated outage' });
      return true;
    }
    if (this.failMode === 'always-timeout') {
      // simulate by never responding within a reasonable test window
      await new Promise((r) => setTimeout(r, 10000));
      return true;
    }
    if (this.failMode === 'flaky' && this.callCount % 2 === 0) {
      res.status(503).json({ code: 'HCM_FLAKY', message: 'flaky outage' });
      return true;
    }
    return false;
  }

  private registerRoutes(): void {
    this.app.get('/hcm/balance/:employeeId', async (req: Request, res: Response) => {
      if (await this.maybeFail(res)) return;
      const employeeId = String(req.params.employeeId);
      const b = this.balances.get(employeeId);
      if (!b) {
        res.status(404).json({ code: 'NOT_FOUND', message: 'no such employee' });
        return;
      }
      res.json(b);
    });

    this.app.post('/hcm/deduct', async (req: Request, res: Response) => {
      if (await this.maybeFail(res)) return;
      const { employeeId, days, requestId } = req.body as {
        employeeId: string;
        days: number;
        requestId: string;
      };
      const b = this.balances.get(employeeId);
      if (!b) {
        res.status(404).json({ code: 'NOT_FOUND', message: 'no such employee' });
        return;
      }
      if (days > b.available) {
        res.status(409).json({
          code: 'INSUFFICIENT',
          message: `requested ${days}, available ${b.available}`,
        });
        return;
      }
      b.available -= days;
      b.used += days;
      b.asOf = new Date().toISOString();
      this.balances.set(employeeId, b);
      res.json({
        employeeId,
        available: b.available,
        deducted: days,
        requestId,
      });
    });

    this.app.get('/hcm/batch', async (req: Request, res: Response) => {
      if (await this.maybeFail(res)) return;
      const limitRaw = req.query.limit;
      const limitStr = typeof limitRaw === 'string' ? limitRaw : '100';
      const limit = Math.min(parseInt(limitStr, 10), 500);
      const cursorRaw = req.query.cursor;
      const cursor = typeof cursorRaw === 'string' ? cursorRaw : null;
      const all = Array.from(this.balances.values()).sort((a, b) =>
        a.employeeId.localeCompare(b.employeeId),
      );
      const startIdx = cursor
        ? all.findIndex((b) => b.employeeId > cursor)
        : 0;
      const slice = all.slice(startIdx, startIdx + limit);
      const nextCursor =
        startIdx + limit < all.length ? slice[slice.length - 1].employeeId : null;
      res.json({ balances: slice, cursor: nextCursor });
    });
  }
}
