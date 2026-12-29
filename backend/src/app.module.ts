import { DatabaseModule } from './shared/database.module.js';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DoctorsModule } from './doctors/doctors.module.js';

import { SpecialtiesModule } from './specialties/specialties.module.js';
import { QuestionsModule } from './questions/questions.module.js';

import { ReviewsModule } from './reviews/reviews.module.js';

@Module({
  imports: [DatabaseModule, DoctorsModule, SpecialtiesModule, QuestionsModule, ReviewsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}