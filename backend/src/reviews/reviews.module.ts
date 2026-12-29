import { Module } from '@nestjs/common';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Module({ controllers: [ReviewsController], providers: [ReviewsService, DemoGuard] })
export class ReviewsModule {}
