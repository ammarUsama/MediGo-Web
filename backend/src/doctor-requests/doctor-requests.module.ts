import { Module } from '@nestjs/common';
import { DoctorRequestsController } from './doctor-requests.controller.js';
import { DoctorRequestsService } from './doctor-requests.service.js';

@Module({
  controllers: [DoctorRequestsController],
  providers: [DoctorRequestsService],
})
export class DoctorRequestsModule {}
