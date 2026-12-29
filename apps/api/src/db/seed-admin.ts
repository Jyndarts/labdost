// Creates the first superadmin and prints the 2-step login QR link ONCE.
// Usage: npm run seed:admin -- you@example.com "Your Name" "a-long-password"
import { config } from '../config';
import { createDb } from './client';
import { platformAdmins } from './schema';
import { hashPassword, newTotpSecret, totpUri } from '../common/tokens';

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password || password.length < 12) {
    console.error('Usage: npm run seed:admin -- <email> "<name>" "<password, 12+ chars>"');
    process.exit(1);
  }
  const { db, pool } = createDb(config.adminDatabaseUrl());
  const secret = newTotpSecret();
  await db.insert(platformAdmins).values({ email: email.toLowerCase(), name, passwordHash: await hashPassword(password), totpSecret: secret });
  console.log('Superadmin created. Add this to your authenticator app (shown once):');
  console.log(totpUri(secret, email, 'Labdost Admin'));
  await pool.end();
}
main();
