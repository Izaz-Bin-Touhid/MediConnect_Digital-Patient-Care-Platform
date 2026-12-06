import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateCenterDto } from './create-center.dto.js';
export class UpdateCenterDto extends PartialType(
  OmitType(CreateCenterDto, ['centerId', 'password'] as const),
) {}
