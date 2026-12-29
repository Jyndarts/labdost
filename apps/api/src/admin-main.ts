// Entry point of the SUPERADMIN app. Separate program, separate port, separate database login.
import { config } from './config';
import { createDb } from './db/client';
import { createAdminApp } from './admin-app';

async function main() {
  const { db } = createDb(config.adminDatabaseUrl());
  const app = await createAdminApp(db);
  await app.listen(config.adminPort(), '127.0.0.1'); // only reachable from this machine / the tunnel
  console.log(`Superadmin API on http://127.0.0.1:${config.adminPort()}`);
}
main();
