// Local development database WITHOUT Docker (Docker needs the Windows hypervisor).
// Runs PostgreSQL from node_modules; its data folder is apps/api/.pgdata (on D:).
// Usage: node scripts/local-db.mjs   (keep it running; Ctrl+C stops the database)
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '..', '.pgdata');
const firstRun = !existsSync(path.join(dataDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'labdost_owner',
  password: 'owner_dev_pw',
  port: 5433,
  persistent: true,
  onLog: () => {},
});

if (firstRun) await pg.initialise();
await pg.start();

if (firstRun) {
  await pg.createDatabase('labdost');
  const client = pg.getPgClient('labdost');
  await client.connect();
  // Same roles as production (see db/docker-init/01-roles.sql), minus the CREATE DATABASE line.
  const sql = readFileSync(path.resolve(here, '..', 'db', 'docker-init', '01-roles.sql'), 'utf8')
    .split('\n').filter((l) => !l.startsWith('CREATE DATABASE')).join('\n');
  await client.query(sql);
  await client.end();
  await pg.createDatabase('labdost_test');
  console.log('Local database created in', dataDir);
}
console.log('PostgreSQL running on 127.0.0.1:5433 (Ctrl+C to stop)');

const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
