import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { BalanceCache } from './entities/balance-cache.entity';
import { HcmService } from '../hcm/hcm.service';
import { HcmBalance } from '../hcm/dto/balance.dto';
import { HcmUnavailableException } from '../hcm/exceptions/hcm.exception';

export interface BalanceResult {
  employeeId: string;
  available: number;
  used: number;
  asOf: string;
  source: 'hcm' | 'cache' | 'stale-cache';
  cacheAgeMs?: number;
}

@Injectable()
export class BalancesService {
  private readonly logger = new Logger(BalancesService.name);
  private readonly cacheTtlMs: number;

  constructor(
    @InjectRepository(BalanceCache)
    private readonly repo: Repository<BalanceCache>,
    private readonly hcm: HcmService,
    private readonly config: ConfigService,
  ) {
    this.cacheTtlMs = this.config.get<number>('hcm.cacheTtlMs') ?? 60000;
  }

  /**
   * Get balance with cache-first strategy and HCM fallback.
   * If HCM fails and stale cache exists, return stale cache marked accordingly.
   */
  async getBalance(employeeId: string): Promise<BalanceResult> {
    const cached = await this.repo.findOne({ where: { employeeId } });
    const now = Date.now();
    const fresh = cached && now - cached.fetchedAtMs < this.cacheTtlMs;

    if (fresh && cached) {
      return {
        employeeId,
        available: cached.available,
        used: cached.used,
        asOf: cached.asOf,
        source: 'cache',
        cacheAgeMs: now - cached.fetchedAtMs,
      };
    }

    try {
      const hcm = await this.hcm.getBalance(employeeId);
      await this.upsert(hcm);
      return {
        employeeId: hcm.employeeId,
        available: hcm.available,
        used: hcm.used,
        asOf: hcm.asOf,
        source: 'hcm',
      };
    } catch (err) {
      if (err instanceof HcmUnavailableException && cached) {
        this.logger.warn(
          `HCM unavailable; serving STALE cache for ${employeeId}`,
        );
        return {
          employeeId,
          available: cached.available,
          used: cached.used,
          asOf: cached.asOf,
          source: 'stale-cache',
          cacheAgeMs: now - cached.fetchedAtMs,
        };
      }
      if (err instanceof HcmUnavailableException) {
        throw err;
      }
      // 404 from HCM: no balance available at all
      if (!cached) {
        throw new NotFoundException(`No balance found for employee ${employeeId}`);
      }
      throw err;
    }
  }

  /** Strict version used for write-path validation: prefer fresh HCM data. */
  async getBalanceForValidation(employeeId: string): Promise<BalanceResult> {
    try {
      const hcm = await this.hcm.getBalance(employeeId);
      await this.upsert(hcm);
      return {
        employeeId: hcm.employeeId,
        available: hcm.available,
        used: hcm.used,
        asOf: hcm.asOf,
        source: 'hcm',
      };
    } catch (err) {
      if (err instanceof HcmUnavailableException) {
        const cached = await this.repo.findOne({ where: { employeeId } });
        if (cached && Date.now() - cached.fetchedAtMs < this.cacheTtlMs) {
          this.logger.warn(
            `HCM unavailable; using fresh cache for validation of ${employeeId}`,
          );
          return {
            employeeId,
            available: cached.available,
            used: cached.used,
            asOf: cached.asOf,
            source: 'cache',
            cacheAgeMs: Date.now() - cached.fetchedAtMs,
          };
        }
        throw err;
      }
      throw err;
    }
  }

  async upsert(b: HcmBalance): Promise<void> {
    await this.repo.upsert(
      {
        employeeId: b.employeeId,
        available: b.available,
        used: b.used,
        asOf: b.asOf,
        fetchedAtMs: Date.now(),
      },
      ['employeeId'],
    );
  }

  async invalidate(employeeId: string): Promise<void> {
    await this.repo.delete({ employeeId });
  }
}
