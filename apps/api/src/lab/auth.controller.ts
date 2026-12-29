import { Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Post, Res, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { DB, Db, inTenant } from '../db/client';
import { branches, quotaAccounts, roles, sessions, tenants, userBranches, users } from '../db/schema';
import { currentTerm } from '../domain/quota';
import { audit } from '../common/audit';
import { Req, Zod, pgCode, pgMessage } from '../common/http';
import {
  burnPasswordTime, checkPassword, checkTotp, hashPassword, hashToken, newToken, newTotpSecret, totpUri,
} from '../common/tokens';
import { PERMISSIONS } from '../domain/permissions';
import { setupNewLab } from '../domain/lab-setup';
import { AllowMfaPending, Auth, Lab, Public, SESSION_COOKIE } from './guards';

const SESSION_HOURS = 12;
const MAX_DEVICES = 2;

const signupBody = z.object({
  labName: z.string().trim().min(2).max(100),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])$/),
  phone: z.string().trim().min(10).max(20),
  city: z.string().trim().max(60).optional(),
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: z.string().trim().toLowerCase().email(),
  password: z.string().min(10).max(200),
});
const loginBody = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });
const codeBody = z.object({ code: z.string().trim().regex(/^\d{6}$/) });

@Controller()
export class AuthController {
  constructor(@Inject(DB) private db: Db) {}

  /** Settings the web app needs before login. */
  @Public() @Get('public/config')
  publicConfig() {
    return { demoMode: config.demoMode(), labFrom: config.labFrom(), baseDomain: config.baseDomain() };
  }

  /** The lab's name and status for its branded login page (nothing private). */
  @Public() @Get('public/lab')
  publicLab(@Req('lab') lab: Lab | undefined) {
    if (!lab) throw new NotFoundException('LAB_NOT_FOUND');
    return { name: lab.name, slug: lab.slug };
  }

  /** The permission catalog, for the roles screen. */
  @Get('permissions')
  permissions() {
    return Object.entries(PERMISSIONS).map(([key, label]) => ({ key, label }));
  }

  /** Lab sign-up (on the main site). The lab starts as "pending payment" (no free trial). */
  @Public() @Post('public/signup')
  async signup(@Body(new Zod(signupBody)) b: z.infer<typeof signupBody>) {
    const passwordHash = await hashPassword(b.password);
    try {
      return await this.db.transaction(async (tx) => {
        const r = await tx.execute<{ id: string }>(
          sql`select app_signup_lab(${b.slug}, ${b.labName}, ${b.phone}, ${b.city ?? null}) as id`);
        const tenantId = r.rows[0].id;
        await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
        await setupNewLab(tx, tenantId, { ...b, passwordHash });
        const url = config.labFrom() === 'header' ? `/l/${b.slug}` : `https://${b.slug}.${config.baseDomain()}`;
        return { slug: b.slug, url, status: 'pending_payment' };
      });
    } catch (e) {
      if (pgCode(e) === '23505') throw new ConflictException('SLUG_TAKEN');
      if (/RESERVED_SLUG|INVALID_SLUG/.test(pgMessage(e))) throw new BadRequestException('SLUG_NOT_ALLOWED');
      throw e;
    }
  }

