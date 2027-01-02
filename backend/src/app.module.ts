import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './shared/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { GeocodingModule } from './geocoding/geocoding.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { DoctorProfileModule } from './doctor-profile/doctor-profile.module.js';
import { DoctorRequestsModule } from './doctor-requests/doctor-requests.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DoctorsModule } from './doctors/doctors.module.js';
import { SpecialtiesModule } from './specialties/specialties.module.js';
import { QuestionsModule } from './questions/questions.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    UsersModule,
    GeocodingModule,
    NotificationsModule,
    DoctorProfileModule,
    DoctorRequestsModule,
    AdminModule,
    AppointmentsModule,
    DashboardModule,
    DoctorsModule,
    SpecialtiesModule,
    QuestionsModule,
    ReviewsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
