import { Module } from '@nestjs/common';
import { SpecialtiesController } from './specialties.controller.js';
import { SpecialtiesService } from './specialties.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Module({ controllers: [SpecialtiesController], providers: [SpecialtiesService, DemoGuard] })
export class SpecialtiesModule {}
