import { PartialType } from '@nestjs/swagger';
import { CreateDiagnosticTestDto } from './create-diagnostic-test.dto.js';
export class UpdateDiagnosticTestDto extends PartialType(
  CreateDiagnosticTestDto,
) {}
