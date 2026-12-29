import { CanActivate, ForbiddenException, Injectable } from '@nestjs/common';

@Injectable()
export class DemoGuard implements CanActivate {
  canActivate() {
    if (process.env.ENABLE_DEMO_API !== 'true' || process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Demo API disabled until authentication is connected');
    }
    return true;
  }
}
