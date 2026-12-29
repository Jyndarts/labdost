import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { Db } from './db/client';
import { AdminModule } from './admin/admin.module';

export async function createAdminApp(db: Db) {
  const app = await NestFactory.create(AdminModule.with(db), { logger: ['error', 'warn'] });
  app.use(cookieParser());
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  return app;
}
