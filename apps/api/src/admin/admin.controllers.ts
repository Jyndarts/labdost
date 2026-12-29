/**
 * The SUPERADMIN app (only you). A separate program with a separate database login
 * (labdost_admin). In production it sits behind Cloudflare Access as an extra login wall.
 * Every change needs a reason and is written to the lab's history log.
 */
import {
  BadRequestException, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, Inject,
  Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Delete, Query, Res, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, desc, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { DB, Db } from '../db/client';
import {
  paymentReceipts, planAccess, plans, platformAdmins, platformSessions, quotaAccounts, quotaLedger, subscriptions, tenants,
} from '../db/schema';
import { audit } from '../common/audit';
import { Req, Zod } from '../common/http';
import { burnPasswordTime, checkPassword, checkTotp, hashToken, newToken } from '../common/tokens';
import { addTopup, adjust, expireIfLapsed, extendTerm, purchaseTerm } from '../domain/quota';

const COOKIE = 'asid';
const AdminPublic = () => SetMetadata('adminPublic', true);
type AdminReq = Request & { admin?: { id: string; email: string } };

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(DB) private db: Db, private reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AdminReq>();
    if (req.method !== 'GET' && req.headers['x-labdost'] !== '1') throw new ForbiddenException('MISSING_CSRF_HEADER');
    if (this.reflector.getAllAndOverride<boolean>('adminPublic', [ctx.getHandler(), ctx.getClass()])) return true;
    const token = req.cookies?.[COOKIE];
    if (!token) throw new UnauthorizedException();
    const [row] = await this.db.select({ id: platformAdmins.id, email: platformAdmins.email })
      .from(platformSessions).innerJoin(platformAdmins, eq(platformAdmins.id, platformSessions.adminId))
      .where(and(eq(platformSessions.tokenHash, hashToken(token)), isNull(platformSessions.revokedAt), gt(platformSessions.expiresAt, new Date())));
    if (!row) throw new UnauthorizedException();
    req.admin = row;
    return true;
  }
}

/** Turns domain errors ("NO_ACTIVE_TERM") into a 400 with that code. */
async function domain<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    const m = (e as Error).message;
    if (/^[A-Z_]+$/.test(m)) throw new BadRequestException(m);
    throw e;
  }
}
const reason = z.string().trim().min(3).max(500);

// ---------------------------------------------------------------- login
const loginBody = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1), code: z.string().regex(/^\d{6}$/) });

@Controller('admin/auth')
export class AdminAuthController {
  constructor(@Inject(DB) private db: Db) {}

  /** Password AND a 2-step code, always. */
  @AdminPublic() @Post('login') @HttpCode(200)
  async login(@Body(new Zod(loginBody)) b: z.infer<typeof loginBody>, @Res({ passthrough: true }) res: Response) {
    const [a] = await this.db.select().from(platformAdmins).where(eq(platformAdmins.email, b.email));
    const ok = a ? (await checkPassword(a.passwordHash, b.password)) && checkTotp(a.totpSecret, b.code) : (await burnPasswordTime(b.password), false);
    if (!a || !ok) throw new UnauthorizedException('INVALID_LOGIN');
    const token = newToken();
    await this.db.insert(platformSessions).values({ adminId: a.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 8 * 3_600_000) });
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.isProd(), path: '/', maxAge: 8 * 3_600_000 });
    return { ok: true };
  }

  @Get('me') me(@Req('admin') admin: { id: string; email: string }) { return admin; }

  @Post('logout') @HttpCode(200)
  async logout(@Req() req: AdminReq, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[COOKIE];
    if (token) await this.db.update(platformSessions).set({ revokedAt: new Date() }).where(eq(platformSessions.tokenHash, hashToken(token)));
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }
}

// ---------------------------------------------------------------- plans
const planBody = z.object({
  name: z.string().trim().min(2).max(60),
  monthlyPricePaisa: z.number().int().min(0),
  invoicesPerMonth: z.number().int().min(1),
  branchLimit: z.number().int().min(1),
  userLimit: z.number().int().min(1),
  topupPricePaisa: z.number().int().min(0),
  topupPackSize: z.number().int().min(1).default(50),
  minMonths: z.number().int().min(1).max(12).default(1),
  maxMonths: z.number().int().min(1).max(12).default(12),
  discounts: z.record(z.string().regex(/^(1[0-2]|[1-9])$/), z.number().min(0).max(90)).default({}),
  visibility: z.enum(['public', 'private', 'retired']).default('public'),
});

@Controller('admin/plans')
export class AdminPlansController {
  constructor(@Inject(DB) private db: Db) {}

