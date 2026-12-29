/** Branches, staff logins, roles and the history log: the lab's own administration. */
import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, NotFoundException,
  Param, ParseUUIDPipe, Patch, Post, Query,
} from '@nestjs/common';
import { and, count, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { DB, Db, inTenant, Tx } from '../db/client';
import { auditLog, branches, roles, sessions, userBranches, users } from '../db/schema';
import { audit } from '../common/audit';
import { Req, Zod, pgCode } from '../common/http';
import { hashPassword } from '../common/tokens';
import { isPermission } from '../domain/permissions';
import { currentTerm } from '../domain/quota';
import { Auth, Lab, Perm } from './guards';

/** Branch and user limits come from the current term's plan snapshot (+ superadmin overrides). */
async function limits(tx: Tx, tenantId: string) {
  const term = await currentTerm(tx, tenantId);
  if (!term) throw new ForbiddenException('NO_ACTIVE_PLAN'); // activate a plan before adding staff/branches
  return {
    branchLimit: term.limitOverrides?.branchLimit ?? term.plan.branchLimit,
    userLimit: term.limitOverrides?.userLimit ?? term.plan.userLimit,
  };
}

const branchBody = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  parentId: z.string().uuid().optional(),
});
const userBody = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(10).max(200),
  roleId: z.string().uuid(),
  branchIds: z.array(z.string().uuid()).min(1),
});
const userPatch = z.object({ active: z.boolean().optional(), roleId: z.string().uuid().optional() });
const roleBody = z.object({ name: z.string().trim().min(2).max(60), permissions: z.array(z.string()).max(100) });

@Controller()
export class OrgController {
  constructor(@Inject(DB) private db: Db) {}

  // ------------------------------------------------------------ branches
  @Get('branches')
  listBranches(@Req('lab') lab: Lab) {
    return inTenant(this.db, lab.id, (tx) => tx.select().from(branches).orderBy(desc(branches.isMain), branches.name));
  }

