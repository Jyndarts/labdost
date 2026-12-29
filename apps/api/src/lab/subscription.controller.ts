/** The lab's Subscription page: plan, invoice pool, ledger, and "I have paid" receipts. */
import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Post } from '@nestjs/common';
import { and, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { DB, Db, inTenant } from '../db/client';
import { paymentReceipts, plans, quotaAccounts, quotaLedger, subscriptions, tenants } from '../db/schema';
import { audit } from '../common/audit';
import { Req, Zod } from '../common/http';
import { termPrice, topupPrice } from '../domain/pricing';
import { currentTerm } from '../domain/quota';
import { Auth, Lab, Perm } from './guards';

const method = z.enum(['bank', 'jazzcash', 'easypaisa']); // 'complimentary' only the superadmin can use
const receiptBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('subscription'), planId: z.string().uuid(), months: z.number().int(), method, reference: z.string().trim().min(3).max(100) }),
  z.object({ kind: z.literal('topup'), packs: z.number().int(), method, reference: z.string().trim().min(3).max(100) }),
]);

@Controller('subscription')
export class SubscriptionController {
  constructor(@Inject(DB) private db: Db) {}

  @Get() @Perm('subscription.manage')
  overview(@Req('lab') lab: Lab) {
    return inTenant(this.db, lab.id, async (tx) => {
      const now = new Date();
      const [t] = await tx.select({ status: tenants.status }).from(tenants);
      const [acc] = await tx.select().from(quotaAccounts);
      const current = await currentTerm(tx, lab.id, now);
      const upcoming = await tx.select().from(subscriptions)
        .where(and(eq(subscriptions.status, 'active'), gt(subscriptions.startsAt, now))).orderBy(subscriptions.startsAt);
      // Row-level security already hides private plans this lab isn't listed for.
      const available = await tx.select().from(plans).orderBy(plans.monthlyPricePaisa);
      const ledger = await tx.select().from(quotaLedger).orderBy(desc(quotaLedger.id)).limit(100);
      const receipts = await tx.select().from(paymentReceipts).orderBy(desc(paymentReceipts.createdAt)).limit(20);
      return { status: t.status, balance: acc?.balance ?? 0, poolExpiresAt: acc?.expiresAt, current, upcoming, plans: available, ledger, receipts };
    });
  }

  /** The lab reports a payment. The price is worked out HERE, never taken from the browser. */
  @Post('receipts') @Perm('subscription.manage')
  submit(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(receiptBody)) b: z.infer<typeof receiptBody>) {
    return inTenant(this.db, lab.id, async (tx) => {
      let amountPaisa: number;
      if (b.kind === 'subscription') {
        const [plan] = await tx.select().from(plans).where(eq(plans.id, b.planId));
        if (!plan || plan.visibility === 'retired') throw new NotFoundException('PLAN_NOT_AVAILABLE');
        try { amountPaisa = termPrice(plan, b.months).pricePaisa; } catch { throw new BadRequestException('INVALID_MONTHS'); }
      } else {
        const term = await currentTerm(tx, lab.id);
        if (!term) throw new BadRequestException('NO_ACTIVE_PLAN');
        try { amountPaisa = topupPrice(term.plan, b.packs).pricePaisa; } catch { throw new BadRequestException('INVALID_PACKS'); }
      }
      const [r] = await tx.insert(paymentReceipts).values({
        tenantId: lab.id, kind: b.kind, planId: b.kind === 'subscription' ? b.planId : null,
        months: b.kind === 'subscription' ? b.months : null, packs: b.kind === 'topup' ? b.packs : null,
        amountPaisa, method: b.method, reference: b.reference, submittedBy: auth.userId,
      }).returning();
      await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'receipt.submitted', { entity: 'receipt', entityId: r.id, data: b });
      return r;
    });
  }
}
