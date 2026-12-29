import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf, rupees } from '@/lib/api';
import { Page, Empty } from '@/components/page';
import { Field, NativeSelect, Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { AdminLab, Plan } from './types';

/** The form works in rupees; the server stores paisa (Rs 1 = 100 paisa) so money is always whole numbers. */
type Form = {
  id?: string; name: string; price: number; invoicesPerMonth: number; branchLimit: number; userLimit: number;
  topupPrice: number; topupPackSize: number; minMonths: number; maxMonths: number; discounts: Record<string, number>;
  visibility: Plan['visibility'];
};
const blank: Form = { name: '', price: 1500, invoicesPerMonth: 350, branchLimit: 2, userLimit: 5, topupPrice: 5, topupPackSize: 50, minMonths: 1, maxMonths: 12, discounts: {}, visibility: 'public' };
const toForm = (p: Plan): Form => ({
  id: p.id, name: p.name, price: p.monthlyPricePaisa / 100, invoicesPerMonth: p.invoicesPerMonth, branchLimit: p.branchLimit, userLimit: p.userLimit,
  topupPrice: p.topupPricePaisa / 100, topupPackSize: p.topupPackSize, minMonths: p.minMonths, maxMonths: p.maxMonths, discounts: p.discounts, visibility: p.visibility,
});

export function PlansPage() {
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<Plan[]>('/admin/plans') });
  const [f, setF] = useState<Form | null>(null);
  const num = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f!, [k]: Number(e.target.value) });

  const save = useMutation({
    mutationFn: () => {
      const discounts = Object.fromEntries(Object.entries(f!.discounts).filter(([m, v]) => v > 0 && +m >= f!.minMonths && +m <= f!.maxMonths));
      const body = {
        name: f!.name, monthlyPricePaisa: Math.round(f!.price * 100), invoicesPerMonth: f!.invoicesPerMonth, branchLimit: f!.branchLimit,
        userLimit: f!.userLimit, topupPricePaisa: Math.round(f!.topupPrice * 100), topupPackSize: f!.topupPackSize,
        minMonths: f!.minMonths, maxMonths: f!.maxMonths, discounts, visibility: f!.visibility,
      };
      return f!.id ? api(`/admin/plans/${f!.id}`, { method: 'PATCH', body }) : api('/admin/plans', { method: 'POST', body });
    },
    onSuccess: () => { toast.success('Plan saved. Labs already on it keep their old terms until they renew.'); setF(null); qc.invalidateQueries({ queryKey: ['plans'] }); },
    onError: (e) => toast.error(messageOf(e)),
  });

  return (
    <Page title="Plans" description="Changes apply to new purchases only: every term keeps a copy of the plan as it was when bought."
      actions={<Button onClick={() => setF(blank)}><Plus className="size-4" /> New plan</Button>}>
      {plans.data?.length === 0 ? <Empty title="No plans yet." hint="Create Starter first: Rs 1,500 for 350 invoices." /> : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className={thead}><TableRow><TableHead>Plan</TableHead><TableHead className="text-right">Per month</TableHead><TableHead className="text-right">Invoices / month</TableHead><TableHead className="text-right">Centers</TableHead><TableHead className="text-right">Staff</TableHead><TableHead className="text-right">Top-up</TableHead><TableHead>Months</TableHead><TableHead>Who sees it</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {plans.data?.map((p) => (
                <TableRow key={p.id} className={p.visibility === 'retired' ? 'opacity-50' : ''}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{rupees(p.monthlyPricePaisa)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.invoicesPerMonth}</TableCell>
                  <TableCell className="text-right">{p.branchLimit}</TableCell>
                  <TableCell className="text-right">{p.userLimit}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{rupees(p.topupPricePaisa)} × {p.topupPackSize}</TableCell>
                  <TableCell>{p.minMonths}–{p.maxMonths}{Object.keys(p.discounts).length > 0 && <span className="ml-1 text-xs text-emerald-600">discounts</span>}</TableCell>
                  <TableCell>{p.visibility === 'public' ? <Pill tone="green">All labs</Pill> : p.visibility === 'private' ? <Pill tone="blue">Chosen labs</Pill> : <Pill tone="grey">Retired</Pill>}</TableCell>
                  <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setF(toForm(p))}>Edit</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={!!f} onOpenChange={(o) => !o && setF(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{f?.id ? `Edit ${f.name}` : 'New plan'}</DialogTitle>
            <DialogDescription>Prices in rupees.</DialogDescription>
          </DialogHeader>
          {f && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" htmlFor="pn"><Input id="pn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
                <Field label="Who can see it">
                  <NativeSelect value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value as Form['visibility'] })}>
                    <option value="public">All labs (public)</option><option value="private">Only labs I choose (private)</option><option value="retired">Nobody (retired)</option>
                  </NativeSelect>
                </Field>
                <Field label="Price per month (Rs)"><Input type="number" min={0} value={f.price} onChange={num('price')} required /></Field>
                <Field label="Invoices per month"><Input type="number" min={1} value={f.invoicesPerMonth} onChange={num('invoicesPerMonth')} required /></Field>
                <Field label="Collection centers (incl. main lab)"><Input type="number" min={1} value={f.branchLimit} onChange={num('branchLimit')} required /></Field>
                <Field label="Staff logins (doctors are free)"><Input type="number" min={1} value={f.userLimit} onChange={num('userLimit')} required /></Field>
                <Field label="Top-up price per invoice (Rs)"><Input type="number" min={0} step="0.5" value={f.topupPrice} onChange={num('topupPrice')} required /></Field>
                <Field label="Top-up pack size"><Input type="number" min={1} value={f.topupPackSize} onChange={num('topupPackSize')} required /></Field>
                <Field label="Shortest term (months)"><Input type="number" min={1} max={12} value={f.minMonths} onChange={num('minMonths')} required /></Field>
                <Field label="Longest term (months)"><Input type="number" min={f.minMonths} max={12} value={f.maxMonths} onChange={num('maxMonths')} required /></Field>
              </div>
              <Field label="Discount by term length (%)" hint="Leave 0 for no discount. Starts at 0 for every length (your decision).">
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {Array.from({ length: f.maxMonths - f.minMonths + 1 }, (_, i) => f.minMonths + i).filter((m) => m > 1).map((m) => (
                    <label key={m} className="grid gap-1 text-xs text-muted-foreground">{m} mo
                      <Input type="number" min={0} max={90} value={f.discounts[String(m)] ?? 0} onChange={(e) => setF({ ...f, discounts: { ...f.discounts, [m]: Number(e.target.value) } })} />
                    </label>
                  ))}
                </div>
              </Field>
              {f.id && f.visibility === 'private' && <PrivateAccess planId={f.id} />}
              {!f.id && f.visibility === 'private' && <p className="text-xs text-muted-foreground">Save first, then open Edit to choose which labs can see it.</p>}
              <DialogFooter><Button type="submit" disabled={save.isPending}>Save plan</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}

/** A private plan is locked to specific labs (e.g. a hospital chain's custom deal). */
function PrivateAccess({ planId }: { planId: string }) {
  const qc = useQueryClient();
  const access = useQuery({ queryKey: ['plan-access', planId], queryFn: () => api<{ tenantId: string; name: string; slug: string }[]>(`/admin/plans/${planId}/access`) });
  const labs = useQuery({ queryKey: ['labs'], queryFn: () => api<AdminLab[]>('/admin/tenants') });
  const [pick, setPick] = useState('');
  const has = new Set(access.data?.map((a) => a.tenantId));
  const refresh = () => qc.invalidateQueries({ queryKey: ['plan-access', planId] });
  const grant = useMutation({ mutationFn: (t: string) => api(`/admin/plans/${planId}/access/${t}`, { method: 'POST' }), onSuccess: () => { setPick(''); refresh(); }, onError: (e) => toast.error(messageOf(e)) });
  const revoke = useMutation({ mutationFn: (t: string) => api(`/admin/plans/${planId}/access/${t}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e) => toast.error(messageOf(e)) });

  return (
    <div className="rounded-md border p-3">
      <p className="mb-2 text-sm font-medium">Labs that can see this plan</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {access.data?.length === 0 && <span className="text-sm text-muted-foreground">None yet.</span>}
        {access.data?.map((a) => (
          <span key={a.tenantId} className="inline-flex items-center gap-1 rounded-full bg-sky-100 py-0.5 pr-1 pl-2.5 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-200">
            {a.name}<button type="button" aria-label={`Remove ${a.name}`} className="rounded-full p-0.5 hover:bg-sky-200 dark:hover:bg-sky-900" onClick={() => revoke.mutate(a.tenantId)}><X className="size-3" /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Choose a lab…</option>
          {labs.data?.filter((l) => !has.has(l.id)).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.slug})</option>)}
        </NativeSelect>
        <Button type="button" variant="outline" disabled={!pick || grant.isPending} onClick={() => grant.mutate(pick)}>Add</Button>
      </div>
    </div>
  );
}
