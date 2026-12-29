// Entry point of the LAB app: serves /api and (if built) the web app.
import { config } from './config';
import { createDb } from './db/client';
import { createLabApp } from './lab-app';

async function main() {
  const { db } = createDb(config.appDatabaseUrl()); // logs in as labdost_app: never the admin login
  const app = await createLabApp(db, { webDist: config.webDist() });
  await app.listen(config.port(), '0.0.0.0');
  console.log(`Lab app on port ${config.port()} (labs from ${config.labFrom()}${config.demoMode() ? ', DEMO MODE' : ''})`);
}
main();
