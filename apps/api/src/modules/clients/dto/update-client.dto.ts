import { IsEmail, IsOptional, IsString, MinLength, ValidateIf } from 'class-validator';

export class UpdateClientDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Client name must be at least 2 characters long' })
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(7, { message: 'Phone number must be at least 7 characters long' })
  phone?: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== '')
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  address?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  companyName?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  notes?: string | null;
}
