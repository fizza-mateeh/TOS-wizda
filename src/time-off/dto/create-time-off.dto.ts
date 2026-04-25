import {
  IsDateString,
  IsDefined,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Max,
} from 'class-validator';

export class CreateTimeOffDto {
  @IsDefined()
  @IsString()
  @Length(1, 64)
  employeeId!: string;

  @IsDefined()
  @IsDateString()
  startDate!: string;

  @IsDefined()
  @IsDateString()
  endDate!: string;

  @IsDefined()
  @IsNumber()
  @IsPositive()
  @Max(365)
  days!: number;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  reason?: string;

  /**
   * Optional client-supplied idempotency key. If provided, repeated
   * submissions with the same key return the original request without
   * creating duplicates.
   */
  @IsOptional()
  @IsString()
  @Length(1, 128)
  requestKey?: string;
}
