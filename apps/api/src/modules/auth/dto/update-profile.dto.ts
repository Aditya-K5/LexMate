import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Full name must be at least 2 characters long' })
  @MaxLength(80, { message: 'Full name must not exceed 80 characters' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_000_000, { message: 'Avatar payload is too large' })
  avatarUrl?: string | null;
}
