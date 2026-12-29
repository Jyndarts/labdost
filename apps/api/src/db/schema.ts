/**
 * Database tables for Slice 0 (foundation).
 *
 * Two kinds of tables:
 *  - PLATFORM tables (platform_admins, plans, plan_access): ours, not owned by any lab.
 *  - LAB tables: every row has tenant_id, and row-level security (RLS) lets the
 *    lab app see only the current lab's rows. The RLS rules live in the
 *    hand-written migration db/migrations/*_rls.sql, not here.
 *
 * Money is stored in paisa as whole numbers (PKR 1,500 = 150000).
 */
import { sql } from 'drizzle-orm';
import {
  customType,
  bigserial, boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const tenantId = () => uuid('tenant_id').notNull().references(() => tenants.id);

// ---------------------------------------------------------------- platform

export const platformAdmins = pgTable('platform_admins', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  totpSecret: text('totp_secret').notNull(), // 2FA is mandatory for superadmins
  createdAt: createdAt(),
});

export const platformSessions = pgTable('platform_sessions', {
  id: id(),
  adminId: uuid('admin_id').notNull().references(() => platformAdmins.id),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: createdAt(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const planVisibility = pgEnum('plan_visibility', ['public', 'private', 'retired']);

export const plans = pgTable('plans', {
  id: id(),
  name: text('name').notNull(),
  monthlyPricePaisa: integer('monthly_price_paisa').notNull(),
  invoicesPerMonth: integer('invoices_per_month').notNull(),
  branchLimit: integer('branch_limit').notNull(),
  userLimit: integer('user_limit').notNull(),
  topupPricePaisa: integer('topup_price_paisa').notNull(), // per invoice
  topupPackSize: integer('topup_pack_size').notNull().default(50),
  minMonths: integer('min_months').notNull().default(1),
  maxMonths: integer('max_months').notNull().default(12),
  /** Discount percent by term length, e.g. {"6": 10}. Starts empty = 0% for all. */
  discounts: jsonb('discounts').$type<Record<string, number>>().notNull().default({}),
  visibility: planVisibility('visibility').notNull().default('public'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Private plans are locked to the labs listed here. */
export const planAccess = pgTable('plan_access', {
  planId: uuid('plan_id').notNull().references(() => plans.id),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.planId, t.tenantId] })]);

// ---------------------------------------------------------------- labs

export const tenantStatus = pgEnum('tenant_status', ['pending_payment', 'active', 'expired', 'suspended']);

export const tenants = pgTable('tenants', {
  id: id(),
  slug: text('slug').notNull().unique(), // subdomain: carelab.labdost.online
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  city: text('city'),
  status: tenantStatus('status').notNull().default('pending_payment'),
  createdAt: createdAt(),
});

/** Raw bytes (the logo image). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/**
 * A lab's brand (white label basics). Its own table, not columns on `tenants`, because the lab lookup
 * reads `tenants` on EVERY request and must stay small; the logo is only read when shown (and then cached).
 */
export const labBranding = pgTable('lab_branding', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  accent: text('accent'), // '#0f766e'; null = Labdost default
  phone: text('phone'), // shown to patients; null = sign-up phone
  address: text('address'),
  logo: bytea('logo'),
  logoMime: text('logo_mime'), // image/png | image/jpeg | image/webp (never SVG: it can carry scripts)
  logoVersion: integer('logo_version').notNull().default(0), // changes on every upload, so browsers re-download
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const branches = pgTable('branches', {
  id: id(),
  tenantId: tenantId(),
  parentId: uuid('parent_id'),
  name: text('name').notNull(),
  code: text('code').notNull(), // invoice prefix, e.g. MAIN
  isMain: boolean('is_main').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('branches_tenant_code').on(t.tenantId, t.code)]);

export const roles = pgTable('roles', {
  id: id(),
  tenantId: tenantId(),
  name: text('name').notNull(),
  isSystem: boolean('is_system').notNull().default(false), // starter roles
  permissions: text('permissions').array().notNull().default(sql`'{}'::text[]`),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('roles_tenant_name').on(t.tenantId, t.name)]);

export const users = pgTable('users', {
  id: id(),
  tenantId: tenantId(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  phone: text('phone'),
  passwordHash: text('password_hash').notNull(),
  roleId: uuid('role_id').notNull().references(() => roles.id),
  isOwner: boolean('is_owner').notNull().default(false),
  active: boolean('active').notNull().default(true),
  totpSecret: text('totp_secret'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_tenant_email').on(t.tenantId, t.email)]);

/** Which branches a user works in (their data scope). */
export const userBranches = pgTable('user_branches', {
  userId: uuid('user_id').notNull().references(() => users.id),
  branchId: uuid('branch_id').notNull().references(() => branches.id),
  tenantId: tenantId(),
}, (t) => [primaryKey({ columns: [t.userId, t.branchId] })]);

/** Server-side login sessions: lets us cap devices and log someone out instantly. */
export const sessions = pgTable('sessions', {
  id: id(),
  tenantId: tenantId(),
  userId: uuid('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(), // the browser holds the token; we keep only its hash
  mfaPending: boolean('mfa_pending').notNull().default(false),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [index('sessions_user').on(t.userId)]);

/** Append-only: the app's database logins can INSERT and SELECT here, never UPDATE or DELETE. */
export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: tenantId(),
  actorType: text('actor_type').notNull(), // user | platform_admin | system
  actorId: uuid('actor_id'),
  action: text('action').notNull(), // e.g. user.created
  entity: text('entity'),
  entityId: text('entity_id'),
  reason: text('reason'),
  data: jsonb('data'),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('audit_tenant_at').on(t.tenantId, t.at)]);

// ---------------------------------------------------------------- subscription & quota

/**
 * 'active' terms are current or waiting to start: their dates decide which one applies now.
 * 'replaced' = closed early by an upgrade.
 */
export const subscriptionStatus = pgEnum('subscription_status', ['active', 'replaced']);

export type PlanSnapshot = {
  name: string; monthlyPricePaisa: number; invoicesPerMonth: number;
  branchLimit: number; userLimit: number; topupPricePaisa: number; topupPackSize: number;
};

/** One row per paid term. Copies (snapshots) the plan, so editing a plan never changes it. */
export const subscriptions = pgTable('subscriptions', {
  id: id(),
  tenantId: tenantId(),
  planId: uuid('plan_id').notNull().references(() => plans.id),
  plan: jsonb('plan').$type<PlanSnapshot>().notNull(),
  months: integer('months').notNull(),
  pricePaisa: integer('price_paisa').notNull(), // locked total for the term
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  status: subscriptionStatus('status').notNull(),
  /** Superadmin overrides of branch/user limits for this lab only. */
  limitOverrides: jsonb('limit_overrides').$type<{ branchLimit?: number; userLimit?: number }>(),
  createdAt: createdAt(),
});

/** The lab's invoice pool. `balance` always equals the sum of its ledger lines. */
export const quotaAccounts = pgTable('quota_accounts', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  balance: integer('balance').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});

export const ledgerKind = pgEnum('ledger_kind', [
  'purchase', 'topup', 'invoice', 'typo_refund', 'grant', 'restore', 'correction', 'expired',
]);

/** The bank statement of invoices: one line per change, never edited. */
export const quotaLedger = pgTable('quota_ledger', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: tenantId(),
  kind: ledgerKind('kind').notNull(),
  delta: integer('delta').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  subscriptionId: uuid('subscription_id'),
  refId: text('ref_id'), // e.g. invoice id
  reason: text('reason'),
  actorType: text('actor_type').notNull(),
  actorId: uuid('actor_id'),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ledger_tenant_at').on(t.tenantId, t.at)]);

export const receiptKind = pgEnum('receipt_kind', ['subscription', 'topup']);
export const receiptMethod = pgEnum('receipt_method', ['bank', 'jazzcash', 'easypaisa', 'complimentary']);
export const receiptStatus = pgEnum('receipt_status', ['submitted', 'verified', 'rejected']);

/** A lab says "I paid"; the superadmin verifies. 'complimentary' = free months given by us. */
export const paymentReceipts = pgTable('payment_receipts', {
  id: id(),
  tenantId: tenantId(),
  kind: receiptKind('kind').notNull(),
  planId: uuid('plan_id').references(() => plans.id),
  months: integer('months'),
  packs: integer('packs'),
  amountPaisa: integer('amount_paisa').notNull(),
  method: receiptMethod('method').notNull(),
  reference: text('reference'), // bank/JazzCash transaction id
  status: receiptStatus('status').notNull().default('submitted'),
  submittedBy: uuid('submitted_by'),
  reviewedBy: uuid('reviewed_by'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  note: text('note'),
  createdAt: createdAt(),
});
