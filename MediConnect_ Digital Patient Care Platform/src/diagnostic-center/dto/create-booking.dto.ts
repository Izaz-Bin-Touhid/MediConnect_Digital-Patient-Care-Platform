import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsInt, IsUUID, Min } from 'class-validator';
export class CreateBookingDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  requestId: number;
  @ApiProperty()
  @IsUUID()
  testId: string;
  @ApiProperty({ example: '2027-01-10T09:00:00+06:00' })
  @IsDateString()
  scheduledAt: string;
}
