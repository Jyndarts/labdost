// Applies all migrations as the table owner. Usage: npm run migrate  (or with DB_URL for another database)
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import path from 'node:path';

export async function runMigrations(url: string) {
  const pool = new Pool({ connectionString: url });
  await migrate(drizzle(pool), { migrationsFolder: path.resolve(__dirname, '../../db/migrations') });
  await pool.end();
}

if (require.main === module) {
  const url = process.env.DB_URL ?? process.env.OWNER_DATABASE_URL!;
  runMigrations(url).then(() => console.log('Migrations applied')).catch((e) => { console.error(e); process.exit(1); });
}
