import { AccountLoginDto } from './dtos/account-login.dto.js';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { AuthService } from './auth.service.js';
import { RegistrationDto } from './dtos/registration.dto.js';
import { LoginDto } from './dtos/login.dto.js';
import { ChangePasswordDto } from './dtos/change-password.dto.js';
import { JwtGuards } from '../common/guards/jwtGuards.js';
import {
  ApiBody,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiBody({
    type: RegistrationDto,
    description:
      'Presentation sample. Replace any ACTUAL_ ID placeholders with values returned by previous steps.',
    examples: {
      step1: {
        summary: 'Patient registration',
        value: {
          patientId: 'P9C42',
          fullName: 'Nusrat Akter',
          email: 'nusrat.9c42.demo@example.com',
          phone: '01794214563',
          password: 'Patient@9C42',
        },
      },
    },
  })
  @Post('registration')
  @ApiOperation({ summary: 'Register a patient account' })
  @ApiResponse({ status: 201, description: 'Patient registered successfully' })
  @ApiResponse({ status: 400, description: 'Invalid registration body' })
  @ApiResponse({ status: 409, description: 'Patient ID or email already exists' })
  async registration(@Body() patient: RegistrationDto) {
    const registeredPatient = await this.authService.registration(patient);

    return {
      patientId: registeredPatient.patientId,
      fullName: registeredPatient.fullName,
      email: registeredPatient.email,
      phone: registeredPatient.phone,
      role: registeredPatient.role,
    };
  }

  @ApiBody({
    type: LoginDto,
    description:
      'Presentation sample. Replace any ACTUAL_ ID placeholders with values returned by previous steps.',
    examples: {
      step1: {
        summary: 'Patient login',
        value: {
          patientId: 'P9C42',
          password: 'Patient@9C42',
        },
      },
    },
  })
  @HttpCode(200)
  @Post('login')
  @ApiOperation({ summary: 'Log in as a patient and receive a JWT' })
  @ApiResponse({
    status: 200,
    description: 'Login response containing the JWT access token',
    schema: {
      type: 'object',
      required: ['success', 'message', 'data', 'meta'],
      properties: {
        success: { type: 'boolean', example: true },
        message: {
          type: 'string',
          example: 'Request completed successfully',
        },
        data: { type: 'string', description: 'JWT access token' },
        meta: { type: 'object', nullable: true, example: null },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Invalid patient ID or password' })
  async login(@Body() loginDto: LoginDto, @Ip() ip: string): Promise<string> {
    return await this.authService.limitedLogin('patient', loginDto.patientId, ip, () =>
      this.authService.login(loginDto),
    );
  }

  @UseGuards(JwtGuards, RolesGuard)
  @Roles('patient')
  @Patch('change-password')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Change the logged-in patient password' })
  @ApiResponse({ status: 200, description: 'Password changed successfully' })
  @ApiResponse({ status: 400, description: 'Old password is incorrect or body is invalid' })
  @ApiResponse({ status: 401, description: 'Missing or invalid JWT' })
  @ApiResponse({ status: 403, description: 'Patient role required' })
  async changePassword(@Req() req: any, @Body() passwords: ChangePasswordDto) {
    return await this.authService.changePassword(req.user.id, passwords);
  }

  @ApiBody({
    type: AccountLoginDto,
    description:
      'Presentation sample. Replace any ACTUAL_ ID placeholders with values returned by previous steps.',
    examples: {
      step1: {
        summary: 'Doctor login',
        value: {
          email: 'samira.9c42.demo@example.com',
          password: 'Doctor@9C42',
        },
      },
    },
  })
  @HttpCode(200)
  @Post('doctor/login')
  @ApiOperation({ summary: 'Log in as a doctor' })
  async doctorLogin(@Body() dto: AccountLoginDto, @Ip() ip: string) {
    return await this.authService.limitedLogin('doctor', dto.email, ip, () =>
      this.authService.doctorLogin(dto),
    );
  }

  @ApiBody({
    type: AccountLoginDto,
    description:
      'Presentation sample. Replace any ACTUAL_ ID placeholders with values returned by previous steps.',
    examples: {
      step1: {
        summary: 'Admin login',
        value: {
          email: 'admin@gmail.com',
          password: '123456',
        },
      },
    },
  })
  @HttpCode(200)
  @Post('admin/login')
  @ApiOperation({ summary: 'Log in as an admin' })
  async adminLogin(@Body() dto: AccountLoginDto, @Ip() ip: string) {
    return await this.authService.limitedLogin('admin', dto.email, ip, () =>
      this.authService.adminLogin(dto),
    );
  }

  @Get('me')
  @UseGuards(JwtGuards)
  @ApiBearerAuth('JWT')
  getProfile(@Req() req: any) {
    return req.user;
  }

  @ApiBody({
    type: AccountLoginDto,
    description:
      'Presentation sample. Replace any ACTUAL_ ID placeholders with values returned by previous steps.',
    examples: {
      step1: {
        summary: 'Coordinator login',
        value: {
          email: 'rafiq.9c42.demo@example.com',
          password: 'Coord@9C42',
        },
      },
    },
  })
  @HttpCode(200)
  @Post('coordinator/login')
  @ApiOperation({ summary: 'Log in as a coordinator' })
  async coordinatorLogin(@Body() dto: AccountLoginDto, @Ip() ip: string) {
    return await this.authService.limitedLogin('coordinator', dto.email, ip, () =>
      this.authService.coordinatorLogin(dto),
    );
  }

  @ApiBody({
    type: AccountLoginDto,
    description:
      'Presentation sample. Replace any ACTUAL_ ID placeholders with values returned by previous steps. Use the actual credentials of the selected Diagnostic Center.',
    examples: {
      step1: {
        summary: 'Diagnostic Center login',
        value: {
          email: 'ACTUAL_CENTER_EMAIL',
          password: 'ACTUAL_CENTER_PASSWORD',
        },
      },
    },
  })
  @HttpCode(200)
  @Post('diagnostic-center/login')
  @ApiOperation({ summary: 'Log in as a diagnostic center' })
  async diagnosticLogin(@Body() dto: AccountLoginDto, @Ip() ip: string) {
    return await this.authService.limitedLogin('diagnostic_center', dto.email, ip, () =>
      this.authService.diagnosticLogin(dto),
    );
  }

  @Post('coordinator/logout')
  @UseGuards(JwtGuards, RolesGuard)
  @Roles('coordinator')
  @HttpCode(200)
  @ApiBearerAuth('JWT')
  async coordinatorLogout(@Req() req: any) {
    return await this.authService.coordinatorLogout(req.user.id);
  }

  @Patch('coordinator/change-password')
  @UseGuards(JwtGuards, RolesGuard)
  @Roles('coordinator')
  @ApiBearerAuth('JWT')
  async changeCoordinatorPassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    return await this.authService.changeCoordinatorPassword(req.user.id, dto);
  }

}
