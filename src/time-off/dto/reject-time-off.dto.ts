import { IsOptional, IsString, Length } from 'class-validator';

export class RejectTimeOffDto {
  @IsString()
  @Length(1, 64)
  requestId!: string;

  @IsString()
  @Length(1, 64)
  approverId!: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  reason?: string;
}
