import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf } from '@/lib/api';
import { can, useMe } from '@/lib/lab';
import type { Branch } from '@/lib/types';
import { Page, Empty } from '@/components/page';
import { Field, Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

export function BranchesPage() {
  const me = useMe().data!;
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const create = useMutation({
    mutationFn: () => api('/branches', { method: 'POST', body: { name, code } }),
    onSuccess: () => {
      toast.success('Collection center added');
      setOpen(false); setName(''); setCode('');
      qc.invalidateQueries({ queryKey: ['branches'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(messageOf(e)),
  });

  return (
    <Page title="Collection Centers" description="Your main lab and its branches. Each has its own invoice prefix."
      actions={can(me, 'branches.manage') && <Button onClick={() => setOpen(true)}><Plus className="size-4" /> Add center</Button>}>
      {list.data?.length === 0 ? <Empty title="No collection centers yet." /> : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className={thead}>
              <TableRow><TableHead>Name</TableHead><TableHead>Invoice prefix</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {list.data?.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.name}</TableCell>
                  <TableCell><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{b.code}</code></TableCell>
                  <TableCell>{b.isMain ? <Pill tone="blue">Main lab</Pill> : 'Branch'}</TableCell>
                  <TableCell>{b.active ? <Pill tone="green">Active</Pill> : <Pill tone="grey">Inactive</Pill>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add collection center</DialogTitle>
            <DialogDescription>Counts toward your plan’s branch limit.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <Field label="Name" htmlFor="bname"><Input id="bname" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoFocus placeholder="e.g. Hasilpur Road Center" /></Field>
            <Field label="Invoice prefix" htmlFor="bcode" hint="2–8 letters or numbers. Invoices from this center start with it, e.g. HRC-000123.">
              <Input id="bcode" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} required minLength={2} maxLength={8} />
            </Field>
            <DialogFooter><Button type="submit" disabled={create.isPending}>Add center</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
