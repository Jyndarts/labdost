/** Lab branding: each lab's brand is its own, only permitted staff can change it, and only real images get in. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { adminReq, cookieOf, createPlan, labReq, setup, signupLab, teardown, World } from './helpers';

const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');

let w: World;
let A: { tenantId: string; cookie: string };
let B: { tenantId: string; cookie: string };
let recCookie: string;

beforeAll(async () => {
  w = await setup();
  const plan = await createPlan(w);
  A = await signupLab(w, 'brand-a');
  B = await signupLab(w, 'brand-b');
  for (const lab of [A, B]) {
    await adminReq(w).post(`/api/admin/tenants/${lab.tenantId}/complimentary`).send({ planId: plan.id, months: 1, reason: 'test setup' }).expect(200);
  }
  // A receptionist in lab A (no 'settings.manage' permission)
  const roles = (await labReq(w, 'brand-a', A.cookie).get('/roles').expect(200)).body as { id: string; name: string }[];
  const branches = (await labReq(w, 'brand-a', A.cookie).get('/branches').expect(200)).body as { id: string }[];
  await labReq(w, 'brand-a', A.cookie).post('/users').send({
    name: 'Rec', email: 'rec@brand-a.test', password: 'rec-password-1',
    roleId: roles.find((r) => r.name === 'Receptionist')!.id, branchIds: [branches[0].id],
  }).expect(201);
  recCookie = cookieOf(await labReq(w, 'brand-a').post('/auth/login').send({ email: 'rec@brand-a.test', password: 'rec-password-1' }).expect(200));
});
afterAll(() => teardown(w));

describe('branding', () => {
  it('starts with the sign-up details and no logo (public, no login needed)', async () => {
    const r = await labReq(w, 'brand-a').get('/public/branding').expect(200);
    expect(r.body).toMatchObject({ name: 'Lab brand-a', phone: '03001234567', accent: null, logoVersion: null });
  });

  it('the owner can set colour, phone and address; bad colours are refused', async () => {
    await labReq(w, 'brand-a', A.cookie).put('/settings/branding').send({ accent: '#12345', phone: null, address: null }).expect(400);
    await labReq(w, 'brand-a', A.cookie).put('/settings/branding')
      .send({ accent: '#0F766E', phone: '041-1234567', address: 'Main Bazaar, Chishtian' }).expect(200);
    const r = await labReq(w, 'brand-a').get('/public/branding').expect(200);
    expect(r.body).toMatchObject({ accent: '#0f766e', phone: '041-1234567', address: 'Main Bazaar, Chishtian' });
  });

  it('staff without the permission cannot change branding', async () => {
    await labReq(w, 'brand-a', recCookie).put('/settings/branding').send({ accent: '#ff0000', phone: null, address: null }).expect(403);
    await labReq(w, 'brand-a', recCookie).put('/settings/logo').send({ dataUrl: `data:image/png;base64,${PNG_1PX}` }).expect(403);
  });

  it('refuses SVG and files that only pretend to be images', async () => {
    const svg = await labReq(w, 'brand-a', A.cookie).put('/settings/logo').send({ dataUrl: `data:image/svg+xml;base64,${SVG}` }).expect(400);
    expect(svg.body.message).toBe('LOGO_NOT_IMAGE');
    const fake = Buffer.from('this is not a picture at all').toString('base64');
    await labReq(w, 'brand-a', A.cookie).put('/settings/logo').send({ dataUrl: `data:image/png;base64,${fake}` }).expect(400);
  });

  it('refuses logos over 300 KB', async () => {
    const big = Buffer.alloc(301 * 1024); Buffer.from(PNG_1PX, 'base64').copy(big);
    const r = await labReq(w, 'brand-a', A.cookie).put('/settings/logo').send({ dataUrl: `data:image/png;base64,${big.toString('base64')}` }).expect(400);
    expect(r.body.message).toBe('LOGO_TOO_BIG');
  });

  it('accepts a real PNG and serves it with safe headers; a new upload gets a new version', async () => {
    const up = await labReq(w, 'brand-a', A.cookie).put('/settings/logo').send({ dataUrl: `data:image/png;base64,${PNG_1PX}` }).expect(200);
    const img = await labReq(w, 'brand-a').get(`/public/logo?v=${up.body.logoVersion}`).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    expect(img.headers['cache-control']).toContain('immutable');
    const again = await labReq(w, 'brand-a', A.cookie).put('/settings/logo').send({ dataUrl: `data:image/png;base64,${PNG_1PX}` }).expect(200);
    expect(again.body.logoVersion).toBe(up.body.logoVersion + 1);
    expect((await labReq(w, 'brand-a').get('/public/branding')).body.logoVersion).toBe(again.body.logoVersion);
  });

  it("one lab's branding never shows for another lab", async () => {
    const b = await labReq(w, 'brand-b').get('/public/branding').expect(200);
    expect(b.body).toMatchObject({ name: 'Lab brand-b', accent: null, logoVersion: null });
    await labReq(w, 'brand-b').get('/public/logo').expect(404);
  });

  it('removing the logo works and is written to the history log', async () => {
    await labReq(w, 'brand-a', A.cookie).delete('/settings/logo').expect(200);
    expect((await labReq(w, 'brand-a').get('/public/branding')).body.logoVersion).toBeNull();
    const log = (await labReq(w, 'brand-a', A.cookie).get('/audit').expect(200)).body as { action: string }[];
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(['branding.updated', 'branding.logo_changed', 'branding.logo_removed']));
  });

  it('demo mode: only the logo address may name the lab with ?lab=', async () => {
    await labReq(w, 'brand-a', A.cookie).put('/settings/logo').send({ dataUrl: `data:image/png;base64,${PNG_1PX}` }).expect(200);
    process.env.LAB_FROM = 'header';
    try {
      const server = w.lab.getHttpServer();
      await request(server).get('/api/public/logo?lab=brand-a').expect(200);
      await request(server).get('/api/public/branding?lab=brand-a').expect(404); // not honoured elsewhere
      await request(server).get('/api/me?lab=brand-a').set('Cookie', A.cookie).expect(404);
    } finally { delete process.env.LAB_FROM; }
  });
});
