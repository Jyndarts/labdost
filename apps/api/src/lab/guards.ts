/**
 * Request pipeline of the LAB app:
 *   1. LabResolver (middleware): which lab is this?  carelab.labdost.online -> lab "carelab"
 *   2. LabAuthGuard: who is logged in, and may they do this?
 */
import {
  CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, NestMiddleware,
  NotFoundException, SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { DB, Db, inTenant } from '../db/client';
import { roles, sessions, users } from '../db/schema';
import { hashToken } from '../common/tokens';
import { Permission } from '../domain/permissions';

export type Lab = { id: string; slug: string; name: string; status: string };
export type Auth = {
  userId: string; sessionId: string; name: string; isOwner: boolean;
  roleId: string; permissions: Set<string>; mfaPending: boolean;
};
export type LabRequest = Request & { lab?: Lab; auth?: Auth };

export const SESSION_COOKIE = 'sid';
export const Public = () => SetMetadata('public', true);
export const AllowMfaPending = () => SetMetadata('allowMfaPending', true);
export const Perm = (...p: Permission[]) => SetMetadata('perms', p);

/** "carelab.labdost.online" -> "carelab". The bare domain (sign-up page) has no lab. */
export function slugFromHost(host: string | undefined, base: string): string | null {
  if (!host) return null;
  const h = host.split(':')[0].toLowerCase();
  if (!h.endsWith('.' + base)) return null;
  const sub = h.slice(0, -(base.length + 1));
  return sub && !sub.includes('.') ? sub : null;
}

export function slugFromHeader(v: string | string[] | undefined): string | null {
  const s = (Array.isArray(v) ? v[0] : v)?.trim().toLowerCase();
  return s && /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(s) ? s : null;
}

@Injectable()
export class LabResolver implements NestMiddleware {
  private cache = new Map<string, { lab: Lab | null; at: number }>();
  constructor(@Inject(DB) private db: Db) {}

  async use(req: LabRequest, _res: Response, next: NextFunction) {
    const slug = config.labFrom() === 'header'
      // An <img> can't send headers, so ONLY the logo image may name its lab in the address (?lab=demo).
      ? slugFromHeader(req.headers['x-lab'] ?? (req.method === 'GET' && req.originalUrl.split('?')[0].endsWith('/public/logo') ? (req.query?.lab as string | undefined) : undefined))
      : slugFromHost(req.headers.host, config.baseDomain());
    if (slug) {
      const hit = this.cache.get(slug);
      if (hit && Date.now() - hit.at < 30_000) {
        if (hit.lab) req.lab = hit.lab;
      } else {
        // A narrow database function: looks up a lab by subdomain without opening any lab's data.
        const r = await this.db.execute<{ id: string; status: string; name: string }>(
          sql`select * from app_resolve_tenant(${slug})`);
        const row = r.rows[0];
        const lab = row ? { id: row.id, slug, name: row.name, status: row.status } : null;
        this.cache.set(slug, { lab, at: Date.now() });
        if (lab) req.lab = lab;
      }
    }
    next();
  }
}

@Injectable()
export class LabAuthGuard implements CanActivate {
  constructor(@Inject(DB) private db: Db, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<LabRequest>();
    const meta = <T>(k: string) => this.reflector.getAllAndOverride<T>(k, [ctx.getHandler(), ctx.getClass()]);

    // CSRF defence: every change must carry our custom header. Browsers won't let another
    // website add it (and labs share the parent domain, so same-site cookies aren't enough).
    if (req.method !== 'GET' && req.headers['x-labdost'] !== '1') {
      throw new ForbiddenException('MISSING_CSRF_HEADER');
    }
    if (meta<boolean>('public')) return true;
    if (!req.lab) throw new NotFoundException('LAB_NOT_FOUND');

    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException();
    const lab = req.lab;
    const found = await inTenant(this.db, lab.id, async (tx) => {
      const [row] = await tx.select({
        sessionId: sessions.id, mfaPending: sessions.mfaPending, userId: users.id, name: users.name,
        isOwner: users.isOwner, active: users.active, roleId: roles.id, permissions: roles.permissions,
      }).from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .innerJoin(roles, eq(roles.id, users.roleId))
        .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));
      if (row) {
        await tx.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.sessionId));
      }
      return row;
    });
    // A session from another lab is simply invisible here (row-level security), so it fails like a bad token.
    if (!found || !found.active) throw new UnauthorizedException();
    if (found.mfaPending && !meta<boolean>('allowMfaPending')) throw new UnauthorizedException('MFA_REQUIRED');

    req.auth = {
      userId: found.userId, sessionId: found.sessionId, name: found.name, isOwner: found.isOwner,
      roleId: found.roleId, permissions: new Set(found.permissions), mfaPending: found.mfaPending,
    };
    const need = meta<Permission[]>('perms') ?? [];
    if (!found.isOwner && !need.every((p) => req.auth!.permissions.has(p))) {
      throw new ForbiddenException('MISSING_PERMISSION');
    }
    return true;
  }
}
