import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('sync_logs')
export class SyncLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 32 })
  trigger!: 'cron' | 'manual';

  @Column({ type: 'varchar', length: 32 })
  status!: 'success' | 'partial' | 'failed';

  @Column({ type: 'integer' })
  totalRecords!: number;

  @Column({ type: 'integer' })
  successCount!: number;

  @Column({ type: 'integer' })
  failureCount!: number;

  @Column({ type: 'integer' })
  durationMs!: number;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @CreateDateColumn()
  createdAt!: Date;
}
