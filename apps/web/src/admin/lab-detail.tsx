import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarPlus, Gift, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { api, dateTime, messageOf, rupees, shortDate } from '@/lib/api';
import { Page } from '@/components/page';
import { Field, NativeSelect, Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { StatusPill } from './labs';
import type { LabDetail, Plan } from './types';

const KIND: Record<string, string> = {
  purchase: 'Plan', topup: 'Top-up', invoice: 'Invoice', typo_refund: 'Typo refund',
  grant: 'Granted', restore: 'Restored', correction: 'Correction', expired: 'Expired',
};

export function LabDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['lab', id], queryFn: () => api<LabDetail>(`/admin/tenants/${id}`) });
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<Plan[]>('/admin/plans') });
  // Public plans first, so the default for free months is never a special private deal by accident.
  const usable = (plans.data ?? []).filter((p) => p.visibility !== 'retired')
    .sort((a, b) => Number(a.visibility === 'private') - Number(b.visibility === 'private'));

  const [comp, setComp] = useState({ planId: '', months: 1, reason: '' });
  const [adj, setAdj] = useState({ kind: 'grant' as 'grant' | 'restore' | 'correction', amount: 50, reason: '' });
  const [ext, setExt] = useState({ days: 7, reason: '' });

  const after = (msg: string, reset: () => void) => ({
    onSuccess: () => { toast.success(msg); reset(); qc.invalidateQueries({ queryKey: ['lab', id] }); qc.invalidateQueries({ queryKey: ['labs'] }); },
    onError: (e: unknown) => toast.error(messageOf(e)),
  });
  const giveComp = useMutation({ mutationFn: () => api(`/admin/tenants/${id}/complimentary`, { method: 'POST', body: { ...comp, planId: comp.planId || usable[0]?.id } }), ...after('Free months given', () => setComp({ ...comp, reason: '' })) });
  const doAdjust = useMutation({ mutationFn: () => api(`/admin/tenants/${id}/adjust`, { method: 'POST', body: adj }), ...after('Invoices adjusted', () => setAdj({ ...adj, reason: '' })) });
  const doExtend = useMutation({ mutationFn: () => api(`/admin/tenants/${id}/extend`, { method: 'POST', body: ext }), ...after('Plan end date extended', () => setExt({ ...ext, reason: '' })) });

  if (!q.data) return null;
  const d = q.data;
  const current = d.terms.find((t) => t.status === 'active' && new Date(t.startsAt) <= new Date() && new Date(t.endsAt) > new Date());
  const compPlan = usable.find((p) => p.id === (comp.planId || usable[0]?.id));

  return (
    <Page title={d.lab.name} description={`${d.lab.slug} · ${d.lab.phone}${d.lab.city ? ` · ${d.lab.city}` : ''} · signed up ${shortDate(d.lab.createdAt)}`}
      actions={<Button variant="outline" asChild><Link to="/labs"><ArrowLeft className="size-4" /> All labs</Link></Button>}>
      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardHeader><CardDescription>Status</CardDescription><CardTitle><StatusPill status={d.lab.status} /></CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Invoices left</CardDescription><CardTitle className="text-2xl tabular-nums">{d.balance}</CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Current plan</CardDescription><CardTitle className="text-lg">{current ? `${current.plan.name} · ${current.months} mo` : 'None'}</CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Invoices expire</CardDescription><CardTitle className="text-lg">{shortDate(d.poolExpiresAt)}</CardTitle></CardHeader></Card>
      </div>

      {/* Actions. Every one needs a reason, which goes into the lab's history log. */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Gift className="size-4 text-primary" /> Give free months</CardTitle>
            <CardDescription>For trials or goodwill. Recorded as Rs 0, so revenue stays true.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); giveComp.mutate(); }}>
              <Field label="Plan"><NativeSelect value={comp.planId || usable[0]?.id || ''} onChange={(e) => setComp({ ...comp, planId: e.target.value })}>
                {usable.map((p) => <option key={p.id} value={p.id}>{p.name}{p.visibility === 'private' ? ' (private)' : ''}</option>)}
              </NativeSelect></Field>
              <Field label="Months"><Input type="number" min={compPlan?.minMonths ?? 1} max={compPlan?.maxMonths ?? 12} value={comp.months} onChange={(e) => setComp({ ...comp, months: Number(e.target.value) })} /></Field>
              <Field label="Reason"><Input value={comp.reason} onChange={(e) => setComp({ ...comp, reason: e.target.value })} required minLength={3} placeholder="e.g. 1-month trial" /></Field>
              <Button type="submit" disabled={giveComp.isPending || usable.length === 0}>Give {comp.months} month(s)</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><SlidersHorizontal className="size-4 text-primary" /> Adjust invoices</CardTitle>
            <CardDescription>Add free invoices, restore wrongly used ones, or take some back.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); doAdjust.mutate(); }}>
              <Field label="Type"><NativeSelect value={adj.kind} onChange={(e) => setAdj({ ...adj, kind: e.target.value as typeof adj.kind })}>
                <option value="grant">Grant (add free invoices)</option><option value="restore">Restore (give back expired/used)</option><option value="correction">Correction (subtract)</option>
              </NativeSelect></Field>
              <Field label="How many invoices"><Input type="number" min={1} value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: Number(e.target.value) })} /></Field>
              <Field label="Reason"><Input value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} required minLength={3} /></Field>
              <Button type="submit" variant={adj.kind === 'correction' ? 'destructive' : 'default'} disabled={doAdjust.isPending}>{adj.kind === 'correction' ? `Subtract ${adj.amount}` : `Add ${adj.amount}`}</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarPlus className="size-4 text-primary" /> Extend plan end</CardTitle>
            <CardDescription>Push the end date out (up to 90 days), e.g. when a payment is delayed.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); doExtend.mutate(); }}>
              <Field label="Days"><Input type="number" min={1} max={90} value={ext.days} onChange={(e) => setExt({ ...ext, days: Number(e.target.value) })} /></Field>
              <Field label="Reason"><Input value={ext.reason} onChange={(e) => setExt({ ...ext, reason: e.target.value })} required minLength={3} /></Field>
              <Button type="submit" disabled={doExtend.isPending || !current}>Extend {ext.days} days</Button>
              {!current && <p className="text-xs text-muted-foreground">Needs an active plan first.</p>}
            </form>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="terms" className="mt-6">
        <TabsList><TabsTrigger value="terms">Terms</TabsTrigger><TabsTrigger value="ledger">Invoice ledger</TabsTrigger><TabsTrigger value="payments">Payments</TabsTrigger></TabsList>
        <TabsContent value="terms" className="mt-4">
          <Card className="overflow-hidden p-0"><Table>
            <TableHeader className={thead}><TableRow><TableHead>Plan</TableHead><TableHead>Months</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead className="text-right">Price</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{d.terms.map((t) => (
              <TableRow key={t.id}><TableCell className="font-medium">{t.plan.name}</TableCell><TableCell>{t.months}</TableCell><TableCell>{shortDate(t.startsAt)}</TableCell><TableCell>{shortDate(t.endsAt)}</TableCell>
                <TableCell className="text-right tabular-nums">{rupees(t.pricePaisa)}</TableCell><TableCell>{t.status === 'active' ? <Pill tone="green">active</Pill> : <Pill tone="grey">replaced</Pill>}</TableCell></TableRow>
            ))}</TableBody>
          </Table></Card>
        </TabsContent>
        <TabsContent value="ledger" className="mt-4">
          <Card className="overflow-hidden p-0"><Table>
            <TableHeader className={thead}><TableRow><TableHead>When</TableHead><TableHead>What</TableHead><TableHead className="text-right">Change</TableHead><TableHead className="text-right">Left after</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
            <TableBody>{d.ledger.map((l) => (
              <TableRow key={l.id}><TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(l.at)}</TableCell><TableCell>{KIND[l.kind] ?? l.kind}</TableCell>
                <TableCell className={cn('text-right tabular-nums font-medium', l.delta > 0 ? 'text-emerald-600' : 'text-red-600')}>{l.delta > 0 ? '+' : ''}{l.delta}</TableCell>
                <TableCell className="text-right tabular-nums">{l.balanceAfter}</TableCell><TableCell className="text-muted-foreground">{l.reason ?? ''}</TableCell></TableRow>
            ))}</TableBody>
          </Table></Card>
        </TabsContent>
        <TabsContent value="payments" className="mt-4">
          <Card className="overflow-hidden p-0"><Table>
            <TableHeader className={thead}><TableRow><TableHead>Date</TableHead><TableHead>For</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Method</TableHead><TableHead>Reference</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{d.receipts.map((r) => (
              <TableRow key={r.id}><TableCell>{shortDate(r.createdAt)}</TableCell><TableCell>{r.kind === 'subscription' ? `${r.months} month plan` : `${r.packs} pack(s)`}</TableCell>
                <TableCell className="text-right tabular-nums">{rupees(r.amountPaisa)}</TableCell><TableCell className="capitalize">{r.method}</TableCell><TableCell className="text-muted-foreground">{r.reference ?? r.note ?? ''}</TableCell>
                <TableCell>{r.status === 'verified' ? <Pill tone="green">verified</Pill> : r.status === 'rejected' ? <Pill tone="red">rejected</Pill> : <Pill tone="amber">waiting</Pill>}</TableCell></TableRow>
            ))}</TableBody>
          </Table></Card>
        </TabsContent>
      </Tabs>
    </Page>
  );
}
