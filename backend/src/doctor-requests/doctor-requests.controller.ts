import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth.types.js';
import { DoctorRequestsService } from './doctor-requests.service.js';

@Controller('doctor-requests')
export class DoctorRequestsController {
  constructor(private readonly service: DoctorRequestsService) {}

  @Post()
  submit(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.submit(req.user!, body);
  }

  @Get('me')
  mine(@Req() req: AuthRequest) {
    return this.service.findLatestForUser(req.user!.id);
  }
}
