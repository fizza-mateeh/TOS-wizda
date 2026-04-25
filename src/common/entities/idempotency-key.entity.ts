import { Column, Entity, PrimaryColumn, Index, CreateDateColumn } from 'typeorm';

@Entity('idempotency_keys')
export class IdempotencyKey {
  @PrimaryColumn({ type: 'varchar', length: 128 })
  key!: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  scope!: string;

  @Column({ type: 'text' })
  responseBody!: string;

  @Column({ type: 'integer' })
  statusCode!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