  @Get() list() { return this.db.select().from(plans).orderBy(plans.monthlyPricePaisa); }

  @Post() create(@Body(new Zod(planBody)) b: z.infer<typeof planBody>) {
    return this.db.insert(plans).values(b).returning().then((r) => r[0]);
  }

  /** Editing a plan affects only NEW purchases: existing terms keep their snapshot. Plans are retired, never deleted. */
  @Patch(':id') async update(@Param('id', ParseUUIDPipe) id: string, @Body(new Zod(planBody.partial())) b: Partial<z.infer<typeof planBody>>) {
    const [p] = await this.db.update(plans).set({ ...b, updatedAt: new Date() }).where(eq(plans.id, id)).returning();
    if (!p) throw new NotFoundException();
    return p;
  }

  /** Labs that can see this (private) plan. */
  @Get(':id/access') access(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.select({ tenantId: tenants.id, name: tenants.name, slug: tenants.slug })
      .from(planAccess).innerJoin(tenants, eq(tenants.id, planAccess.tenantId)).where(eq(planAccess.planId, id)).orderBy(tenants.name);
  }

  /** Lock a private plan to a lab. */
  @Post(':id/access/:tenantId') async grant(@Param('id', ParseUUIDPipe) id: string, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req('admin') admin: { id: string }) {
    await this.db.transaction(async (tx) => {
      await tx.insert(planAccess).values({ planId: id, tenantId }).onConflictDoNothing();
      await audit(tx, tenantId, { type: 'platform_admin', id: admin.id }, 'plan.access_granted', { data: { planId: id } });
    });
    return { ok: true };
  }

  @Delete(':id/access/:tenantId') async revoke(@Param('id', ParseUUIDPipe) id: string, @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req('admin') admin: { id: string }) {
    await this.db.transaction(async (tx) => {
      await tx.delete(planAccess).where(and(eq(planAccess.planId, id), eq(planAccess.tenantId, tenantId)));
      await audit(tx, tenantId, { type: 'platform_admin', id: admin.id }, 'plan.access_revoked', { data: { planId: id } });
    });
    return { ok: true };
  }
}

// ---------------------------------------------------------------- labs, receipts, adjustments
const compBody = z.object({ planId: z.string().uuid(), months: z.number().int(), reason });
const adjustBody = z.object({ kind: z.enum(['grant', 'restore', 'correction']), amount: z.number().int().min(1).max(100000), reason });
const extendBody = z.object({ days: z.number().int().min(1).max(90), reason });
const rejectBody = z.object({ note: reason });

@Controller('admin')
export class AdminLabsController {
  constructor(@Inject(DB) private db: Db) {}

  @Get('tenants') listLabs() {
    return this.db.select({
      id: tenants.id, slug: tenants.slug, name: tenants.name, status: tenants.status, phone: tenants.phone,
      balance: quotaAccounts.balance, poolExpiresAt: quotaAccounts.expiresAt, createdAt: tenants.createdAt,
    }).from(tenants).leftJoin(quotaAccounts, eq(quotaAccounts.tenantId, tenants.id)).orderBy(desc(tenants.createdAt));
  }

