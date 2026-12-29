import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { createDb, Db } from '../src/db/client';
import { createLabApp } from '../src/lab-app';
import { createAdminApp } from '../src/admin-app';
import { platformAdmins } from '../src/db/schema';
import { currentTotp, hashPassword, newTotpSecret } from '../src/common/tokens';

// Tests use the separate labdost_test database, with the SAME three logins as production.
const base = 'postgres://%s@127.0.0.1:5433/labdost_test';
export const urls = {
  owner: base.replace('%s', 'labdost_owner:owner_dev_pw'),
  app: base.replace('%s', 'labdost_app:app_dev_pw'),
  admin: base.replace('%s', 'labdost_admin:admin_dev_pw'),
};

export type World = {
  lab: INestApplication; admin: INestApplication; appDb: Db; adminDb: Db;
  appPool: Pool; adminPool: Pool; ownerPool: Pool; adminCookie: string;
};

export async function setup(): Promise<World> {
  const ownerPool = new Pool({ connectionString: urls.owner });
  // Wipe all data (as the table owner) so every test file starts clean.
  await ownerPool.query(`TRUNCATE lab_branding, platform_sessions, platform_admins, plan_access, payment_receipts, quota_ledger,
    quota_accounts, subscriptions, audit_log, sessions, user_branches, users, roles, branches, plans, tenants CASCADE`);
  const { db: appDb, pool: appPool } = createDb(urls.app);
  const { db: adminDb, pool: adminPool } = createDb(urls.admin);
  const lab = await createLabApp(appDb); await lab.init();
  const admin = await createAdminApp(adminDb); await admin.init();

  const secret = newTotpSecret();
  await adminDb.insert(platformAdmins).values({
    email: 'boss@labdost.test', name: 'Boss', passwordHash: await hashPassword('super-secret-pass'), totpSecret: secret,
  });
  const res = await request(admin.getHttpServer()).post('/api/admin/auth/login').set('x-labdost', '1')
    .send({ email: 'boss@labdost.test', password: 'super-secret-pass', code: currentTotp(secret) }).expect(200);
  return { lab, admin, appDb, adminDb, appPool, adminPool, ownerPool, adminCookie: cookieOf(res) };
}

export async function teardown(w: World) {
  await w.lab.close(); await w.admin.close();
  await w.appPool.end(); await w.adminPool.end(); await w.ownerPool.end();
}

export function cookieOf(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  if (!raw?.length) throw new Error('no cookie set');
  return raw[0].split(';')[0];
}

/** A request to one lab's address, e.g. laba.localhost */
export function labReq(w: World, slug: string, cookie?: string) {
  const agent = request(w.lab.getHttpServer());
  const wrap = (r: request.Test) => {
    r.set('Host', `${slug}.localhost`).set('x-labdost', '1');
    if (cookie) r.set('Cookie', cookie);
    return r;
  };
  return {
    get: (p: string) => wrap(agent.get('/api' + p)),
    post: (p: string) => wrap(agent.post('/api' + p)),
    patch: (p: string) => wrap(agent.patch('/api' + p)),
    put: (p: string) => wrap(agent.put('/api' + p)),
    delete: (p: string) => wrap(agent.delete('/api' + p)),
  };
}

export function adminReq(w: World) {
  const agent = request(w.admin.getHttpServer());
  const wrap = (r: request.Test) => r.set('x-labdost', '1').set('Cookie', w.adminCookie);
  return { get: (p: string) => wrap(agent.get(p)), post: (p: string) => wrap(agent.post(p)), patch: (p: string) => wrap(agent.patch(p)) };
}

export async function createPlan(w: World, over: Record<string, unknown> = {}) {
  const res = await adminReq(w).post('/api/admin/plans').send({
    name: 'Starter', monthlyPricePaisa: 150000, invoicesPerMonth: 350, branchLimit: 2, userLimit: 5,
    topupPricePaisa: 500, ...over,
  }).expect(201);
  return res.body as { id: string };
}

/** Sign up a lab, then log its owner in. Returns the lab id and the owner's cookie. */
export async function signupLab(w: World, slug: string) {
  await request(w.lab.getHttpServer()).post('/api/public/signup').set('Host', 'localhost').set('x-labdost', '1').send({
    labName: `Lab ${slug}`, slug, phone: '03001234567', ownerName: `Owner ${slug}`,
    ownerEmail: `owner@${slug}.test`, password: 'owner-password-1',
  }).expect(201);
  const login = await labReq(w, slug).post('/auth/login').send({ email: `owner@${slug}.test`, password: 'owner-password-1' }).expect(200);
  const labs = await adminReq(w).get('/api/admin/tenants').expect(200);
  const tenantId = (labs.body as { id: string; slug: string }[]).find((l) => l.slug === slug)!.id;
  return { tenantId, cookie: cookieOf(login) };
}
