// Creates the Starter plan (if missing) and a ready-to-try DEMO lab with fake staff.
// Safe to run twice: it skips what already exists.
// Usage: npm run seed:demo            (password from DEMO_PASSWORD, or a default)
// SAMPLE DATA ONLY: never put real patients in the demo lab.
import { eq } from 'drizzle-orm';
import { config } from '../config';
import { createDb } from './client';
import { paymentReceipts, plans, quotaAccounts, tenants, userBranches, users } from './schema';
import { hashPassword } from '../common/tokens';
import { setupNewLab } from '../domain/lab-setup';
import { purchaseTerm } from '../domain/quota';

const SLUG = process.env.DEMO_SLUG ?? 'demo';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'labdost-demo-2026';
const FAKE_STAFF = [
  { name: 'Ayesha (Reception)', email: 'reception@demo.labdost.online', role: 'Receptionist' },
  { name: 'Bilal (Technician)', email: 'tech@demo.labdost.online', role: 'Technician' },
  { name: 'Dr. Sana (Pathologist)', email: 'pathologist@demo.labdost.online', role: 'Pathologist' },
];

async function main() {
  const { db, pool } = createDb(config.adminDatabaseUrl());
  const actor = { type: 'system' as const };

  await db.transaction(async (tx) => {
    // 1. Starter plan: the decided headline price. Limits are a starting point; edit them in the superadmin.
    let [starter] = await tx.select().from(plans).where(eq(plans.name, 'Starter'));
    if (!starter) {
      [starter] = await tx.insert(plans).values({
        name: 'Starter', monthlyPricePaisa: 150_000, invoicesPerMonth: 350, branchLimit: 2, userLimit: 5,
        topupPricePaisa: 500, topupPackSize: 50, minMonths: 1, maxMonths: 12, discounts: {}, visibility: 'public',
      }).returning();
      console.log('Created plan: Starter (PKR 1,500 / 350 invoices / month)');
    }

    // 2. The demo lab, built by the same code as a real sign-up.
    const [existing] = await tx.select().from(tenants).where(eq(tenants.slug, SLUG));
    if (existing) { console.log(`Demo lab "${SLUG}" already exists: nothing changed.`); return; }

    const [t] = await tx.insert(tenants).values({ slug: SLUG, name: 'Demo Diagnostic Lab', phone: '03000000000', city: 'Sample City' }).returning();
    await tx.insert(quotaAccounts).values({ tenantId: t.id }); // the empty invoice wallet (sign-up's SQL function does this too)
    const passwordHash = await hashPassword(PASSWORD);
    const { main, roles: labRoles } = await setupNewLab(tx, t.id, {
      labName: 'Demo Diagnostic Lab', slug: SLUG, phone: '03000000000',
      ownerName: 'Demo Owner', ownerEmail: 'owner@demo.labdost.online', passwordHash,
    });

    // 3. Fake staff, one per starter role.
    for (const s of FAKE_STAFF) {
      const role = labRoles.find((r) => r.name === s.role)!;
      const [u] = await tx.insert(users).values({ tenantId: t.id, name: s.name, email: s.email, passwordHash, roleId: role.id }).returning();
      await tx.insert(userBranches).values({ tenantId: t.id, userId: u.id, branchId: main.id });
    }

    // 4. One complimentary month (recorded as amount 0, so revenue reports stay honest).
    const [r] = await tx.insert(paymentReceipts).values({
      tenantId: t.id, kind: 'subscription', planId: starter.id, months: 1, amountPaisa: 0, method: 'complimentary',
      status: 'verified', reviewedAt: new Date(), note: 'Demo lab',
    }).returning();
    await purchaseTerm(tx, t.id, starter.id, 1, actor, { receiptId: r.id, reason: 'Demo lab' });

    console.log(`\nDemo lab ready  (SAMPLE DATA ONLY)`);
    console.log(`  Address:  ${config.labFrom() === 'header' ? `/l/${SLUG}` : `${SLUG}.${config.baseDomain()}`}`);
    console.log(`  Logins:   owner@demo.labdost.online, ${FAKE_STAFF.map((s) => s.email).join(', ')}`);
    console.log(`  Password: ${PASSWORD}  (same for all)`);
  });
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
