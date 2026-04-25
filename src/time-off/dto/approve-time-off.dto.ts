import { IsString, Length } from 'class-validator';

export class ApproveTimeOffDto {
  @IsString()
  @Length(1, 64)
  requestId!: string;

  @IsString()
  @Length(1, 64)
  approverId!: string;
}
