import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ApiErrorFilter } from './shared/api-error.filter.js';
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new ApiErrorFilter());
  app.enableShutdownHooks();
  let demo = process.env.ENABLE_DEMO_API === 'true';
  if (demo && process.env.NODE_ENV === 'production') throw new Error('Demo API cannot run in production');
  if (demo) app.enableCors({ origin: ['http://localhost:8080', 'http://127.0.0.1:8080', 'http://localhost:8081', 'http://127.0.0.1:8081'], methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'] });
  await app.listen(Number(process.env.PORT ?? 3000), demo ? '127.0.0.1' : '0.0.0.0');
}
void bootstrap();
