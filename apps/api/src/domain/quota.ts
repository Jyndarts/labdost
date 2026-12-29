/**
 * Subscription terms and the invoice pool (doc 02 §5). Used by the SUPERADMIN app only:
 * the lab app can read these tables but never write them.
 *
 * Rules:
 *  - Paying adds invoices to the pool immediately (a ledger line).
 *  - Same plan again (renewal) or a cheaper plan (downgrade): the new term starts when
 *    the current one ends. Unused invoices carry over because the pool simply doesn't expire.
 *  - A dearer plan (upgrade): starts now; the old term closes; unused invoices carry over.
 *  - Term ends with no renewal: leftovers expire (an 'expired' line).
 */
import { and, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { Tx } from '../db/client';
import { PlanSnapshot, plans, quotaAccounts, quotaLedger, subscriptions, tenants } from '../db/schema';
import { Actor, audit } from '../common/audit';
import { addMonths, termPrice, topupPrice } from './pricing';

type Kind = (typeof quotaLedger.$inferInsert)['kind'];

async function lockAccount(tx: Tx, tenantId: string) {
  const [acc] = await tx.select().from(quotaAccounts).where(eq(quotaAccounts.tenantId, tenantId)).for('update');
  if (!acc) throw new Error('NO_QUOTA_ACCOUNT');
  return acc;
}

async function addLine(tx: Tx, tenantId: string, kind: Kind, delta: number, actor: Actor,
  opts: { subscriptionId?: string; reason?: string; refId?: string; newExpiry?: Date | null } = {}) {
  const [acc] = await tx.update(quotaAccounts)
    .set({
      balance: sql`${quotaAccounts.balance} + ${delta}`,
      ...(opts.newExpiry !== undefined ? { expiresAt: opts.newExpiry } : {}),
    })
    .where(eq(quotaAccounts.tenantId, tenantId)).returning();
  await tx.insert(quotaLedger).values({
    tenantId, kind, delta, balanceAfter: acc.balance, subscriptionId: opts.subscriptionId,
    reason: opts.reason, refId: opts.refId, actorType: actor.type, actorId: actor.id ?? null,
  });
  return acc;
}

/** The term in force right now, if any. */
export async function currentTerm(tx: Tx, tenantId: string, now = new Date()) {
  const [s] = await tx.select().from(subscriptions).where(and(
    eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, 'active'),
    lte(subscriptions.startsAt, now), gt(subscriptions.endsAt, now),
  )).orderBy(desc(subscriptions.startsAt)).limit(1);
  return s;
}

/** Latest end date among all live (current or waiting) terms. */
async function latestEnd(tx: Tx, tenantId: string, now: Date) {
  const [r] = await tx.select({ end: sql<Date | null>`max(${subscriptions.endsAt})` }).from(subscriptions)
    .where(and(eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, 'active'), gt(subscriptions.endsAt, now)));
  return r?.end ? new Date(r.end) : null;
}

/** Expire leftovers if the pool's end date has passed. Returns invoices expired. */
export async function expireIfLapsed(tx: Tx, tenantId: string, actor: Actor, now = new Date()) {
  const acc = await lockAccount(tx, tenantId);
  if (!acc.expiresAt || acc.expiresAt > now || acc.balance <= 0) return 0;
  await addLine(tx, tenantId, 'expired', -acc.balance, actor, { reason: 'Term ended without renewal' });
  await tx.update(tenants).set({ status: 'expired' }).where(eq(tenants.id, tenantId));
  await audit(tx, tenantId, actor, 'quota.expired', { data: { invoices: acc.balance } });
  return acc.balance;
}

