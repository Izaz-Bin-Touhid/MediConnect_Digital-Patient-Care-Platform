import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiagnosticCenter } from './entities/diagnostic-center-profile.entity.js';
import { DiagnosticTest } from './entities/diagnostic-test.entity.js';
import { DiagnosticBooking } from './entities/diagnostic-booking.entity.js';
import { DiagnosticReport } from './entities/diagnostic-report.entity.js';
import { TestRequest } from '../doctors/entities/test-request.entity.js';
import { CoordinatorModule } from '../coordinator/coordinator.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { JwtGuards } from '../common/guards/jwtGuards.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { DiagnosticCenterService } from './diagnostic-center.service.js';
import {
  AdminDiagnosticCentersController,
  DiagnosticCenterController,
  DiagnosticCenterDirectoryController,
  DiagnosticCenterRegistrationController,
} from './diagnostic-center.controller.js';

@Module({
  imports: [
    AuthModule,
    AuditModule,
    CoordinatorModule,
    TypeOrmModule.forFeature([
      DiagnosticCenter,
      DiagnosticTest,
      DiagnosticBooking,
      DiagnosticReport,
      TestRequest,
    ]),
  ],
  controllers: [
    DiagnosticCenterRegistrationController,
    DiagnosticCenterController,
    AdminDiagnosticCentersController,
    DiagnosticCenterDirectoryController,
  ],
  providers: [DiagnosticCenterService, JwtGuards, RolesGuard],
})
export class DiagnosticCenterModule {}
