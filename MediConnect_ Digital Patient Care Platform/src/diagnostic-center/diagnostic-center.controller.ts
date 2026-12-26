import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DiagnosticCenterService } from './diagnostic-center.service.js';
import { CreateCenterDto } from './dto/create-center.dto.js';
import { UpdateCenterDto } from './dto/update-center.dto.js';
import { ReviewCenterDto } from './dto/review-center.dto.js';
import { CreateDiagnosticTestDto } from './dto/create-diagnostic-test.dto.js';
import { UpdateDiagnosticTestDto } from './dto/update-diagnostic-test.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';
import { SubmitReportDto } from './dto/submit-report.dto.js';
import { ChangePasswordDto } from '../auth/dtos/change-password.dto.js';
import { PaginationDto } from '../common/dtos/pagination.dto.js';
import { JwtGuards } from '../common/guards/jwtGuards.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthActor } from '../auth/auth.types.js';

@ApiTags('Diagnostic Center Registration')
@Controller('diagnostic-center')
export class DiagnosticCenterRegistrationController {
  constructor(private readonly diagnosticService: DiagnosticCenterService) {}
  @Post()
  register(@Body() dto: CreateCenterDto) {
    return this.diagnosticService.register(dto);
  }
}

@ApiTags('Diagnostic Center')
@ApiBearerAuth()
@UseGuards(JwtGuards, RolesGuard)
@Roles('diagnostic_center')
@Controller('diagnostic-center')
export class DiagnosticCenterController {
  constructor(private readonly diagnosticService: DiagnosticCenterService) {}
  @Get('me')
  getProfile(@CurrentUser() actor: AuthActor) {
    return this.diagnosticService.getProfile(actor.sub);
  }
  @Patch('me')
  updateProfile(@CurrentUser() actor: AuthActor, @Body() dto: UpdateCenterDto) {
    return this.diagnosticService.updateProfile(actor.sub, dto);
  }
  @Patch('me/password')
  changePassword(
    @CurrentUser() actor: AuthActor,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.diagnosticService.changePassword(actor.sub, dto);
  }
  @Post('tests')
  createTest(
    @CurrentUser() actor: AuthActor,
    @Body() dto: CreateDiagnosticTestDto,
  ) {
    return this.diagnosticService.createTest(actor.sub, dto);
  }
  @Get('tests')
  listTests(@CurrentUser() actor: AuthActor, @Query() page: PaginationDto) {
    return this.diagnosticService.listTests(actor.sub, page, true);
  }
  @Patch('tests/:testId')
  updateTest(
    @CurrentUser() actor: AuthActor,
    @Param('testId', ParseUUIDPipe) testId: string,
    @Body() dto: UpdateDiagnosticTestDto,
  ) {
    return this.diagnosticService.updateTest(actor.sub, testId, dto);
  }
  @Get('test-requests')
  listRequests(@CurrentUser() actor: AuthActor, @Query() page: PaginationDto) {
    return this.diagnosticService.listRequests(actor.sub, page);
  }
  @Get('test-requests/:requestId')
  getRequest(
    @CurrentUser() actor: AuthActor,
    @Param('requestId', ParseIntPipe) requestId: number,
  ) {
    return this.diagnosticService.getRequest(actor.sub, requestId);
  }
  @Post('bookings')
  createBooking(
    @CurrentUser() actor: AuthActor,
    @Body() dto: CreateBookingDto,
  ) {
    return this.diagnosticService.createBooking(actor.sub, dto);
  }
  @Get('bookings')
  listBookings(@CurrentUser() actor: AuthActor, @Query() page: PaginationDto) {
    return this.diagnosticService.listBookings(actor.sub, page);
  }
  @Get('bookings/:bookingId')
  getBooking(
    @CurrentUser() actor: AuthActor,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ) {
    return this.diagnosticService.getBooking(actor.sub, bookingId);
  }
  @Patch('bookings/:bookingId')
  updateBooking(
    @CurrentUser() actor: AuthActor,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: UpdateBookingDto,
  ) {
    return this.diagnosticService.updateBooking(actor.sub, bookingId, dto);
  }
  @Post('test-requests/:requestId/report')
  submitReport(
    @CurrentUser() actor: AuthActor,
    @Param('requestId', ParseIntPipe) requestId: number,
    @Body() dto: SubmitReportDto,
  ) {
    return this.diagnosticService.submitReport(actor.sub, requestId, dto);
  }
  @Get('reports')
  listReports(@CurrentUser() actor: AuthActor, @Query() page: PaginationDto) {
    return this.diagnosticService.listReports(actor.sub, page);
  }
  @Get('reports/:reportId')
  getReport(
    @CurrentUser() actor: AuthActor,
    @Param('reportId', ParseUUIDPipe) reportId: string,
  ) {
    return this.diagnosticService.getReport(actor.sub, reportId);
  }
}

@ApiTags('Diagnostic Center Administration')
@ApiBearerAuth()
@UseGuards(JwtGuards, RolesGuard)
@Roles('ADMIN')
@Controller('admins/diagnostic-centers')
export class AdminDiagnosticCentersController {
  constructor(private readonly diagnosticService: DiagnosticCenterService) {}
  @Get()
  listCenters(@Query() page: PaginationDto) {
    return this.diagnosticService.listCenters(page, true);
  }
  @Patch(':centerId/verification')
  reviewCenter(
    @Param('centerId') centerId: string,
    @Body() dto: ReviewCenterDto,
  ) {
    return this.diagnosticService.reviewCenter(centerId, dto.status);
  }
}

@ApiTags('Diagnostic Center Directory')
@ApiBearerAuth()
@UseGuards(JwtGuards, RolesGuard)
@Roles('patient', 'coordinator', 'DOCTOR', 'ADMIN', 'diagnostic_center')
@Controller('diagnostic-centers')
export class DiagnosticCenterDirectoryController {
  constructor(private readonly diagnosticService: DiagnosticCenterService) {}
  @Get()
  listCenters(@Query() page: PaginationDto) {
    return this.diagnosticService.listCenters(page);
  }
  @Get(':centerId/tests')
  listTests(@Param('centerId') centerId: string, @Query() page: PaginationDto) {
    return this.diagnosticService.listTests(centerId, page);
  }
}
