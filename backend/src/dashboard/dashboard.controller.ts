import { Controller, Get, Req } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import type { AuthRequest } from '../auth/auth.types.js';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('doctor/me')
  @Roles('DOCTOR')
  forDoctor(@Req() req: AuthRequest) {
    return this.service.forDoctor(req.user!.id);
  }

  @Get('admin')
  @Roles('ADMIN')
  forAdmin() {
    return this.service.forAdmin();
  }
}
