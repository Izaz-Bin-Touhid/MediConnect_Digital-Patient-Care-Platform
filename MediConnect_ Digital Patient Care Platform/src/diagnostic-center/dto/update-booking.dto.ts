import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional } from 'class-validator';
export class UpdateBookingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
  @ApiPropertyOptional({ enum: ['in_progress', 'cancelled'] })
  @IsOptional()
  @IsIn(['in_progress', 'cancelled'])
  status?: 'in_progress' | 'cancelled';
}
