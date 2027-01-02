import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { Public } from './public.decorator.js';
import type { AuthRequest } from './auth.types.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() body: unknown, @Req() req: AuthRequest) {
    return this.authService.register(body, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: unknown, @Req() req: AuthRequest) {
    return this.authService.login(body, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() body: unknown, @Req() req: AuthRequest) {
    return this.authService.refresh(body, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Req() req: AuthRequest) {
    return this.authService.logout(req.user!.id, req.sessionId);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  logoutAll(@Req() req: AuthRequest) {
    return this.authService.logoutAll(req.user!.id);
  }

  @Get('me')
  me(@Req() req: AuthRequest) {
    return req.user;
  }

  @Get('sessions')
  sessions(@Req() req: AuthRequest) {
    return this.authService.listSessions(req.user!.id);
  }
}
