import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import type { AuthRequest } from '../auth/auth.types.js';
import { DoctorProfileService } from './doctor-profile.service.js';

@Controller('doctors/me')
@Roles('DOCTOR')
export class DoctorProfileController {
  constructor(private readonly service: DoctorProfileService) {}

  @Get('profile')
  getMyProfile(@Req() req: AuthRequest) {
    return this.service.getMyProfile(req.user!.id);
  }

  @Patch('profile')
  updateMyProfile(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.updateMyProfile(req.user!.id, body);
  }
}
