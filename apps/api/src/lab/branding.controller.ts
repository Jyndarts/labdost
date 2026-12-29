/**
 * Lab branding (white label basics): logo, accent colour, phone, address.
 * Shown on the lab's login page and top bar now; reused by invoices, reports and the patient page later.
 */
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Put, Query, Res } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { z } from 'zod';
import { DB, Db, inTenant } from '../db/client';
import { labBranding, tenants } from '../db/schema';
import { audit } from '../common/audit';
import { Req, Zod } from '../common/http';
import { Auth, Lab, Perm, Public } from './guards';

export const MAX_LOGO_BYTES = 300 * 1024;

const brandingBody = z.object({
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((s) => s.toLowerCase()).nullable(),
  phone: z.string().trim().max(30).nullable().transform((s) => s || null),
  address: z.string().trim().max(200).nullable().transform((s) => s || null),
});
// base64 makes files ~4/3 bigger. Leave headroom here so a slightly-too-big file gets the clear LOGO_TOO_BIG
// message below; the 600 KB request limit is the hard stop.
const logoBody = z.object({ dataUrl: z.string().max(560_000) });

/**
 * What the file REALLY is, from its first bytes (its "magic number"), not from its name or what the browser claims.
 * Only PNG, JPEG and WebP: SVG is refused because an SVG file can contain JavaScript.
 */
export function sniffImage(b: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

@Controller()
export class BrandingController {
  constructor(@Inject(DB) private db: Db) {}

  /** Public: the login page needs it before anyone logs in. Contains nothing private. */
  @Public() @Get('public/branding')
  branding(@Req('lab') lab: Lab) {
    if (!lab) throw new NotFoundException('LAB_NOT_FOUND');
    return inTenant(this.db, lab.id, async (tx) => {
      const [t] = await tx.select({ name: tenants.name, phone: tenants.phone, city: tenants.city }).from(tenants);
      const [b] = await tx.select({
        accent: labBranding.accent, phone: labBranding.phone, address: labBranding.address,
        logoVersion: labBranding.logoVersion, hasLogo: sql<boolean>`${labBranding.logo} is not null`,
      }).from(labBranding);
      return {
        name: t.name, accent: b?.accent ?? null, phone: b?.phone ?? t.phone, address: b?.address ?? t.city ?? null,
        logoVersion: b?.hasLogo ? b.logoVersion : null, // null = no logo
      };
    });
  }

  /** The logo image. `?v=` changes on every upload, so the browser may keep each version for a year. */
  @Public() @Get('public/logo')
  async logo(@Req('lab') lab: Lab, @Query('v') v: string | undefined, @Res() res: Response) {
    if (!lab) throw new NotFoundException('LAB_NOT_FOUND');
    const [b] = await inTenant(this.db, lab.id, (tx) =>
      tx.select({ logo: labBranding.logo, mime: labBranding.logoMime }).from(labBranding));
    if (!b?.logo || !b.mime) throw new NotFoundException();
    res.set({
      'Content-Type': b.mime,
      'X-Content-Type-Options': 'nosniff', // the browser must trust our type, never guess
      'Cache-Control': v ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.send(b.logo);
  }

  @Put('settings/branding') @Perm('settings.manage')
  save(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(brandingBody)) b: z.infer<typeof brandingBody>) {
    return inTenant(this.db, lab.id, async (tx) => {
      await tx.insert(labBranding).values({ tenantId: lab.id, ...b })
        .onConflictDoUpdate({ target: labBranding.tenantId, set: { ...b, updatedAt: new Date() } });
      await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'branding.updated', { entity: 'branding', data: b });
      return { ok: true };
    });
  }

  @Put('settings/logo') @Perm('settings.manage') @HttpCode(200)
  uploadLogo(@Req('lab') lab: Lab, @Req('auth') auth: Auth, @Body(new Zod(logoBody)) b: z.infer<typeof logoBody>) {
    const m = /^data:[a-z/+.-]+;base64,([A-Za-z0-9+/=]+)$/.exec(b.dataUrl);
    if (!m) throw new BadRequestException('LOGO_NOT_IMAGE');
    const bytes = Buffer.from(m[1], 'base64');
    if (bytes.length > MAX_LOGO_BYTES) throw new BadRequestException('LOGO_TOO_BIG');
    const mime = sniffImage(bytes);
    if (!mime) throw new BadRequestException('LOGO_NOT_IMAGE');
    return inTenant(this.db, lab.id, async (tx) => {
      const [row] = await tx.insert(labBranding).values({ tenantId: lab.id, logo: bytes, logoMime: mime, logoVersion: 1 })
        .onConflictDoUpdate({
          target: labBranding.tenantId,
          set: { logo: bytes, logoMime: mime, logoVersion: sql`${labBranding.logoVersion} + 1`, updatedAt: new Date() },
        }).returning({ logoVersion: labBranding.logoVersion });
      await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'branding.logo_changed', { entity: 'branding', data: { bytes: bytes.length, mime } });
      return { logoVersion: row.logoVersion };
    });
  }

  @Delete('settings/logo') @Perm('settings.manage')
  removeLogo(@Req('lab') lab: Lab, @Req('auth') auth: Auth) {
    return inTenant(this.db, lab.id, async (tx) => {
      await tx.update(labBranding).set({ logo: null, logoMime: null, logoVersion: sql`${labBranding.logoVersion} + 1`, updatedAt: new Date() })
        .where(eq(labBranding.tenantId, lab.id));
      await audit(tx, lab.id, { type: 'user', id: auth.userId }, 'branding.logo_removed', { entity: 'branding' });
      return { ok: true };
    });
  }
}
