/** Subscription rules (doc 02 §5), plan locking, device limit and permission rules. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { adminReq, cookieOf, createPlan, labReq, setup, signupLab, teardown, urls, World } from './helpers';
import { addMonths, termPrice } from '../src/domain/pricing';

let w: World;
let starter: { id: string };
let gold: { id: string };

beforeAll(async () => {
  w = await setup();
  starter = await createPlan(w);
  gold = await createPlan(w, { name: 'Gold', monthlyPricePaisa: 350000, invoicesPerMonth: 1000, branchLimit: 6, userLimit: 15, topupPricePaisa: 400 });
});
afterAll(() => teardown(w));

const balanceOf = async (tenantId: string) =>
  (await adminReq(w).get(`/api/admin/tenants/${tenantId}`).expect(200)).body as {
    balance: number; lab: { status: string }; terms: { status: string; startsAt: string; endsAt: string; plan: { name: string } }[];
    ledger: { kind: string; delta: number; balanceAfter: number }[];
  };

describe('pricing (pure rules)', () => {
  it('price = monthly × months − discount, in paisa', () => {
    const plan = { monthlyPricePaisa: 150000, invoicesPerMonth: 350, minMonths: 1, maxMonths: 12, discounts: { '6': 10 }, topupPricePaisa: 500, topupPackSize: 50 };
    expect(termPrice(plan, 4)).toEqual({ pricePaisa: 600000, discountPct: 0, invoices: 1400 });
    expect(termPrice(plan, 6).pricePaisa).toBe(810000);
    expect(() => termPrice(plan, 13)).toThrow('INVALID_MONTHS');
  });
  it('31 Jan + 1 month = end of Feb, not 3 March', () => {
    expect(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString()).toBe('2027-02-28T10:00:00.000Z');
  });
});

describe('lab pays → superadmin verifies → pool fills', () => {
  it('new lab starts as pending payment, then a verified receipt activates it', async () => {
    const L = await signupLab(w, 'payer');
    expect((await balanceOf(L.tenantId)).lab.status).toBe('pending_payment');
    // The lab claims PKR 1 but the server works out the real price itself.
    const r = await labReq(w, 'payer', L.cookie).post('/subscription/receipts')
      .send({ kind: 'subscription', planId: starter.id, months: 4, method: 'jazzcash', reference: 'TX123' }).expect(201);
    expect(r.body.amountPaisa).toBe(600000);
    await adminReq(w).post(`/api/admin/receipts/${r.body.id}/verify`).expect(200);
    const s = await balanceOf(L.tenantId);
    expect(s.lab.status).toBe('active');
    expect(s.balance).toBe(1400);
    await adminReq(w).post(`/api/admin/receipts/${r.body.id}/verify`).expect(400); // can't be counted twice
  });
});

describe('carry-over, upgrade, expiry', () => {
  it('renewing before the end: new term starts when the old one ends, invoices carry over', async () => {
    const L = await signupLab(w, 'renewer');
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: starter.id, months: 1, reason: 'first month' }).expect(200);
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: starter.id, months: 1, reason: 'renewal' }).expect(200);
    const s = await balanceOf(L.tenantId);
    expect(s.balance).toBe(700);
    const [newer, older] = s.terms;
    expect(newer.startsAt).toBe(older.endsAt);
  });

  it('upgrading: new plan starts now, old term closes, leftovers come along', async () => {
    const L = await signupLab(w, 'upgrader');
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: starter.id, months: 6, reason: 'start' }).expect(200);
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/adjust`).send({ kind: 'correction', amount: 1900, reason: 'simulate usage' }).expect(200);
    const res = await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: gold.id, months: 6, reason: 'upgrade' }).expect(200);
    expect(res.body.change).toBe('upgrade');
    const s = await balanceOf(L.tenantId);
    expect(s.balance).toBe(200 + 6000);
    expect(s.terms.find((t) => t.plan.name === 'Starter')!.status).toBe('replaced');
  });

  it('term ends without renewal: leftovers expire, with a ledger line', async () => {
    const L = await signupLab(w, 'lapser');
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: starter.id, months: 1, reason: 'start' }).expect(200);
    await w.ownerPool.query(`update quota_accounts set expires_at = now() - interval '1 day' where tenant_id = $1`, [L.tenantId]);
    await adminReq(w).post('/api/admin/jobs/expire').expect(200);
    const s = await balanceOf(L.tenantId);
    expect(s.balance).toBe(0);
    expect(s.lab.status).toBe('expired');
    expect(s.ledger[0]).toMatchObject({ kind: 'expired', delta: -350, balanceAfter: 0 });
  });

  it('adjustments need a reason', async () => {
    const L = await signupLab(w, 'noreason');
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/adjust`).send({ kind: 'grant', amount: 10, reason: '' }).expect(400);
  });
});

describe('using invoices (the last one can only be used once)', () => {
  it('two receptionists racing for the last invoice: exactly one wins', async () => {
    const L = await signupLab(w, 'racer');
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: starter.id, months: 1, reason: 'start' }).expect(200);
    // 350 in the pool, 5% grace = 18 → the floor is -18. Leave exactly one usable unit.
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/adjust`).send({ kind: 'correction', amount: 350 + 17, reason: 'test' }).expect(200);
    const app = new Pool({ connectionString: urls.app, max: 4 });
    const consume = async (ref: string) => {
      const c = await app.connect();
      try {
        await c.query('BEGIN');
        await c.query(`select set_config('app.tenant_id', $1, true)`, [L.tenantId]);
        const r = await c.query('select app_consume_invoice($1, null) as b', [ref]);
        await c.query('COMMIT');
        return r.rows[0].b as number;
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    };
    const results = await Promise.allSettled([consume('inv-1'), consume('inv-2')]);
    await app.end();
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(String(failed.reason)).toMatch(/QUOTA_EXHAUSTED/);
    expect((await balanceOf(L.tenantId)).balance).toBe(-18);
  });
});

describe('private plans are locked to chosen labs', () => {
  it('invisible and unbuyable until the lab is on the list', async () => {
    const vip = await createPlan(w, { name: 'City Hospital custom', monthlyPricePaisa: 100000, invoicesPerMonth: 500, visibility: 'private' });
    const L = await signupLab(w, 'vip');
    const other = await signupLab(w, 'notvip');
    const plansOf = async (slug: string, cookie: string) =>
      ((await labReq(w, slug, cookie).get('/subscription').expect(200)).body.plans as { name: string }[]).map((p) => p.name);
    expect(await plansOf('vip', L.cookie)).not.toContain('City Hospital custom');
    await adminReq(w).post(`/api/admin/plans/${vip.id}/access/${L.tenantId}`).expect(201);
    expect(await plansOf('vip', L.cookie)).toContain('City Hospital custom');
    expect(await plansOf('notvip', other.cookie)).not.toContain('City Hospital custom');
    await labReq(w, 'notvip', other.cookie).post('/subscription/receipts')
      .send({ kind: 'subscription', planId: vip.id, months: 1, method: 'bank', reference: 'guessed-id' }).expect(404);
  });
});

describe('logins and permissions', () => {
  let L: { tenantId: string; cookie: string };
  let receptionistRoleId: string;
  let mainBranchId: string;

  beforeAll(async () => {
    L = await signupLab(w, 'staffed');
    await adminReq(w).post(`/api/admin/tenants/${L.tenantId}/complimentary`).send({ planId: starter.id, months: 1, reason: 'start' }).expect(200);
    const roles = (await labReq(w, 'staffed', L.cookie).get('/roles').expect(200)).body as { id: string; name: string }[];
    receptionistRoleId = roles.find((r) => r.name === 'Receptionist')!.id;
    mainBranchId = (await labReq(w, 'staffed', L.cookie).get('/branches').expect(200)).body[0].id;
  });

  it('a 3rd login on a 3rd device logs out the oldest one', async () => {
    const login = () => labReq(w, 'staffed').post('/auth/login').send({ email: 'owner@staffed.test', password: 'owner-password-1' }).expect(200);
    const d1 = cookieOf(await login());
    const d2 = cookieOf(await login());
    // L.cookie (from sign-up) was the first device; d1 and d2 push it out.
    await labReq(w, 'staffed', L.cookie).get('/me').expect(401);
    await labReq(w, 'staffed', d1).get('/me').expect(200);
    await labReq(w, 'staffed', d2).get('/me').expect(200);
    L.cookie = d2;
  });

  it('a receptionist cannot create roles or staff', async () => {
    await labReq(w, 'staffed', L.cookie).post('/users').send({
      name: 'Rec One', email: 'rec@staffed.test', password: 'rec-password-1', roleId: receptionistRoleId, branchIds: [mainBranchId],
    }).expect(201);
    const rec = cookieOf(await labReq(w, 'staffed').post('/auth/login').send({ email: 'rec@staffed.test', password: 'rec-password-1' }).expect(200));
    await labReq(w, 'staffed', rec).post('/roles').send({ name: 'All powers', permissions: ['users.manage'] }).expect(403);
    await labReq(w, 'staffed', rec).get('/users').expect(403);
  });

  it("a manager can't create a role with powers they don't have themselves", async () => {
    await labReq(w, 'staffed', L.cookie).post('/roles').send({ name: 'Staff manager', permissions: ['users.manage', 'roles.manage'] }).expect(201);
    const roles = (await labReq(w, 'staffed', L.cookie).get('/roles').expect(200)).body as { id: string; name: string }[];
    const mgrRole = roles.find((r) => r.name === 'Staff manager')!.id;
    await labReq(w, 'staffed', L.cookie).post('/users').send({
      name: 'Mgr', email: 'mgr@staffed.test', password: 'mgr-password-1', roleId: mgrRole, branchIds: [mainBranchId],
    }).expect(201);
    const mgr = cookieOf(await labReq(w, 'staffed').post('/auth/login').send({ email: 'mgr@staffed.test', password: 'mgr-password-1' }).expect(200));
    await labReq(w, 'staffed', mgr).post('/roles').send({ name: 'Sneaky', permissions: ['payments.delete'] }).expect(403);
    const ownerRole = roles.find((r) => r.name === 'Owner')!.id;
    await labReq(w, 'staffed', mgr).post('/users').send({
      name: 'Promoted Person', email: 'x@staffed.test', password: 'x-password-12', roleId: ownerRole, branchIds: [mainBranchId],
    }).expect(403);
  });

  it('the plan limits staff logins (Starter: 5)', async () => {
    // owner + rec + mgr = 3 active. Two more fit, the 6th is refused.
    for (const n of [1, 2]) {
      await labReq(w, 'staffed', L.cookie).post('/users').send({
        name: `Tech ${n}`, email: `tech${n}@staffed.test`, password: 'tech-password-1', roleId: receptionistRoleId, branchIds: [mainBranchId],
      }).expect(201);
    }
    const r = await labReq(w, 'staffed', L.cookie).post('/users').send({
      name: 'One too many', email: 'extra@staffed.test', password: 'tech-password-1', roleId: receptionistRoleId, branchIds: [mainBranchId],
    }).expect(403);
    expect(r.body.message).toBe('USER_LIMIT_REACHED');
  });
});
