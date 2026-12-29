// DEV ONLY: drops and recreates the local databases (all local data is lost).
import pg from 'pg';
const c = new pg.Client({ connectionString: 'postgres://labdost_owner:owner_dev_pw@127.0.0.1:5433/postgres' });
await c.connect();
for (const db of ['labdost', 'labdost_test']) {
  await c.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
  await c.query(`CREATE DATABASE ${db}`);
}
await c.end();
console.log('Local databases recreated');
