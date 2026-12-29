/** Shapes of what the server returns (kept in step with apps/api by hand for now). */
export type PublicConfig = { demoMode: boolean; labFrom: 'subdomain' | 'header'; baseDomain: string };
export type Me = {
  plan: { endsAt: string | null; balance: number; termInvoices: number; termMonths: number };
  lab: { name: string; slug: string; status: 'pending_payment' | 'active' | 'expired' | 'suspended' };
  user: { id: string; name: string; isOwner: boolean };
  role: string; permissions: string[]; branches: { id: string; name: string; code: string }[];
};
export type Branch = { id: string; name: string; code: string; isMain: boolean; active: boolean; parentId: string | null };
export type Role = { id: string; name: string; isSystem: boolean; permissions: string[] };
export type Staff = {
  id: string; name: string; email: string; phone: string | null; roleId: string;
  isOwner: boolean; active: boolean; totpEnabled: boolean;
};
export type Plan = {
  id: string; name: string; monthlyPricePaisa: number; invoicesPerMonth: number; branchLimit: number; userLimit: number;
  topupPricePaisa: number; topupPackSize: number; minMonths: number; maxMonths: number; discounts: Record<string, number>;
  visibility: 'public' | 'private' | 'retired';
};
export type Term = {
  id: string; months: number; pricePaisa: number; startsAt: string; endsAt: string; status: string;
  plan: { name: string; invoicesPerMonth: number; branchLimit: number; userLimit: number; topupPricePaisa: number; topupPackSize: number };
};
export type LedgerLine = { id: number; kind: string; delta: number; balanceAfter: number; reason: string | null; at: string };
export type Receipt = {
  id: string; kind: 'subscription' | 'topup'; months: number | null; packs: number | null; amountPaisa: number;
  method: string; reference: string | null; status: 'submitted' | 'verified' | 'rejected'; note: string | null; createdAt: string;
};
export type SubscriptionOverview = {
  status: Me['lab']['status']; balance: number; poolExpiresAt: string | null; current: Term | undefined;
  upcoming: Term[]; plans: Plan[]; ledger: LedgerLine[]; receipts: Receipt[];
};
export type AuditLine = {
  id: number; actorType: string; actorId: string | null; action: string; entity: string | null; reason: string | null;
  data: unknown; at: string;
};
export type Branding = { name: string; accent: string | null; phone: string | null; address: string | null; logoVersion: number | null };
