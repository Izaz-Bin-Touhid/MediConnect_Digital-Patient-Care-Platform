import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dtos/pagination.dto.js';

const CASE_STATUSES = ['draft', 'submitted', 'ADVICE_GIVEN', 'closed'];

export class ListCasesDto extends PaginationDto {
  @ApiPropertyOptional({ enum: CASE_STATUSES })
  @IsOptional()
  @IsIn(CASE_STATUSES)
  status?: string;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: 'true: cases without a coordinator; false: cases with one',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  unassigned?: 'true' | 'false';
}
