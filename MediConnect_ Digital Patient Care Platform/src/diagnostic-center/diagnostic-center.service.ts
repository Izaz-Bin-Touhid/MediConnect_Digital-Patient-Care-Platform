import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { DiagnosticCenter } from './entities/diagnostic-center-profile.entity.js';
import { DiagnosticTest } from './entities/diagnostic-test.entity.js';
import { DiagnosticBooking } from './entities/diagnostic-booking.entity.js';
import { DiagnosticReport } from './entities/diagnostic-report.entity.js';
import { TestRequest } from '../doctors/entities/test-request.entity.js';
import { CoordinatorService } from '../coordinator/coordinator.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PaginationDto } from '../common/dtos/pagination.dto.js';
import { CreateCenterDto } from './dto/create-center.dto.js';
import { UpdateCenterDto } from './dto/update-center.dto.js';
import { CreateDiagnosticTestDto } from './dto/create-diagnostic-test.dto.js';
import { UpdateDiagnosticTestDto } from './dto/update-diagnostic-test.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { SubmitReportDto } from './dto/submit-report.dto.js';
import { ChangePasswordDto } from '../auth/dtos/change-password.dto.js';

@Injectable()
export class DiagnosticCenterService {
  constructor(
    @InjectRepository(DiagnosticCenter)
    private readonly centerRepo: Repository<DiagnosticCenter>,
    @InjectRepository(DiagnosticTest)
    private readonly testRepo: Repository<DiagnosticTest>,
    @InjectRepository(DiagnosticBooking)
    private readonly bookingRepo: Repository<DiagnosticBooking>,
    @InjectRepository(DiagnosticReport)
    private readonly reportRepo: Repository<DiagnosticReport>,
    @InjectRepository(TestRequest)
    private readonly requestRepo: Repository<TestRequest>,
    private readonly coordinatorService: CoordinatorService,
    private readonly auditService: AuditService,
  ) {}

  async register(dto: CreateCenterDto) {
    if (Buffer.byteLength(dto.password, 'utf8') > 72)
      throw new BadRequestException('Password must not exceed 72 bytes');
    const email = dto.email.trim().toLowerCase();
    if (
      await this.centerRepo.findOne({
        where: [{ centerId: dto.centerId }, { email }],
      })
    ) {
      throw new ConflictException('Center ID or email already exists');
    }
    const password = await bcrypt.hash(dto.password, 10);
    const center = await this.centerRepo.save(
      this.centerRepo.create({
        centerId: dto.centerId,
        centerName: dto.centerName,
        phone: dto.phone,
        location: dto.location,
        email,
        password,
        approvalStatus: 'pending',
      }),
    );
    const { password: _password, ...profile } = center;
    return profile;
  }

  async listCenters(page: PaginationDto, admin = false) {
    const [data, total] = await this.centerRepo.findAndCount({
      where: admin ? {} : { approvalStatus: 'approved' },
      order: { centerName: 'ASC', centerId: 'ASC' },
      skip: (page.page - 1) * page.limit,
      take: page.limit,
    });
    return {
      data,
      total,
      page: page.page,
      limit: page.limit,
      totalPages: Math.ceil(total / page.limit),
    };
  }

  async getProfile(centerId: string) {
    const center = await this.centerRepo.findOneBy({ centerId });
    if (!center) throw new NotFoundException('Diagnostic center not found');
    return center;
  }

  async updateProfile(centerId: string, dto: UpdateCenterDto) {
    if (!Object.keys(dto).length)
      throw new BadRequestException('Provide a profile field to update');
    const center = await this.getProfile(centerId);
    if (dto.email) {
      dto.email = dto.email.trim().toLowerCase();
      const existing = await this.centerRepo.findOneBy({ email: dto.email });
      if (existing && existing.centerId !== centerId)
        throw new ConflictException('Email already exists');
    }
    Object.assign(center, dto);
    return this.centerRepo.save(center);
  }

