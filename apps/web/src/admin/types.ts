import type { LedgerLine, Plan } from '@/lib/types';
export type { Plan, LedgerLine };

export type AdminLab = {
  id: string; slug: string; name: string; status: 'pending_payment' | 'active' | 'expired' | 'suspended'; phone: string;
  balance: number | null; poolExpiresAt: string | null; createdAt: string;
};
export type AdminReceipt = {
  id: string; tenantId: string; kind: 'subscription' | 'topup'; months: number | null; packs: number | null; amountPaisa: number;
  method: string; reference: string | null; status: 'submitted' | 'verified' | 'rejected'; note: string | null; createdAt: string;
  labName?: string; labSlug?: string; planName?: string | null; planId?: string | null;
};
export type AdminTerm = {
  id: string; months: number; pricePaisa: number; startsAt: string; endsAt: string; status: 'active' | 'replaced';
  plan: { name: string; invoicesPerMonth: number; branchLimit: number; userLimit: number };
};
export type LabDetail = {
  lab: AdminLab & { city: string | null }; balance: number; poolExpiresAt: string | null;
  terms: AdminTerm[]; ledger: LedgerLine[]; receipts: AdminReceipt[];
};
