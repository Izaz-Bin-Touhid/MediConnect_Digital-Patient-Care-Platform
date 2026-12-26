import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
export class CreateCenterDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,10}$/)
  centerId: string;
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  centerName: string;
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email: string;
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(25)
  phone: string;
  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(250)
  location: string;
}
