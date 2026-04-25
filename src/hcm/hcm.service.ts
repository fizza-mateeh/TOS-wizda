import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';
import {
  HcmBalance,
  HcmBatchPage,
  HcmDeductRequest,
  HcmDeductResponse,
} from './dto/balance.dto';
import {
  HcmInsufficientBalanceException,
  HcmUnavailableException,
} from './exceptions/hcm.exception';

interface CircuitState {
  failures: number;
  openedAt: number | null;
}

@Injectable()
export class HcmService {
  private readonly logger = new Logger(HcmService.name);
  private readonly baseUrl: string;
  private readonly maxRetries: number;
  private readonly failThreshold: number;
  private readonly cooldownMs: number;
  private readonly circuit: CircuitState = { failures: 0, openedAt: null };

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {
    this.baseUrl = this.config.get<string>('hcm.baseUrl') ?? 'http://localhost:4000';
    this.maxRetries = this.config.get<number>('hcm.maxRetries') ?? 2;
    this.failThreshold = this.config.get<number>('hcm.circuitFailThreshold') ?? 5;
    this.cooldownMs = this.config.get<number>('hcm.circuitCooldownMs') ?? 15000;
  }

  /** Manual circuit access (used by tests) */
  resetCircuit(): void {
    this.circuit.failures = 0;
    this.circuit.openedAt = null;
  }

  isCircuitOpen(): boolean {
    if (this.circuit.openedAt === null) return false;
    if (Date.now() - this.circuit.openedAt > this.cooldownMs) {
      this.circuit.openedAt = null;
      this.circuit.failures = 0;
      return false;
    }
    return true;
  }

  private recordFailure(): void {
    this.circuit.failures += 1;
    if (this.circuit.failures >= this.failThreshold) {
      this.circuit.openedAt = Date.now();
      this.logger.warn(
        `HCM circuit OPEN after ${this.circuit.failures} failures`,
      );
    }
  }

  private recordSuccess(): void {
    this.circuit.failures = 0;
    this.circuit.openedAt = null;
  }

  private async withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (this.isCircuitOpen()) {
      throw new HcmUnavailableException(`HCM circuit is open for ${label}`);
    }
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const out = await fn();
        this.recordSuccess();
        return out;
      } catch (err) {
        lastErr = err;
        if (err instanceof HcmInsufficientBalanceException) {
          // business error — do not retry, do not trip circuit
          throw err;
        }
        this.logger.warn(
          `HCM ${label} attempt ${attempt + 1} failed: ${(err as Error).message}`,
        );
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
      }
    }
    this.recordFailure();
    throw new HcmUnavailableException(
      `HCM ${label} failed after ${this.maxRetries + 1} attempts: ${(lastErr as Error)?.message}`,
    );
  }

  async getBalance(employeeId: string): Promise<HcmBalance> {
    return this.withRetry(`getBalance(${employeeId})`, async () => {
      const res = await firstValueFrom(
        this.http.get<HcmBalance>(`${this.baseUrl}/hcm/balance/${employeeId}`),
      );
      return res.data;
    });
  }

  async deduct(payload: HcmDeductRequest): Promise<HcmDeductResponse> {
    return this.withRetry(`deduct(${payload.employeeId})`, async () => {
      try {
        const res = await firstValueFrom(
          this.http.post<HcmDeductResponse>(
            `${this.baseUrl}/hcm/deduct`,
            payload,
          ),
        );
        return res.data;
      } catch (err) {
        const axiosErr = err as AxiosError<{ code?: string; message?: string }>;
        if (axiosErr.response?.status === 409) {
          throw new HcmInsufficientBalanceException(
            axiosErr.response.data?.message || 'Insufficient HCM balance',
          );
        }
        throw err;
      }
    });
  }

  async getBatch(cursor: string | null, limit: number): Promise<HcmBatchPage> {
    return this.withRetry(`getBatch(cursor=${cursor})`, async () => {
      const params: Record<string, string> = { limit: String(limit) };
      if (cursor) params.cursor = cursor;
      const res = await firstValueFrom(
        this.http.get<HcmBatchPage>(`${this.baseUrl}/hcm/batch`, { params }),
      );
      return res.data;
    });
  }
}
