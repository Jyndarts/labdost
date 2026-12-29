import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Db } from './db/client';
import { AdminModule } from './admin/admin.module';

/** The superadmin server. Same layout as the lab server: endpoints under /api, its own screens everywhere else. */
export async function createAdminApp(db: Db, opts: { webDist?: string } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AdminModule.with(db), { logger: ['error', 'warn'] });
  app.use(cookieParser());
  app.disable('x-powered-by');
  app.setGlobalPrefix('api');

  const webDist = opts.webDist ? path.resolve(opts.webDist) : undefined;
  if (webDist && existsSync(path.join(webDist, 'admin.html'))) {
    app.useStaticAssets(webDist, { index: false, maxAge: '1h' });
    const page = path.join(webDist, 'admin.html');
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) return res.sendFile(page);
      next();
    });
  }
  return app;
}
