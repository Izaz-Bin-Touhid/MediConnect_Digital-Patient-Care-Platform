import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { DiagnosticCenter } from './diagnostic-center-profile.entity.js';

@Entity('DIAGNOSTIC_TEST')
export class DiagnosticTest {
  @PrimaryGeneratedColumn('uuid', { name: 'test_id' })
  testId: string;
  @Column({ name: 'center_id', type: 'varchar', length: 10 })
  centerId: string;
  @ManyToOne('DiagnosticCenter', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'center_id', referencedColumnName: 'centerId' })
  center: DiagnosticCenter;
  @Column({ type: 'varchar', length: 200 })
  name: string;
  @Column({ type: 'varchar', length: 2000, nullable: true })
  description: string | null;
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;
  @Column({ name: 'is_active', default: true })
  isActive: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
