import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { TimeOffRequest } from './entities/time-off-request.entity';
import { TimeOffStatus } from './enums/time-off-status.enum';
import { CreateTimeOffDto } from './dto/create-time-off.dto';
import { ApproveTimeOffDto } from './dto/approve-time-off.dto';
import { RejectTimeOffDto } from './dto/reject-time-off.dto';
import { HcmService } from '../hcm/hcm.service';
import { BalancesService } from '../balances/balances.service';
import { LockService } from '../common/locks/lock.service';
import {
  HcmInsufficientBalanceException,
  HcmUnavailableException,
} from '../hcm/exceptions/hcm.exception';

@Injectable()
export class TimeOffService {
  private readonly logger = new Logger(TimeOffService.name);

  constructor(
    @InjectRepository(TimeOffRequest)
    private readonly repo: Repository<TimeOffRequest>,
    private readonly hcm: HcmService,
    private readonly balances: BalancesService,
    private readonly locks: LockService,
  ) {}

  async create(dto: CreateTimeOffDto): Promise<TimeOffRequest> {
    if (new Date(dto.endDate) < new Date(dto.startDate)) {
      throw new BadRequestException('endDate must be after startDate');
    }

    return this.locks.withLock(`employee:${dto.employeeId}`, async () => {
      // Idempotency: if a request with the same requestKey already exists, return it
      if (dto.requestKey) {
        const existing = await this.repo.findOne({
          where: { employeeId: dto.employeeId, requestKey: dto.requestKey },
        });
        if (existing) {
          this.logger.log(
            `Idempotent replay for ${dto.employeeId} key=${dto.requestKey} -> ${existing.id}`,
          );
          return existing;
        }
      }

      // Realtime balance validation against HCM (with cache + defensive fallback)
      let available: number;
      try {
        const balance = await this.balances.getBalanceForValidation(dto.employeeId);
        available = balance.available;
      } catch (err) {
        if (err instanceof HcmUnavailableException) {
          throw new ServiceUnavailableException(
            'Cannot validate balance — HCM unavailable and no cached balance',
          );
        }
        throw err;
      }

      // Subtract pending requests not yet deducted from HCM
      const pendingDays = await this.sumPendingDays(dto.employeeId);
      const effective = available - pendingDays;
      if (dto.days > effective) {
        throw new ConflictException(
          `Insufficient balance: requested ${dto.days}, available ${effective}`,
        );
      }

      const entity = this.repo.create({
        id: randomUUID(),
        employeeId: dto.employeeId,
        startDate: dto.startDate,
        endDate: dto.endDate,
        days: dto.days,
        reason: dto.reason ?? null,
        status: TimeOffStatus.PENDING,
        approverId: null,
        rejectionReason: null,
        requestKey: dto.requestKey ?? null,
        hcmError: null,
      });

      try {
        return await this.repo.save(entity);
      } catch (err) {
        // Unique constraint on requestKey — race-safe replay
        if (dto.requestKey) {
          const dup = await this.repo.findOne({
            where: { employeeId: dto.employeeId, requestKey: dto.requestKey },
          });
          if (dup) return dup;
        }
        throw err;
      }
    });
  }

  async approve(dto: ApproveTimeOffDto): Promise<TimeOffRequest> {
    const request = await this.repo.findOne({ where: { id: dto.requestId } });
    if (!request) throw new NotFoundException(`Request ${dto.requestId} not found`);

    return this.locks.withLock(`employee:${request.employeeId}`, async () => {
      const fresh = await this.repo.findOne({ where: { id: dto.requestId } });
      if (!fresh) throw new NotFoundException(`Request ${dto.requestId} not found`);
      if (fresh.status !== TimeOffStatus.PENDING) {
        throw new ConflictException(
          `Request is ${fresh.status}, only PENDING requests can be approved`,
        );
      }

      try {
        await this.hcm.deduct({
          employeeId: fresh.employeeId,
          days: fresh.days,
          requestId: fresh.id,
        });
      } catch (err) {
        if (err instanceof HcmInsufficientBalanceException) {
          fresh.status = TimeOffStatus.REJECTED;
          fresh.rejectionReason = 'HCM reported insufficient balance at approval time';
          fresh.hcmError = err.message;
          await this.repo.save(fresh);
          throw new ConflictException(fresh.rejectionReason);
        }
        if (err instanceof HcmUnavailableException) {
          // leave PENDING — caller can retry; don't lose the request
          throw new ServiceUnavailableException(
            'HCM is currently unavailable; approval will be retried',
          );
        }
        throw err;
      }

      fresh.status = TimeOffStatus.APPROVED;
      fresh.approverId = dto.approverId;
      fresh.hcmError = null;
      const saved = await this.repo.save(fresh);

      // Invalidate cached balance — next read will refetch from HCM
      await this.balances.invalidate(fresh.employeeId);
      return saved;
    });
  }

  async reject(dto: RejectTimeOffDto): Promise<TimeOffRequest> {
    const request = await this.repo.findOne({ where: { id: dto.requestId } });
    if (!request) throw new NotFoundException(`Request ${dto.requestId} not found`);

    return this.locks.withLock(`employee:${request.employeeId}`, async () => {
      const fresh = await this.repo.findOne({ where: { id: dto.requestId } });
      if (!fresh) throw new NotFoundException(`Request ${dto.requestId} not found`);
      if (fresh.status !== TimeOffStatus.PENDING) {
        throw new ConflictException(
          `Request is ${fresh.status}, only PENDING requests can be rejected`,
        );
      }
      fresh.status = TimeOffStatus.REJECTED;
      fresh.approverId = dto.approverId;
      fresh.rejectionReason = dto.reason ?? 'Rejected by approver';
      return this.repo.save(fresh);
    });
  }

  async findById(id: string): Promise<TimeOffRequest> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException(`Request ${id} not found`);
    return found;
  }

  async listByEmployee(employeeId: string): Promise<TimeOffRequest[]> {
    return this.repo.find({
      where: { employeeId },
      order: { createdAt: 'DESC' },
    });
  }

  private async sumPendingDays(employeeId: string): Promise<number> {
    const pending = await this.repo.find({
      where: { employeeId, status: TimeOffStatus.PENDING },
    });
    return pending.reduce((sum, r) => sum + Number(r.days), 0);
  }
}