  @Post('branches') @Perm('branches.manage')
  async createBranch(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(branchBody)) b: z.infer<typeof branchBody>) {
    try {
      return await inTenant(this.db, lab.id, async (tx) => {
        const { branchLimit } = await limits(tx, lab.id);
        const [{ n }] = await tx.select({ n: count() }).from(branches).where(eq(branches.active, true));
        if (n >= branchLimit) throw new ForbiddenException('BRANCH_LIMIT_REACHED');
        const [main] = await tx.select().from(branches).where(eq(branches.isMain, true));
        const [br] = await tx.insert(branches).values({
          tenantId: lab.id, name: b.name, code: b.code, parentId: b.parentId ?? main.id,
        }).returning();
        await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'branch.created', { entity: 'branch', entityId: br.id, data: b });
        return br;
      });
    } catch (e) {
      if (pgCode(e) === '23505') throw new ConflictException('BRANCH_CODE_TAKEN');
      throw e;
    }
  }

  // ------------------------------------------------------------ users
  @Get('users') @Perm('users.manage')
  listUsers(@Req('lab') lab: Lab) {
    return inTenant(this.db, lab.id, (tx) => tx.select({
      id: users.id, name: users.name, email: users.email, phone: users.phone, roleId: users.roleId,
      isOwner: users.isOwner, active: users.active, totpEnabled: users.totpEnabled,
    }).from(users).orderBy(users.name));
  }

  @Post('users') @Perm('users.manage')
  async createUser(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(userBody)) b: z.infer<typeof userBody>) {
    const passwordHash = await hashPassword(b.password);
    try {
      return await inTenant(this.db, lab.id, async (tx) => {
        const { userLimit } = await limits(tx, lab.id);
        const [{ n }] = await tx.select({ n: count() }).from(users).where(eq(users.active, true));
        if (n >= userLimit) throw new ForbiddenException('USER_LIMIT_REACHED');
        await this.checkRoleAssignable(tx, auth, b.roleId);
        const found = await tx.select({ id: branches.id }).from(branches).where(inArray(branches.id, b.branchIds));
        if (found.length !== b.branchIds.length) throw new BadRequestException('UNKNOWN_BRANCH');
        const [u] = await tx.insert(users).values({
          tenantId: lab.id, name: b.name, email: b.email, phone: b.phone, passwordHash, roleId: b.roleId,
        }).returning({ id: users.id, name: users.name, email: users.email, roleId: users.roleId });
        await tx.insert(userBranches).values(b.branchIds.map((branchId) => ({ tenantId: lab.id, userId: u.id, branchId })));
        await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'user.created', {
          entity: 'user', entityId: u.id, data: { email: b.email, roleId: b.roleId, branchIds: b.branchIds },
        });
        return u;
      });
    } catch (e) {
      if (pgCode(e) === '23505') throw new ConflictException('EMAIL_TAKEN');
      throw e;
    }
  }

  @Patch('users/:id') @Perm('users.manage')
  async updateUser(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Param('id', ParseUUIDPipe) id: string,
    @Body(new Zod(userPatch)) b: z.infer<typeof userPatch>) {
    return inTenant(this.db, lab.id, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, id));
      if (!u) throw new NotFoundException();
      if (u.isOwner) throw new ForbiddenException('CANNOT_CHANGE_OWNER');
      if (id === auth.userId) throw new ForbiddenException('CANNOT_CHANGE_SELF'); // no promoting yourself
      if (b.roleId) await this.checkRoleAssignable(tx, auth, b.roleId);
      if (b.active === true && !u.active) {
        const { userLimit } = await limits(tx, lab.id);
        const [{ n }] = await tx.select({ n: count() }).from(users).where(eq(users.active, true));
        if (n >= userLimit) throw new ForbiddenException('USER_LIMIT_REACHED');
      }
      await tx.update(users).set(b).where(eq(users.id, id));
      if (b.active === false) {
        // Deactivated (never deleted): their history stays, their logins end now.
        await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      }
      await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'user.updated', { entity: 'user', entityId: id, data: b });
      return { ok: true };
    });
  }

  /** You can't hand out powers you don't have yourself (stops quiet privilege escalation). */
  private async checkRoleAssignable(tx: Tx, auth: Auth, roleId: string) {
    const [role] = await tx.select().from(roles).where(eq(roles.id, roleId));
    if (!role) throw new BadRequestException('UNKNOWN_ROLE');
    if (role.name === 'Owner' && role.isSystem) throw new ForbiddenException('OWNER_ROLE_NOT_ASSIGNABLE');
    if (!auth.isOwner && !role.permissions.every((p) => auth.permissions.has(p))) {
      throw new ForbiddenException('ROLE_EXCEEDS_YOUR_PERMISSIONS');
    }
  }

  // ------------------------------------------------------------ roles
  @Get('roles')
  listRoles(@Req('lab') lab: Lab) {
    return inTenant(this.db, lab.id, (tx) => tx.select().from(roles).orderBy(roles.name));
  }

  @Post('roles') @Perm('roles.manage')
  async createRole(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(roleBody)) b: z.infer<typeof roleBody>) {
    this.checkPermissionList(auth, b.permissions);
    try {
      return await inTenant(this.db, lab.id, async (tx) => {
        const [r] = await tx.insert(roles).values({ tenantId: lab.id, name: b.name, permissions: b.permissions }).returning();
        await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'role.created', { entity: 'role', entityId: r.id, data: b });
        return r;
      });
    } catch (e) {
      if (pgCode(e) === '23505') throw new ConflictException('ROLE_NAME_TAKEN');
      throw e;
    }
  }

  @Patch('roles/:id') @Perm('roles.manage')
  async updateRole(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Param('id', ParseUUIDPipe) id: string,
    @Body(new Zod(roleBody.partial())) b: Partial<z.infer<typeof roleBody>>) {
    if (b.permissions) this.checkPermissionList(auth, b.permissions);
    return inTenant(this.db, lab.id, async (tx) => {
      const [r] = await tx.select().from(roles).where(eq(roles.id, id));
      if (!r) throw new NotFoundException();
      if (r.isSystem && r.name === 'Owner') throw new ForbiddenException('OWNER_ROLE_LOCKED');
      if (r.id === auth.roleId && !auth.isOwner) throw new ForbiddenException('CANNOT_CHANGE_OWN_ROLE');
      await tx.update(roles).set(b).where(and(eq(roles.id, id), ne(roles.name, 'Owner')));
      await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'role.updated', {
        entity: 'role', entityId: id, data: { before: r.permissions, after: b.permissions, name: b.name },
      });
      return { ok: true };
    });
  }

  private checkPermissionList(auth: Auth, perms: string[]) {
    const bad = perms.filter((p) => !isPermission(p));
    if (bad.length) throw new BadRequestException({ error: 'UNKNOWN_PERMISSION', bad });
    if (!auth.isOwner && !perms.every((p) => auth.permissions.has(p))) {
      throw new ForbiddenException('ROLE_EXCEEDS_YOUR_PERMISSIONS');
    }
  }

  // ------------------------------------------------------------ history log
  @Get('audit') @Perm('audit.view')
  listAudit(@Req('lab') lab: Lab, @Query('limit') limit = '100') {
    const n = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return inTenant(this.db, lab.id, (tx) => tx.select().from(auditLog).orderBy(desc(auditLog.id)).limit(n));
  }
}
