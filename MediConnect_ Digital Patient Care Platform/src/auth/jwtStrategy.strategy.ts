import { DataSource } from 'typeorm';
import { CoordinatorProfile } from '../coordinator/entities/coordinator-profile.entity.js';
import { DiagnosticCenter } from '../coordinator/entities/diagnostic-center.entity.js';
import { DoctorsService } from '../doctors/doctors.service.js';
import { AdminsService } from '../admins/admins.service.js';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PatientsService } from '../patient/patients.service.js';
import { matchesPasswordFingerprint } from './password-fingerprint.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly patientsService: PatientsService,
    private readonly dataSource: DataSource,
    private readonly doctorsService: DoctorsService,
    private readonly adminsService: AdminsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || '',
      algorithms: ['HS256'],
    });
  }

  async validate(payloads: any) {
    if (!payloads || typeof payloads.role !== 'string') {
      throw new UnauthorizedException('Invalid token');
    }

    if (payloads.role === 'patient') {
      if (typeof payloads.id !== 'string') {
        throw new UnauthorizedException('Invalid token');
      }

      const patient = await this.patientsService.getPatientById(payloads.id);

      if (!patient || patient.role !== 'patient') {
        throw new UnauthorizedException('Patient account not found');
      }
      this.checkPasswordUnchanged(payloads.pwd, patient.password);

      return {
        id: patient.patientId,
        email: patient.email,
        role: patient.role,
      };
    }

    if (payloads.role === 'coordinator' && typeof payloads.id === 'string') {
      const profile = await this.dataSource.getRepository(CoordinatorProfile).findOneBy({ coordinatorId: payloads.id });
      if (profile && profile.tokenVersion === payloads.tokenVersion) {
        return { id: profile.coordinatorId, coordinatorId: profile.coordinatorId, role: 'coordinator', tokenVersion: profile.tokenVersion };
      }
      throw new UnauthorizedException('Coordinator session expired');
    }
    if (payloads.role === 'diagnostic_center' && typeof payloads.id === 'string') {
      const center = await this.dataSource.getRepository(DiagnosticCenter).findOneBy({ centerId: payloads.id });
      if (center && center.approvalStatus === 'approved' && center.tokenVersion === payloads.tokenVersion) {
        return { id: center.centerId, centerId: center.centerId, role: 'diagnostic_center', tokenVersion: center.tokenVersion };
      }
      throw new UnauthorizedException('Diagnostic center account not found');
    }

    if (!Number.isInteger(payloads.sub) || payloads.sub < 1) {
      throw new UnauthorizedException('Invalid token');
    }

    if (payloads.role === 'DOCTOR') {
      const doctor = await this.doctorsService.getDoctorForToken(payloads.sub);
      if (doctor) {
        const { password, ...account } = doctor;
        this.checkPasswordUnchanged(payloads.pwd, password);
        return { ...account, role: 'DOCTOR' };
      }
    } else if (payloads.role === 'ADMIN') {
      const admin = await this.adminsService.getAdminForToken(payloads.sub);
      if (admin) {
        const { password, ...account } = admin;
        this.checkPasswordUnchanged(payloads.pwd, password);
        return { ...account, role: 'ADMIN' };
      }
    }

    throw new UnauthorizedException('Invalid token or account no longer exists');
  }

  private checkPasswordUnchanged(fingerprint: unknown, passwordHash: string) {
    if (!matchesPasswordFingerprint(fingerprint, passwordHash)) {
      throw new UnauthorizedException('Session expired. Please log in again');
    }
  }
}
