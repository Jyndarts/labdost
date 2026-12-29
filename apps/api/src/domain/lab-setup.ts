import type { Tx } from '../db/client';
import { branches, roles, userBranches, users } from '../db/schema';
import { audit } from '../common/audit';
import { STARTER_ROLES } from './permissions';

/**
 * Everything a brand-new lab gets: main branch, starter roles, owner login.
 * One place, used by public sign-up AND the demo seed, so a demo lab is built exactly like a real one.
 * The tenant row must already exist, and the transaction must be allowed to write this tenant's rows.
 */
export async function setupNewLab(tx: Tx, tenantId: string, b: {
  labName: string; slug: string; phone: string; ownerName: string; ownerEmail: string; passwordHash: string;
}) {
  const [main] = await tx.insert(branches).values({ tenantId, name: b.labName, code: 'MAIN', isMain: true }).returning();
  const created = await tx.insert(roles)
    .values(STARTER_ROLES.map((r) => ({ tenantId, name: r.name, permissions: r.permissions, isSystem: true })))
    .returning();
  const ownerRole = created.find((r) => r.name === 'Owner')!;
  const [owner] = await tx.insert(users).values({
    tenantId, email: b.ownerEmail, name: b.ownerName, phone: b.phone, passwordHash: b.passwordHash, roleId: ownerRole.id, isOwner: true,
  }).returning();
  await tx.insert(userBranches).values({ tenantId, userId: owner.id, branchId: main.id });
  await audit(tx, tenantId, { type: 'user', id: owner.id }, 'lab.signed_up', { data: { slug: b.slug } });
  return { main, roles: created, owner };
}
