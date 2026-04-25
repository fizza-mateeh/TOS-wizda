import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TimeOffStatus } from '../enums/time-off-status.enum';

@Entity('time_off_requests')
@Index(['employeeId', 'status'])
export class TimeOffRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  employeeId!: string;

  @Column({ type: 'varchar', length: 32 })
  startDate!: string;

  @Column({ type: 'varchar', length: 32 })
  endDate!: string;

  @Column({ type: 'real' })
  days!: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason!: string | null;

  @Column({ type: 'varchar', length: 16, default: TimeOffStatus.PENDING })
  status!: TimeOffStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  approverId!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  rejectionReason!: string | null;

  @Index({ unique: true, where: '"requestKey" IS NOT NULL' })
  @Column({ type: 'varchar', length: 128, nullable: true })
  requestKey!: string | null;

  @Column({ type: 'text', nullable: true })
  hcmError!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
