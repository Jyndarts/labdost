import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, messageOf, shortDate } from '@/lib/api';
import { Page, Empty } from '@/components/page';
import { Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { AdminLab } from './types';

export function StatusPill({ status }: { status: AdminLab['status'] }) {
  const map = { active: ['green', 'Active'], pending_payment: ['amber', 'Waiting for payment'], expired: ['red', 'Expired'], suspended: ['grey', 'Suspended'] } as const;
  const [tone, label] = map[status];
  return <Pill tone={tone}>{label}</Pill>;
}

export function LabsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const labs = useQuery({ queryKey: ['labs'], queryFn: () => api<AdminLab[]>('/admin/tenants') });
  const [q, setQ] = useState('');
  const shown = (labs.data ?? []).filter((l) => (l.name + l.slug + l.phone).toLowerCase().includes(q.toLowerCase()));

  // Normally a daily automatic job (scheduled later); this button runs it by hand.
  const expire = useMutation({
    mutationFn: () => api<{ labs: number; invoicesExpired: number }>('/admin/jobs/expire', { method: 'POST' }),
    onSuccess: (r) => { toast.success(`Expiry check done: ${r.labs} lab(s), ${r.invoicesExpired} invoices expired`); qc.invalidateQueries({ queryKey: ['labs'] }); },
    onError: (e) => toast.error(messageOf(e)),
  });

  return (
    <Page title="Labs" description={`${labs.data?.length ?? 0} labs signed up`}
      actions={<Button variant="outline" onClick={() => expire.mutate()} disabled={expire.isPending}>Run expiry check</Button>}>
      <Input placeholder="Search name, address or phone…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4 max-w-sm" />
      {shown.length === 0 ? <Empty title="No labs found." /> : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className={thead}><TableRow><TableHead>Lab</TableHead><TableHead>Phone</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Invoices left</TableHead><TableHead>Plan ends</TableHead><TableHead>Signed up</TableHead></TableRow></TableHeader>
            <TableBody>
              {shown.map((l) => (
                <TableRow key={l.id} className="cursor-pointer" onClick={() => nav(`/labs/${l.id}`)}>
                  <TableCell><div className="font-medium">{l.name}</div><div className="text-xs text-muted-foreground">{l.slug}</div></TableCell>
                  <TableCell>{l.phone}</TableCell>
                  <TableCell><StatusPill status={l.status} /></TableCell>
                  <TableCell className="text-right tabular-nums">{l.balance ?? 0}</TableCell>
                  <TableCell>{shortDate(l.poolExpiresAt)}</TableCell>
                  <TableCell className="text-muted-foreground">{shortDate(l.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Page>
  );
}
