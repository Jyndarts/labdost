/**
 * THE most important tests: one lab can never see or change another lab's data,
 * even if our own code has a bug. These check both the web layer and the database itself.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { adminReq, createPlan, labReq, setup, signupLab, teardown, urls, World } from './helpers';

let w: World;
let A: { tenantId: string; cookie: string };
let B: { tenantId: string; cookie: string };

beforeAll(async () => {
  w = await setup();
  const plan = await createPlan(w);
  A = await signupLab(w, 'laba');
  B = await signupLab(w, 'labb');
  for (const lab of [A, B]) {
    await adminReq(w).post(`/api/admin/tenants/${lab.tenantId}/complimentary`).send({ planId: plan.id, months: 1, reason: 'test setup' }).expect(200);
  }
});
afterAll(() => teardown(w));

describe('web layer', () => {
  it('a lab owner sees their own lab', async () => {
    const me = await labReq(w, 'laba', A.cookie).get('/me').expect(200);
    expect(me.body.lab.slug).toBe('laba');
    expect(me.body.role).toBe('Owner');
  });

  it("lab A's login cookie does not work on lab B's address", async () => {
    await labReq(w, 'labb', A.cookie).get('/me').expect(401);
  });

  it("lab A's email and password do not work on lab B's address", async () => {
    await labReq(w, 'labb').post('/auth/login').send({ email: 'owner@laba.test', password: 'owner-password-1' }).expect(401);
  });

  it("lab A never sees lab B's users or history", async () => {
    const users = await labReq(w, 'laba', A.cookie).get('/users').expect(200);
    expect(users.body.every((u: { email: string }) => u.email.endsWith('@laba.test'))).toBe(true);
    const log = await labReq(w, 'laba', A.cookie).get('/audit').expect(200);
    expect(log.body.every((l: { tenantId: string }) => l.tenantId === A.tenantId)).toBe(true);
  });

  it('changes without the anti-forgery header are refused', async () => {
    const { default: request } = await import('supertest');
    await request(w.lab.getHttpServer()).post('/api/auth/logout').set('Host', 'laba.localhost').set('Cookie', A.cookie).expect(403);
  });

  it('demo mode (lab chosen by X-Lab header): lab A\'s cookie still fails for lab B', async () => {
    const { default: request } = await import('supertest');
    process.env.LAB_FROM = 'header';
    try {
      const asB = await request(w.lab.getHttpServer()).get('/api/me').set('X-Lab', 'labb').set('Cookie', A.cookie);
      expect(asB.status).toBe(401);
      const asA = await request(w.lab.getHttpServer()).get('/api/me').set('X-Lab', 'laba').set('Cookie', A.cookie);
      expect(asA.status).toBe(200);
    } finally { delete process.env.LAB_FROM; }
  });

  it('an unknown lab address finds nothing', async () => {
    await labReq(w, 'nosuchlab', A.cookie).get('/me').expect(404);
  });
});

describe('database layer (the safety net under our code)', () => {
  let app: Pool;
  beforeAll(() => { app = new Pool({ connectionString: urls.app }); });
  afterAll(() => app.end());

  async function asLab<T>(tenantId: string | null, fn: (q: Pool['query']) => Promise<T>) {
    const c = await app.connect();
    try {
      await c.query('BEGIN');
      if (tenantId) await c.query(`select set_config('app.tenant_id', $1, true)`, [tenantId]);
      const r = await fn(c.query.bind(c) as Pool['query']);
      await c.query('COMMIT');
      return r;
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }

  it("as lab A, a query with NO filter still returns only lab A's rows", async () => {
    const r = await asLab(A.tenantId, (q) => q('select tenant_id from users'));
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every((x) => x.tenant_id === A.tenantId)).toBe(true);
  });

  it('with no lab set, nothing is visible (fails closed)', async () => {
    const r = await asLab(null, (q) => q('select * from users'));
    expect(r.rows).toHaveLength(0);
  });

  it("as lab A, writing a row into lab B is refused", async () => {
    await expect(asLab(A.tenantId, (q) => q(
      `insert into branches (tenant_id, name, code) values ($1, 'Sneaky', 'SNK')`, [B.tenantId]))).rejects.toThrow(/row-level security/);
  });

  it("as lab A, updating lab B's rows changes nothing", async () => {
    const r = await asLab(A.tenantId, (q) => q(`update users set name = 'hacked' where tenant_id = $1`, [B.tenantId]));
    expect(r.rowCount).toBe(0);
  });

  it('the history log cannot be edited or deleted', async () => {
    await expect(asLab(A.tenantId, (q) => q(`update audit_log set action = 'x'`))).rejects.toThrow(/permission denied/);
    await expect(asLab(A.tenantId, (q) => q(`delete from audit_log`))).rejects.toThrow(/permission denied/);
  });

  it('the lab app cannot give itself invoices or change its plan', async () => {
    await expect(asLab(A.tenantId, (q) => q(
      `insert into quota_ledger (tenant_id, kind, delta, balance_after, actor_type) values ($1, 'grant', 1000, 1000, 'user')`,
      [A.tenantId]))).rejects.toThrow(/permission denied/);
    await expect(asLab(A.tenantId, (q) => q(`update quota_accounts set balance = 99999`))).rejects.toThrow(/permission denied/);
    await expect(asLab(A.tenantId, (q) => q(`update subscriptions set ends_at = now() + interval '10 years'`))).rejects.toThrow(/permission denied/);
  });

  it('the lab app cannot read superadmin accounts', async () => {
    await expect(asLab(A.tenantId, (q) => q('select * from platform_admins'))).rejects.toThrow(/permission denied/);
  });
});
