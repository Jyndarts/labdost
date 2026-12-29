// Creates the two limited database logins the apps use, on a hosted database (Neon, DigitalOcean...).
// Run ONCE, from your PC, before the first migration. Safe to run again (it only resets the passwords).
//
//   OWNER_DATABASE_URL=<owner connection string>  APP_DB_PASSWORD=...  ADMIN_DB_PASSWORD=...  npm run db:roles -w apps/api
//
// labdost_app   = the lab website (limited by row-level security to one lab at a time)
// labdost_admin = the superadmin app (runs only on your PC)
import pg from 'pg';

const url = process.env.OWNER_DATABASE_URL;
const pw = { labdost_app: process.env.APP_DB_PASSWORD, labdost_admin: process.env.ADMIN_DB_PASSWORD };
if (!url || !pw.labdost_app || !pw.labdost_admin || Object.values(pw).some((p) => p.length < 20)) {
  console.error('Set OWNER_DATABASE_URL, APP_DB_PASSWORD and ADMIN_DB_PASSWORD (passwords: 20+ random characters).');
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
const db = (await client.query('select current_database() as d')).rows[0].d;
for (const [role, password] of Object.entries(pw)) {
  const exists = (await client.query('select 1 from pg_roles where rolname = $1', [role])).rowCount;
  // Role names are fixed constants above; the password goes through format(%L) so it is safely quoted.
  const { rows } = await client.query(`select format(${exists ? "'ALTER ROLE %I WITH LOGIN PASSWORD %L'" : "'CREATE ROLE %I WITH LOGIN PASSWORD %L'"}, $1::text, $2::text) as q`, [role, password]);
  await client.query(rows[0].q);
  await client.query(`GRANT CONNECT ON DATABASE "${db}" TO ${role}`);
  console.log(`${exists ? 'Updated' : 'Created'} login: ${role}`);
}
await client.end();
console.log('Done. Next: npm run migrate -w apps/api');
