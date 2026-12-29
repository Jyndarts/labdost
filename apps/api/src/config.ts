import 'dotenv/config';
import path from 'node:path';
import dotenv from 'dotenv';
// Also read the repo-root .env when started from apps/api.
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export const config = {
  appDatabaseUrl: () => need('APP_DATABASE_URL'),
  adminDatabaseUrl: () => need('ADMIN_DATABASE_URL'),
  baseDomain: () => process.env.BASE_DOMAIN ?? 'localhost',
  appPort: () => Number(process.env.APP_PORT ?? 3000),
  adminPort: () => Number(process.env.ADMIN_PORT ?? 3001),
  isProd: () => process.env.NODE_ENV === 'production',
  /**
   * How the lab app knows which lab a request is for:
   *  'subdomain' (production): carelab.labdost.online
   *  'header'    (free demo hosting, no wildcard domains): the web app sends X-Lab: carelab
   * Either way the DATABASE keeps labs apart; this only picks which lab to open.
   */
  labFrom: (): 'subdomain' | 'header' => (process.env.LAB_FROM === 'header' ? 'header' : 'subdomain'),
  /** Demo/trial environment: shows a "sample data only" banner. */
  demoMode: () => process.env.DEMO_MODE === 'true',
  /** Folder with the built web app (apps/web/dist) to serve from the same address. */
  webDist: () => process.env.WEB_DIST,
  /** Render and most hosts give the port in PORT. */
  port: () => Number(process.env.PORT ?? process.env.APP_PORT ?? 3000),
};
