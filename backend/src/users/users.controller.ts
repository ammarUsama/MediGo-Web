import { Body, Controller, Delete, Get, Patch, Req } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth.types.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  me(@Req() req: AuthRequest) {
    return this.usersService.getById(req.user!.id);
  }

  @Patch('me')
  updateMe(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.usersService.updateSelf(req.user!.id, body);
  }

  @Patch('me/preferences')
  updatePreferences(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.usersService.updatePreferences(req.user!.id, body);
  }

  @Delete('me')
  deleteMe(@Req() req: AuthRequest) {
    return this.usersService.deleteAccountSafely(req.user!.id);
  }
}
