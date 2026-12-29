import { Module } from '@nestjs/common';
import { QuestionsController } from './questions.controller.js';
import { QuestionsService } from './questions.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Module({ controllers: [QuestionsController], providers: [QuestionsService, DemoGuard] })
export class QuestionsModule {}
