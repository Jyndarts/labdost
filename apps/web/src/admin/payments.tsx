import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, dateTime, messageOf, rupees } from '@/lib/api';
import { Page, Empty } from '@/components/page';
import { Field, Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { AdminReceipt } from './types';

const forWhat = (r: AdminReceipt) => r.kind === 'subscription' ? `${r.planName ?? 'Plan'} · ${r.months} month${r.months === 1 ? '' : 's'}` : `Top-up · ${r.packs} pack${r.packs === 1 ? '' : 's'}`;

/** The payments inbox: match each receipt with your bank / JazzCash / Easypaisa statement, then verify or reject. */
export function PaymentsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<'submitted' | 'verified' | 'rejected'>('submitted');
  const list = useQuery({ queryKey: ['receipts', status], queryFn: () => api<AdminReceipt[]>(`/admin/receipts?status=${status}`) });
  const [verifying, setVerifying] = useState<AdminReceipt | null>(null);
  const [rejecting, setRejecting] = useState<AdminReceipt | null>(null);
  const [note, setNote] = useState('');
  const done = (msg: string) => { toast.success(msg); setVerifying(null); setRejecting(null); setNote(''); qc.invalidateQueries({ queryKey: ['receipts'] }); qc.invalidateQueries({ queryKey: ['labs'] }); };

  const verify = useMutation({
    mutationFn: (r: AdminReceipt) => api(`/admin/receipts/${r.id}/verify`, { method: 'POST' }),
    onSuccess: () => done('Verified: the plan / top-up is active now'), onError: (e) => toast.error(messageOf(e)),
  });
  const reject = useMutation({
    mutationFn: (r: AdminReceipt) => api(`/admin/receipts/${r.id}/reject`, { method: 'POST', body: { note } }),
    onSuccess: () => done('Rejected. The lab sees your note.'), onError: (e) => toast.error(messageOf(e)),
  });

  return (
    <Page title="Payments" description="Check each one against your statement before verifying. Verifying switches the plan on immediately.">
      <Tabs value={status} onValueChange={(v) => setStatus(v as typeof status)} className="mb-4">
        <TabsList><TabsTrigger value="submitted">Waiting</TabsTrigger><TabsTrigger value="verified">Verified</TabsTrigger><TabsTrigger value="rejected">Rejected</TabsTrigger></TabsList>
      </Tabs>
      {list.data?.length === 0 ? <Empty title={status === 'submitted' ? 'No payments waiting. All clear.' : 'Nothing here yet.'} /> : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className={thead}>
              <TableRow><TableHead>Sent</TableHead><TableHead>Lab</TableHead><TableHead>For</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Method</TableHead><TableHead>Transaction ID</TableHead><TableHead className="text-right">{status === 'submitted' ? 'Action' : 'Note'}</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {list.data?.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(r.createdAt)}</TableCell>
                  <TableCell><Link className="font-medium hover:underline" to={`/labs/${r.tenantId}`}>{r.labName}</Link><div className="text-xs text-muted-foreground">{r.labSlug}</div></TableCell>
                  <TableCell>{forWhat(r)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{rupees(r.amountPaisa)}</TableCell>
                  <TableCell className="capitalize">{r.method === 'complimentary' ? <Pill tone="blue">complimentary</Pill> : r.method}</TableCell>
                  <TableCell><code className="text-xs">{r.reference ?? '—'}</code></TableCell>
                  <TableCell className="text-right">
                    {status === 'submitted' ? (
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setRejecting(r)}>Reject</Button>
                        <Button size="sm" onClick={() => setVerifying(r)}>Verify</Button>
                      </div>
                    ) : <span className="text-xs text-muted-foreground">{r.note ?? ''}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={!!verifying} onOpenChange={(o) => !o && setVerifying(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verify this payment?</DialogTitle>
            <DialogDescription>Only if <b>{verifying && rupees(verifying.amountPaisa)}</b> with transaction ID <b>{verifying?.reference}</b> is in your statement.</DialogDescription>
          </DialogHeader>
          <p className="text-sm">{verifying?.labName} gets: <b>{verifying && forWhat(verifying)}</b>. This can’t be undone from here (use an invoice correction if needed).</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifying(null)}>Cancel</Button>
            <Button disabled={verify.isPending} onClick={() => verifying && verify.mutate(verifying)}>Yes, money received</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject payment from {rejecting?.labName}</DialogTitle>
            <DialogDescription>The lab sees this note on its Subscription page.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (rejecting) reject.mutate(rejecting); }}>
            <Field label="Note to the lab" htmlFor="rn"><Input id="rn" value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} placeholder="e.g. Transaction ID not found in our account" autoFocus /></Field>
            <DialogFooter><Button type="submit" variant="destructive" disabled={reject.isPending}>Reject payment</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
