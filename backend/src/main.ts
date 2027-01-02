import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import { AppModule } from './app.module.js';
import { ApiErrorFilter } from './shared/api-error.filter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Allow base64 image/PDF uploads (payment receipts, profile/clinic photos, doctor documents)
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  app.useGlobalFilters(new ApiErrorFilter());
  app.enableShutdownHooks();

  const rawOrigins = process.env.CORS_ORIGIN ??
    'http://localhost:8080,http://127.0.0.1:8080,http://localhost:8081,http://127.0.0.1:8081';
  const origins = rawOrigins.split(',').map((o) => o.trim()).filter(Boolean);

  app.enableCors({
    origin: origins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}
void bootstrap();
