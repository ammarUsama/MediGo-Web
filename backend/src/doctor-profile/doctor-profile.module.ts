import { Module } from '@nestjs/common';
import { GeocodingModule } from '../geocoding/geocoding.module.js';
import { DoctorProfileController } from './doctor-profile.controller.js';
import { DoctorProfileService } from './doctor-profile.service.js';

@Module({
  imports: [GeocodingModule],
  controllers: [DoctorProfileController],
  providers: [DoctorProfileService],
})
export class DoctorProfileModule {}