/** Buy (or be given) a plan for N months. */
export async function purchaseTerm(tx: Tx, tenantId: string, planId: string, months: number, actor: Actor,
  opts: { receiptId?: string; reason?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const [plan] = await tx.select().from(plans).where(eq(plans.id, planId));
  if (!plan || plan.visibility === 'retired') throw new Error('PLAN_NOT_AVAILABLE');
  const price = termPrice(plan, months);

  await expireIfLapsed(tx, tenantId, actor, now); // lapsed leftovers don't carry over
  const cur = await currentTerm(tx, tenantId, now);

  let startsAt = now;
  let change: 'new' | 'renewal' | 'downgrade' | 'upgrade' = 'new';
  if (cur) {
    if (cur.planId === plan.id) change = 'renewal';
    else if (plan.monthlyPricePaisa < cur.plan.monthlyPricePaisa) change = 'downgrade';
    else change = 'upgrade';

    if (change === 'upgrade') {
      // Close the current term (and any waiting renewals): their invoices are already in the pool.
      await tx.update(subscriptions).set({ status: 'replaced', endsAt: now }).where(and(
        eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, 'active'), gt(subscriptions.endsAt, now)));
    } else {
      startsAt = (await latestEnd(tx, tenantId, now)) ?? now;
    }
  }
  const endsAt = addMonths(startsAt, months);
  const snapshot: PlanSnapshot = {
    name: plan.name, monthlyPricePaisa: plan.monthlyPricePaisa, invoicesPerMonth: plan.invoicesPerMonth,
    branchLimit: plan.branchLimit, userLimit: plan.userLimit,
    topupPricePaisa: plan.topupPricePaisa, topupPackSize: plan.topupPackSize,
  };
  const [sub] = await tx.insert(subscriptions).values({
    tenantId, planId: plan.id, plan: snapshot, months, pricePaisa: price.pricePaisa, startsAt, endsAt, status: 'active',
  }).returning();

  const acc = await lockAccount(tx, tenantId);
  const newExpiry = acc.expiresAt && acc.expiresAt > endsAt ? acc.expiresAt : endsAt;
  await addLine(tx, tenantId, 'purchase', price.invoices, actor, {
    subscriptionId: sub.id, refId: opts.receiptId, reason: opts.reason, newExpiry,
  });
  await tx.update(tenants).set({ status: 'active' }).where(eq(tenants.id, tenantId));
  await audit(tx, tenantId, actor, 'subscription.purchased', {
    entity: 'subscription', entityId: sub.id, reason: opts.reason,
    data: { plan: plan.name, months, change, pricePaisa: price.pricePaisa, invoices: price.invoices },
  });
  return { subscription: sub, change };
}

export async function addTopup(tx: Tx, tenantId: string, packs: number, actor: Actor, opts: { receiptId?: string; now?: Date } = {}) {
  const cur = await currentTerm(tx, tenantId, opts.now);
  if (!cur) throw new Error('NO_ACTIVE_TERM');
  const t = topupPrice(cur.plan, packs);
  await lockAccount(tx, tenantId);
  await addLine(tx, tenantId, 'topup', t.invoices, actor, { subscriptionId: cur.id, refId: opts.receiptId });
  await audit(tx, tenantId, actor, 'quota.topup', { data: { packs, invoices: t.invoices, pricePaisa: t.pricePaisa } });
  return t;
}

/** Superadmin manual adjustment. A reason is always required. */
export async function adjust(tx: Tx, tenantId: string, kind: 'grant' | 'restore' | 'correction', amount: number,
  reason: string, actor: Actor) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('INVALID_AMOUNT');
  if (!reason.trim()) throw new Error('REASON_REQUIRED');
  const delta = kind === 'correction' ? -amount : amount;
  await lockAccount(tx, tenantId);
  const acc = await addLine(tx, tenantId, kind, delta, actor, { reason });
  await audit(tx, tenantId, actor, `quota.${kind}`, { reason, data: { delta } });
  return acc;
}

/** Superadmin: push the current term's end date (and the pool's expiry) by N days. */
export async function extendTerm(tx: Tx, tenantId: string, days: number, reason: string, actor: Actor, now = new Date()) {
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('INVALID_DAYS');
  if (!reason.trim()) throw new Error('REASON_REQUIRED');
  const end = await latestEnd(tx, tenantId, now);
  if (!end) throw new Error('NO_ACTIVE_TERM');
  const [last] = await tx.select().from(subscriptions).where(and(
    eq(subscriptions.tenantId, tenantId), eq(subscriptions.status, 'active'), eq(subscriptions.endsAt, end)));
  const newEnd = new Date(end.getTime() + days * 86_400_000);
  await tx.update(subscriptions).set({ endsAt: newEnd }).where(eq(subscriptions.id, last.id));
  await tx.update(quotaAccounts).set({ expiresAt: newEnd }).where(eq(quotaAccounts.tenantId, tenantId));
  await audit(tx, tenantId, actor, 'subscription.extended', { reason, data: { days, newEnd } });
  return newEnd;
}
