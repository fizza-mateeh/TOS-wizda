import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('balance_cache')
export class BalanceCache {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  employeeId!: string;

  @Column({ type: 'real' })
  available!: number;

  @Column({ type: 'real' })
  used!: number;

  @Column({ type: 'varchar', length: 32 })
  asOf!: string;

  @Column({ type: 'integer' })
  fetchedAtMs!: number;

  @UpdateDateColumn()
  updatedAt!: Date;
}