  @Get('tenants/:id') async lab(@Param('id', ParseUUIDPipe) id: string) {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.id, id));
    if (!t) throw new NotFoundException();
    const [acc] = await this.db.select().from(quotaAccounts).where(eq(quotaAccounts.tenantId, id));
    const terms = await this.db.select().from(subscriptions).where(eq(subscriptions.tenantId, id)).orderBy(desc(subscriptions.startsAt));
    const ledger = await this.db.select().from(quotaLedger).where(eq(quotaLedger.tenantId, id)).orderBy(desc(quotaLedger.id)).limit(200);
    const receipts = await this.db.select().from(paymentReceipts).where(eq(paymentReceipts.tenantId, id)).orderBy(desc(paymentReceipts.createdAt));
    return { lab: t, balance: acc?.balance ?? 0, poolExpiresAt: acc?.expiresAt, terms, ledger, receipts };
  }

  @Get('receipts') receipts(@Query('status') status: 'submitted' | 'verified' | 'rejected' = 'submitted') {
    return this.db.select({
      id: paymentReceipts.id, tenantId: paymentReceipts.tenantId, kind: paymentReceipts.kind, months: paymentReceipts.months,
      packs: paymentReceipts.packs, amountPaisa: paymentReceipts.amountPaisa, method: paymentReceipts.method,
      reference: paymentReceipts.reference, status: paymentReceipts.status, note: paymentReceipts.note,
      createdAt: paymentReceipts.createdAt, labName: tenants.name, labSlug: tenants.slug, planName: plans.name,
    }).from(paymentReceipts)
      .innerJoin(tenants, eq(tenants.id, paymentReceipts.tenantId))
      .leftJoin(plans, eq(plans.id, paymentReceipts.planId))
      .where(eq(paymentReceipts.status, status)).orderBy(desc(paymentReceipts.createdAt)).limit(200);
  }

  /** "Yes, the money arrived": activates the plan or top-up. */
  @Post('receipts/:id/verify') @HttpCode(200)
  verify(@Param('id', ParseUUIDPipe) id: string, @Req('admin') admin: { id: string }) {
    const actor = { type: 'platform_admin' as const, id: admin.id };
    return domain(() => this.db.transaction(async (tx) => {
      const [r] = await tx.select().from(paymentReceipts).where(eq(paymentReceipts.id, id)).for('update');
      if (!r) throw new NotFoundException();
      if (r.status !== 'submitted') throw new BadRequestException('ALREADY_REVIEWED');
      const result = r.kind === 'subscription'
        ? await purchaseTerm(tx, r.tenantId, r.planId!, r.months!, actor, { receiptId: r.id })
        : await addTopup(tx, r.tenantId, r.packs!, actor, { receiptId: r.id });
      await tx.update(paymentReceipts).set({ status: 'verified', reviewedBy: admin.id, reviewedAt: new Date() }).where(eq(paymentReceipts.id, id));
      return result;
    }));
  }

  @Post('receipts/:id/reject') @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Req('admin') admin: { id: string }, @Body(new Zod(rejectBody)) b: z.infer<typeof rejectBody>) {
    return this.db.transaction(async (tx) => {
      const [r] = await tx.update(paymentReceipts).set({ status: 'rejected', reviewedBy: admin.id, reviewedAt: new Date(), note: b.note })
        .where(and(eq(paymentReceipts.id, id), eq(paymentReceipts.status, 'submitted'))).returning();
      if (!r) throw new BadRequestException('NOT_PENDING');
      await audit(tx, r.tenantId, { type: 'platform_admin', id: admin.id }, 'receipt.rejected', { reason: b.note, entityId: id });
      return { ok: true };
    });
  }

  /**
   * Free months given by us. Recorded as method 'complimentary' with amount 0, NOT as "paid",
   * so revenue reports stay true while the lab still gets a normal term and invoices.
   */
  @Post('tenants/:id/complimentary') @HttpCode(200)
  comp(@Param('id', ParseUUIDPipe) tenantId: string, @Req('admin') admin: { id: string }, @Body(new Zod(compBody)) b: z.infer<typeof compBody>) {
    const actor = { type: 'platform_admin' as const, id: admin.id };
    return domain(() => this.db.transaction(async (tx) => {
      const [r] = await tx.insert(paymentReceipts).values({
        tenantId, kind: 'subscription', planId: b.planId, months: b.months, amountPaisa: 0, method: 'complimentary',
        status: 'verified', reviewedBy: admin.id, reviewedAt: new Date(), note: b.reason,
      }).returning();
      return purchaseTerm(tx, tenantId, b.planId, b.months, actor, { receiptId: r.id, reason: b.reason });
    }));
  }

  @Post('tenants/:id/adjust') @HttpCode(200)
  adjust(@Param('id', ParseUUIDPipe) tenantId: string, @Req('admin') admin: { id: string }, @Body(new Zod(adjustBody)) b: z.infer<typeof adjustBody>) {
    return domain(() => this.db.transaction((tx) => adjust(tx, tenantId, b.kind, b.amount, b.reason, { type: 'platform_admin', id: admin.id })));
  }

  @Post('tenants/:id/extend') @HttpCode(200)
  extend(@Param('id', ParseUUIDPipe) tenantId: string, @Req('admin') admin: { id: string }, @Body(new Zod(extendBody)) b: z.infer<typeof extendBody>) {
    return domain(() => this.db.transaction((tx) => extendTerm(tx, tenantId, b.days, b.reason, { type: 'platform_admin', id: admin.id })));
  }

  /** Daily job (scheduled later): expire leftovers of terms that ended without renewal. */
  @Post('jobs/expire') @HttpCode(200)
  async expireJob() {
    const due = await this.db.select({ id: quotaAccounts.tenantId }).from(quotaAccounts)
      .where(and(lte(quotaAccounts.expiresAt, new Date()), gt(quotaAccounts.balance, 0)));
    let total = 0;
    for (const d of due) total += await this.db.transaction((tx) => expireIfLapsed(tx, d.id, { type: 'system' }));
    return { labs: due.length, invoicesExpired: total };
  }
}
