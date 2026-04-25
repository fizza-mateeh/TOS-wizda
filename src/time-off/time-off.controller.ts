import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { TimeOffService } from './time-off.service';
import { CreateTimeOffDto } from './dto/create-time-off.dto';
import { ApproveTimeOffDto } from './dto/approve-time-off.dto';
import { RejectTimeOffDto } from './dto/reject-time-off.dto';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor';

@Controller('time-off')
@UseInterceptors(IdempotencyInterceptor)
export class TimeOffController {
  constructor(private readonly service: TimeOffService) {}

  @Post('request')
  async request(@Body() dto: CreateTimeOffDto) {
    return this.service.create(dto);
  }

  @Post('approve')
  async approve(@Body() dto: ApproveTimeOffDto) {
    return this.service.approve(dto);
  }

  @Post('reject')
  async reject(@Body() dto: RejectTimeOffDto) {
    return this.service.reject(dto);
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Get('employee/:employeeId')
  async listByEmployee(@Param('employeeId') employeeId: string) {
    return this.service.listByEmployee(employeeId);
  }
}