  @Public() @Post('auth/login') @HttpCode(200)
  async login(@Req('lab') lab: Lab | undefined, @Req('headers') headers: Record<string, string>,
    @Body(new Zod(loginBody)) b: z.infer<typeof loginBody>, @Res({ passthrough: true }) res: Response) {
    if (!lab) throw new UnauthorizedException();
    const result = await inTenant(this.db, lab.id, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.email, b.email));
      const ok = u ? await checkPassword(u.passwordHash, b.password) : (await burnPasswordTime(b.password), false);
      if (!u || !ok || !u.active) {
        await audit(tx, lab.id, { type: 'system' }, 'auth.login_failed', { data: { email: b.email } });
        return null;
      }
      // Device limit: keep at most 2 live sessions; the oldest is logged out.
      const live = await tx.select({ id: sessions.id }).from(sessions)
        .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()), eq(sessions.mfaPending, false)))
        .orderBy(asc(sessions.lastSeenAt));
      for (const s of live.slice(0, Math.max(0, live.length - (MAX_DEVICES - 1)))) {
        await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, s.id));
      }
      const token = newToken();
      await tx.insert(sessions).values({
        tenantId: lab.id, userId: u.id, tokenHash: hashToken(token), mfaPending: u.totpEnabled,
        userAgent: headers['user-agent']?.slice(0, 300),
        expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
      });
      await audit(tx, lab.id, { type: 'user', id: u.id }, 'auth.login');
      return { token, mfaRequired: u.totpEnabled };
    });
    if (!result) throw new UnauthorizedException('INVALID_LOGIN');
    res.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true, sameSite: 'lax', secure: config.isProd(), path: '/', maxAge: SESSION_HOURS * 3_600_000,
    });
    return { mfaRequired: result.mfaRequired };
  }

  /** Second step for users with 2-step login turned on. */
  @AllowMfaPending() @Post('auth/mfa') @HttpCode(200)
  async mfa(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(codeBody)) b: z.infer<typeof codeBody>) {
    // Return instead of throwing inside the transaction, so the failed attempt stays in the log.
    const ok = await inTenant(this.db, lab.id, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, auth.userId));
      if (!u.totpSecret || !checkTotp(u.totpSecret, b.code)) {
        await audit(tx, lab.id, { type: 'user', id: u.id }, 'auth.mfa_failed');
        return false;
      }
      await tx.update(sessions).set({ mfaPending: false }).where(eq(sessions.id, auth.sessionId));
      return true;
    });
    if (!ok) throw new UnauthorizedException('INVALID_CODE');
    return { ok: true };
  }

  @AllowMfaPending() @Post('auth/logout') @HttpCode(200)
  async logout(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Res({ passthrough: true }) res: Response) {
    await inTenant(this.db, lab.id, (tx) =>
      tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, auth.sessionId)));
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  async me(@Req('lab') lab: Lab, @Req('auth') auth: Auth) {
    return inTenant(this.db, lab.id, async (tx) => {
      const [t] = await tx.select().from(tenants).where(eq(tenants.id, lab.id));
      const [role] = await tx.select().from(roles).where(eq(roles.id, auth.roleId));
      const myBranches = await tx.select({ id: branches.id, name: branches.name, code: branches.code })
        .from(userBranches).innerJoin(branches, eq(branches.id, userBranches.branchId))
        .where(eq(userBranches.userId, auth.userId));
      // Plan summary for the renewal/quota banner every staff member sees (no money details).
      const term = await currentTerm(tx, lab.id);
      const [acc] = await tx.select().from(quotaAccounts);
      const plan = {
        endsAt: acc?.expiresAt ?? null,
        balance: acc?.balance ?? 0,
        termInvoices: term ? term.plan.invoicesPerMonth * term.months : 0,
        termMonths: term?.months ?? 0,
      };
      return {
        plan,
        lab: { name: t.name, slug: t.slug, status: t.status },
        user: { id: auth.userId, name: auth.name, isOwner: auth.isOwner },
        role: role.name, permissions: [...auth.permissions], branches: myBranches,
      };
    });
  }

  /** Turn on 2-step login: step 1 returns a QR link for the authenticator app. */
  @Post('auth/2fa/setup') @HttpCode(200)
  async setup2fa(@Req('lab') lab: Lab, @Req('auth') auth: Auth) {
    return inTenant(this.db, lab.id, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, auth.userId));
      if (u.totpEnabled) throw new ConflictException('ALREADY_ENABLED');
      const secret = newTotpSecret();
      await tx.update(users).set({ totpSecret: secret }).where(eq(users.id, u.id));
      return { otpauthUrl: totpUri(secret, `${u.email} (${lab.slug})`) };
    });
  }

  /** Step 2: prove the app works by typing one code. */
  @Post('auth/2fa/enable') @HttpCode(200)
  async enable2fa(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(codeBody)) b: z.infer<typeof codeBody>) {
    return inTenant(this.db, lab.id, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, auth.userId));
      if (!u.totpSecret || !checkTotp(u.totpSecret, b.code)) throw new UnauthorizedException('INVALID_CODE');
      await tx.update(users).set({ totpEnabled: true }).where(eq(users.id, u.id));
      await audit(tx, lab.id, { type: 'user', id: u.id }, 'auth.2fa_enabled');
      return { ok: true };
    });
  }
}
