import { Controller, Get, Param } from '@nestjs/common';
import { BalancesService } from './balances.service';

@Controller('balances')
export class BalancesController {
  constructor(private readonly service: BalancesService) {}

  @Get(':employeeId')
  async get(@Param('employeeId') employeeId: string) {
    return this.service.getBalance(employeeId);
  }
}
