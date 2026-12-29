import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { Db } from './db/client';
import { LabModule } from './lab/lab.module';

export async function createLabApp(db: Db, opts: { webDist?: string } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(LabModule.with(db), { logger: ['error', 'warn'] });
  app.useBodyParser('json', { limit: '600kb' }); // room for a logo (max 300 KB, sent as base64 text)
  app.use(cookieParser());
  app.disable('x-powered-by');
  app.setGlobalPrefix('api'); // all server endpoints live under /api; everything else is the web app

  // Serve the built web app from the SAME address, so login cookies are first-party
  // (no cross-site cookie or CORS problems). Unknown paths get index.html (the web app routes them).
  // Behind Render's / Caddy's proxy: trust ONE hop so req.ip is the visitor, not the proxy (and can't be spoofed further).
  app.set('trust proxy', 1);

  const webDist = opts.webDist ? path.resolve(opts.webDist) : undefined; // sendFile needs an absolute path
  if (webDist && existsSync(path.join(webDist, 'index.html'))) {
    app.useStaticAssets(webDist, { index: false, maxAge: '1h' });
    const index = path.join(webDist, 'index.html');
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) return res.sendFile(index);
      next();
    });
  }
  return app;
}
