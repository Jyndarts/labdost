// Entry point of the SUPERADMIN app. Separate program, separate port, separate database login.
import path from 'node:path';
import { config } from './config';
import { createDb } from './db/client';
import { createAdminApp } from './admin-app';

async function main() {
  const { db } = createDb(config.adminDatabaseUrl());
  // Screens: the admin build of apps/web (npm run build:admin -w apps/web).
  const app = await createAdminApp(db, { webDist: process.env.ADMIN_WEB_DIST ?? path.resolve(__dirname, '../../web/dist-admin') });
  await app.listen(config.adminPort(), '127.0.0.1'); // only reachable from this machine / the tunnel
  console.log(`Superadmin on http://127.0.0.1:${config.adminPort()}`);
}
main();
