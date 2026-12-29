import { Module } from '@nestjs/common';

import { DoctorsController } from './doctors.controller.js';
import { DoctorsService } from './doctors.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Module({
  controllers: [DoctorsController],
  providers: [DoctorsService, DemoGuard]
})
export class DoctorsModule {}
