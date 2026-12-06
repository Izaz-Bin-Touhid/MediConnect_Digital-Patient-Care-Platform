import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { TestRequest } from '../../doctors/entities/test-request.entity.js';
import type { DiagnosticTest } from './diagnostic-test.entity.js';
import type { DiagnosticCenter } from './diagnostic-center-profile.entity.js';

@Entity('DIAGNOSTIC_BOOKING')
export class DiagnosticBooking {
  @PrimaryGeneratedColumn('uuid', { name: 'booking_id' })
  bookingId: string;
  @Column({ name: 'request_id', type: 'int', unique: true })
  requestId: number;
  @OneToOne('TestRequest', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'request_id', referencedColumnName: 'request_id' })
  testRequest: TestRequest;
  @Column({ name: 'center_id', type: 'varchar', length: 10 })
  centerId: string;
  @ManyToOne('DiagnosticCenter', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'center_id', referencedColumnName: 'centerId' })
  center: DiagnosticCenter;
  @Column({ name: 'test_id', type: 'uuid' })
  testId: string;
  @ManyToOne('DiagnosticTest', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'test_id', referencedColumnName: 'testId' })
  test: DiagnosticTest;
  @Column({ name: 'scheduled_at', type: 'timestamptz' })
  scheduledAt: Date;
  @Column({ type: 'varchar', length: 20, default: 'scheduled' })
  status: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