  async reviewCenter(centerId: string, status: string) {
    return this.auditService.transaction(async (manager) => {
      const center = await manager.findOne(DiagnosticCenter, {
        where: { centerId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!center) throw new NotFoundException('Diagnostic center not found');
      center.approvalStatus = status;
      center.tokenVersion += 1;
      return manager.save(center);
    });
  }

  async changePassword(centerId: string, dto: ChangePasswordDto) {
    if (Buffer.byteLength(dto.newPassword, 'utf8') > 72)
      throw new BadRequestException('Password must not exceed 72 bytes');
    return this.auditService.transaction(async (manager) => {
      const center = await manager.findOne(DiagnosticCenter, {
        where: { centerId },
        select: { centerId: true, password: true, tokenVersion: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!center || !(await bcrypt.compare(dto.oldPassword, center.password)))
        throw new UnauthorizedException('Invalid current password');
      center.password = await bcrypt.hash(dto.newPassword, 10);
      center.tokenVersion += 1;
      await manager.save(center);
      return { message: 'Password changed. Please log in again.' };
    });
  }

  async createTest(centerId: string, dto: CreateDiagnosticTestDto) {
    return this.testRepo.save(
      this.testRepo.create({
        centerId,
        name: dto.name,
        description: dto.description,
        price: dto.price,
        isActive: dto.isActive,
      }),
    );
  }

  async listTests(centerId: string, page: PaginationDto, own = false) {
    const center = await this.getProfile(centerId);
    if (!own && center.approvalStatus !== 'approved')
      throw new NotFoundException('Diagnostic center not found');
    const [data, total] = await this.testRepo.findAndCount({
      where: own ? { centerId } : { centerId, isActive: true },
      order: { name: 'ASC', testId: 'ASC' },
      skip: (page.page - 1) * page.limit,
      take: page.limit,
    });
    return {
      data,
      total,
      page: page.page,
      limit: page.limit,
      totalPages: Math.ceil(total / page.limit),
    };
  }

  async updateTest(
    centerId: string,
    testId: string,
    dto: UpdateDiagnosticTestDto,
  ) {
    if (!Object.keys(dto).length)
      throw new BadRequestException('Provide a test field to update');
    const test = await this.testRepo.findOneBy({ testId, centerId });
    if (!test) throw new NotFoundException('Diagnostic test not found');
    Object.assign(test, dto);
    return this.testRepo.save(test);
  }

  async listRequests(centerId: string, page: PaginationDto) {
    return this.coordinatorService.listCenterRequests(centerId, {
      page: page.page,
      limit: page.limit,
      skip: (page.page - 1) * page.limit,
    });
  }

  async getRequest(centerId: string, requestId: number) {
    const request = await this.requestRepo.findOneBy({
      request_id: requestId,
      center_id: centerId,
    });
    if (
      !request ||
      ![
        'arranged',
        'report_rejected',
        'report_submitted',
        'report_verified',
        'report_forwarded',
      ].includes(request.status)
    ) {
      throw new NotFoundException('Test request not found');
    }
    return request;
  }

  async createBooking(centerId: string, dto: CreateBookingDto) {
    if (new Date(dto.scheduledAt).getTime() <= Date.now())
      throw new BadRequestException('Booking time must be in the future');
    return this.auditService.transaction(async (manager) => {
      const request = await manager.findOne(TestRequest, {
        where: { request_id: dto.requestId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!request || request.center_id !== centerId)
        throw new NotFoundException('Test request not found');
      if (request.status !== 'arranged')
        throw new ConflictException(
          'The coordinator must arrange the accepted test first',
        );
      const test = await manager.findOne(DiagnosticTest, {
        where: { testId: dto.testId, centerId, isActive: true },
        lock: { mode: 'pessimistic_read' },
      });
      if (!test)
        throw new NotFoundException('Active diagnostic test not found');
      const existing = await manager.findOneBy(DiagnosticBooking, {
        requestId: dto.requestId,
      });
      if (existing && existing.status !== 'cancelled')
        throw new ConflictException('This request already has a booking');
      const booking =
        existing ??
        manager.create(DiagnosticBooking, {
          centerId,
          requestId: dto.requestId,
        });
      Object.assign(booking, {
        testId: dto.testId,
        scheduledAt: new Date(dto.scheduledAt),
        status: 'scheduled',
      });
      return manager.save(booking);
    });
  }

  async listBookings(centerId: string, page: PaginationDto) {
    const [data, total] = await this.bookingRepo.findAndCount({
      where: { centerId },
      order: { scheduledAt: 'DESC', bookingId: 'ASC' },
      skip: (page.page - 1) * page.limit,
      take: page.limit,
    });
    return {
      data,
      total,
      page: page.page,
      limit: page.limit,
      totalPages: Math.ceil(total / page.limit),
    };
  }

  async getBooking(centerId: string, bookingId: string) {
    const booking = await this.bookingRepo.findOneBy({ centerId, bookingId });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  async updateBooking(
    centerId: string,
    bookingId: string,
    dto: UpdateBookingDto,
  ) {
    if (!Object.keys(dto).length)
      throw new BadRequestException('Provide a booking field to update');
    return this.auditService.transaction(async (manager) => {
      const initial = await this.getBooking(centerId, bookingId);
      const request = await manager.findOne(TestRequest, {
        where: { request_id: initial.requestId },
        lock: { mode: 'pessimistic_write' },
      });
      const booking = await manager.findOne(DiagnosticBooking, {
        where: { centerId, bookingId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking || !request || request.center_id !== centerId)
        throw new NotFoundException('Booking not found');
      if (
        request.status !== 'arranged' ||
        !['scheduled', 'in_progress'].includes(booking.status)
      )
        throw new ConflictException('This booking can no longer be changed');
      if (dto.scheduledAt) {
        if (
          booking.status !== 'scheduled' ||
          new Date(dto.scheduledAt).getTime() <= Date.now()
        )
          throw new ConflictException(
            'Only a scheduled booking can be moved to a future time',
          );
        booking.scheduledAt = new Date(dto.scheduledAt);
      }
      if (dto.status) booking.status = dto.status;
      return manager.save(booking);
    });
  }

  async submitReport(
    centerId: string,
    requestId: number,
    dto: SubmitReportDto,
  ) {
    return this.coordinatorService.submitReport(centerId, requestId, dto);
  }

  async listReports(centerId: string, page: PaginationDto) {
    const [data, total] = await this.reportRepo.findAndCount({
      where: { testRequest: { center_id: centerId } },
      order: { updatedAt: 'DESC', reportId: 'ASC' },
      skip: (page.page - 1) * page.limit,
      take: page.limit,
    });
    return {
      data,
      total,
      page: page.page,
      limit: page.limit,
      totalPages: Math.ceil(total / page.limit),
    };
  }

  async getReport(centerId: string, reportId: string) {
    const report = await this.reportRepo.findOne({
      where: { reportId, testRequest: { center_id: centerId } },
    });
    if (!report) throw new NotFoundException('Diagnostic report not found');
    return report;
  }
}
