import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf, rupees, shortDate, dateTime } from '@/lib/api';
import type { Plan, SubscriptionOverview } from '@/lib/types';
import { Page, Empty } from '@/components/page';
import { Field, NativeSelect, Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Same formula as the server (apps/api/src/domain/pricing.ts). This is a preview only: the server recomputes the price. */
function preview(plan: Plan, months: number) {
  const pct = plan.discounts[String(months)] ?? 0;
  return { price: Math.round((plan.monthlyPricePaisa * months * (100 - pct)) / 100), pct, invoices: plan.invoicesPerMonth * months };
}

const KIND_LABEL: Record<string, string> = {
  purchase: 'Plan bought', topup: 'Top-up', invoice: 'Invoice created', typo_refund: 'Invoice refunded (typo)',
  grant: 'Added by Labdost', restore: 'Restored by Labdost', correction: 'Correction', expired: 'Expired (plan ended)',
};

type PayIntent = { kind: 'subscription'; plan: Plan; months: number } | { kind: 'topup'; packs: number };

export function SubscriptionPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['subscription'], queryFn: () => api<SubscriptionOverview>('/subscription') });
  const [monthsByPlan, setMonthsByPlan] = useState<Record<string, number>>({});
  const [pay, setPay] = useState<PayIntent | null>(null);
  const [method, setMethod] = useState('bank');
  const [reference, setReference] = useState('');
  const [packs, setPacks] = useState(1);

  const submit = useMutation({
    mutationFn: () => api('/subscription/receipts', {
      method: 'POST',
      body: pay!.kind === 'subscription'
        ? { kind: 'subscription', planId: pay!.plan.id, months: pay!.months, method, reference }
        : { kind: 'topup', packs: pay!.packs, method, reference },
    }),
    onSuccess: () => {
      toast.success('Receipt sent. Labdost will check it and activate it, usually within a few hours.');
      setPay(null); setReference('');
      qc.invalidateQueries({ queryKey: ['subscription'] });
    },
    onError: (e) => toast.error(messageOf(e)),
  });

  if (!q.data) return null;
  const d = q.data;
  const cur = d.current;
  const pending = d.receipts.filter((r) => r.status === 'submitted');
  const topupPlan = cur?.plan;

  return (
    <Page title="Subscription" description="Your plan, invoices left and payments.">
      {/* Summary row */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader><CardDescription>Invoices left</CardDescription><CardTitle className="text-3xl tabular-nums">{d.balance}</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">Unused invoices carry over if you renew before {shortDate(d.poolExpiresAt)}.</CardContent>
        </Card>
        <Card>
          <CardHeader><CardDescription>Current plan</CardDescription><CardTitle className="text-xl">{cur ? cur.plan.name : 'None'}</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {cur ? <>{cur.months} month{cur.months > 1 ? 's' : ''} · {shortDate(cur.startsAt)} → {shortDate(cur.endsAt)}<br />{cur.plan.branchLimit} centers · {cur.plan.userLimit} staff</> : 'Choose a plan below to start.'}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardDescription>Next term</CardDescription><CardTitle className="text-xl">{d.upcoming[0] ? d.upcoming[0].plan.name : '—'}</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {d.upcoming[0] ? `Starts ${shortDate(d.upcoming[0].startsAt)}` : pending.length ? `${pending.length} payment(s) waiting for Labdost to check.` : 'Renew early: nothing is lost.'}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="plans" className="mt-6">
        <TabsList>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="topup" disabled={!cur}>Top-up</TabsTrigger>
          <TabsTrigger value="usage">Invoice usage</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.plans.map((p) => {
              const months = monthsByPlan[p.id] ?? p.minMonths;
              const pr = preview(p, months);
              const isCurrent = cur?.plan.name === p.name;
              return (
                <Card key={p.id} className={cn(isCurrent && 'ring-2 ring-primary')}>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between text-base">{p.name} {p.visibility === 'private' && <Pill tone="blue">Made for you</Pill>}</CardTitle>
                    <CardDescription><span className="text-2xl font-semibold text-foreground">{rupees(p.monthlyPricePaisa)}</span> / month</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 text-sm">
                    <ul className="grid gap-1">
                      {[`${p.invoicesPerMonth} invoices a month`, `${p.branchLimit} collection center${p.branchLimit > 1 ? 's' : ''}`, `${p.userLimit} staff logins`, `Extra invoices: ${rupees(p.topupPricePaisa)} each, packs of ${p.topupPackSize}`, 'Doctor logins free'].map((t) => (
                        <li key={t} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{t}</li>
                      ))}
                    </ul>
                    <Field label="How many months?">
                      <NativeSelect value={months} onChange={(e) => setMonthsByPlan({ ...monthsByPlan, [p.id]: Number(e.target.value) })}>
                        {Array.from({ length: p.maxMonths - p.minMonths + 1 }, (_, i) => p.minMonths + i).map((m) => {
                          const pct = p.discounts[String(m)] ?? 0;
                          return <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}{pct ? ` (save ${pct}%)` : ''}</option>;
                        })}
                      </NativeSelect>
                    </Field>
                    <div className="flex items-baseline justify-between rounded-md bg-muted px-3 py-2">
                      <span>{pr.invoices.toLocaleString()} invoices</span>
                      <b className="text-base">{rupees(pr.price)}</b>
                    </div>
                    <Button onClick={() => setPay({ kind: 'subscription', plan: p, months })}>{cur ? (isCurrent ? 'Renew' : 'Switch to this plan') : 'Choose this plan'}</Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="topup" className="mt-4">
          {topupPlan && (
            <Card className="max-w-md">
              <CardHeader>
                <CardTitle className="text-base">Buy extra invoices</CardTitle>
                <CardDescription>Packs of {topupPlan.topupPackSize} at {rupees(topupPlan.topupPricePaisa)} each. They last until your plan ends (or longer, if you renew on time).</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                <Field label="Packs"><Input type="number" min={1} max={100} value={packs} onChange={(e) => setPacks(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="w-28" /></Field>
                <div className="flex items-baseline justify-between rounded-md bg-muted px-3 py-2 text-sm">
                  <span>{packs * topupPlan.topupPackSize} invoices</span><b>{rupees(packs * topupPlan.topupPackSize * topupPlan.topupPricePaisa)}</b>
                </div>
                <Button onClick={() => setPay({ kind: 'topup', packs })}>I want this top-up</Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="usage" className="mt-4">
          {d.ledger.length === 0 ? <Empty title="No invoice movements yet." /> : (
            <Card className="overflow-hidden p-0">
              <Table>
                <TableHeader className={thead}><TableRow><TableHead>When</TableHead><TableHead>What</TableHead><TableHead className="text-right">Change</TableHead><TableHead className="text-right">Left after</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d.ledger.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(l.at)}</TableCell>
                      <TableCell>{KIND_LABEL[l.kind] ?? l.kind}</TableCell>
                      <TableCell className={cn('text-right tabular-nums font-medium', l.delta > 0 ? 'text-emerald-600' : 'text-red-600')}>{l.delta > 0 ? '+' : ''}{l.delta}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.balanceAfter}</TableCell>
                      <TableCell className="text-muted-foreground">{l.reason ?? ''}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          {d.receipts.length === 0 ? <Empty title="No payments yet." /> : (
            <Card className="overflow-hidden p-0">
              <Table>
                <TableHeader className={thead}><TableRow><TableHead>Date</TableHead><TableHead>For</TableHead><TableHead>Amount</TableHead><TableHead>Paid by</TableHead><TableHead>Reference</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d.receipts.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">{shortDate(r.createdAt)}</TableCell>
                      <TableCell>{r.kind === 'subscription' ? `${r.months} month plan` : `${r.packs} top-up pack(s)`}</TableCell>
                      <TableCell className="tabular-nums">{rupees(r.amountPaisa)}</TableCell>
                      <TableCell className="capitalize">{r.method}</TableCell>
                      <TableCell className="text-muted-foreground">{r.reference}</TableCell>
                      <TableCell>
                        {r.status === 'verified' ? <Pill tone="green">Verified</Pill> : r.status === 'rejected' ? <Pill tone="red">Rejected</Pill> : <Pill tone="amber">Waiting for check</Pill>}
                        {r.note && <div className="mt-1 text-xs text-muted-foreground">{r.note}</div>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* "I have paid" — manual payment (bank / JazzCash / Easypaisa), verified by the superadmin. */}
      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send your payment</DialogTitle>
            <DialogDescription>
              {pay?.kind === 'subscription'
                ? <>Pay <b>{rupees(preview(pay.plan, pay.months).price)}</b> for <b>{pay.plan.name}</b>, {pay.months} month(s).</>
                : pay && topupPlan ? <>Pay <b>{rupees(pay.packs * topupPlan.topupPackSize * topupPlan.topupPricePaisa)}</b> for {pay.packs * topupPlan.topupPackSize} extra invoices.</> : null}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border bg-muted/50 p-3 text-sm">
            <p className="font-medium">Labdost payment accounts</p>
            <p className="text-muted-foreground">Bank / JazzCash / Easypaisa details will be shown here (set by Labdost before launch).</p>
          </div>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
            <Field label="Paid with">
              <NativeSelect value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="bank">Bank transfer</option><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option>
              </NativeSelect>
            </Field>
            <Field label="Transaction ID" htmlFor="ref" hint="From your bank or wallet SMS. Labdost matches it with the payment.">
              <Input id="ref" value={reference} onChange={(e) => setReference(e.target.value)} required minLength={3} maxLength={100} />
            </Field>
            <DialogFooter><Button type="submit" disabled={submit.isPending}>I have paid</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
