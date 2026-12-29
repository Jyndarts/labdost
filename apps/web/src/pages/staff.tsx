import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Plus, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf } from '@/lib/api';
import { useMe } from '@/lib/lab';
import type { Branch, Role, Staff } from '@/lib/types';
import { Page } from '@/components/page';
import { Field, NativeSelect, Pill, thead } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const blank = { name: '', email: '', phone: '', password: '', roleId: '', branchIds: [] as string[] };

export function StaffPage() {
  const me = useMe().data!;
  const qc = useQueryClient();
  const staff = useQuery({ queryKey: ['users'], queryFn: () => api<Staff[]>('/users') });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Role[]>('/roles') });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<Branch[]>('/branches') });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const roleName = (id: string) => roles.data?.find((r) => r.id === id)?.name ?? '—';
  const assignable = roles.data?.filter((r) => r.name !== 'Owner') ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });

  const create = useMutation({
    mutationFn: () => api('/users', { method: 'POST', body: { ...f, phone: f.phone || undefined } }),
    onSuccess: () => { toast.success('Staff member added'); setOpen(false); setF(blank); refresh(); },
    onError: (e) => toast.error(messageOf(e)),
  });
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { active?: boolean; roleId?: string } }) => api(`/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => { toast.success('Saved'); refresh(); },
    onError: (e) => toast.error(messageOf(e)),
  });

  function openAdd() {
    const main = branches.data?.find((b) => b.isMain);
    setF({ ...blank, roleId: assignable[0]?.id ?? '', branchIds: main ? [main.id] : [] });
    setOpen(true);
  }

  return (
    <Page title="Staff" description="Everyone who logs in. Each person has their own login, so the history log shows who did what."
      actions={<Button onClick={openAdd}><Plus className="size-4" /> Add staff</Button>}>
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader className={thead}>
            <TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>2-step</TableHead><TableHead>Status</TableHead><TableHead className="w-12" /></TableRow>
          </TableHeader>
          <TableBody>
            {staff.data?.map((u) => {
              const locked = u.isOwner || u.id === me.user.id;
              return (
                <TableRow key={u.id} className={u.active ? '' : 'opacity-60'}>
                  <TableCell className="font-medium">{u.name}</TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell>{u.isOwner ? <Pill tone="blue">Owner</Pill> : roleName(u.roleId)}</TableCell>
                  <TableCell>{u.totpEnabled ? <ShieldCheck className="size-4 text-emerald-600" aria-label="On" /> : <span className="text-xs text-muted-foreground">Off</span>}</TableCell>
                  <TableCell>{u.active ? <Pill tone="green">Active</Pill> : <Pill tone="grey">Inactive</Pill>}</TableCell>
                  <TableCell>
                    {!locked && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Actions"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Change role</DropdownMenuLabel>
                          {assignable.filter((r) => r.id !== u.roleId).map((r) => (
                            <DropdownMenuItem key={r.id} onClick={() => patch.mutate({ id: u.id, body: { roleId: r.id } })}>{r.name}</DropdownMenuItem>
                          ))}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant={u.active ? 'destructive' : 'default'} onClick={() => patch.mutate({ id: u.id, body: { active: !u.active } })}>
                            {u.active ? 'Deactivate (logs them out)' : 'Activate'}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add staff member</DialogTitle>
            <DialogDescription>Counts toward your plan’s staff limit. Give them the password in person.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="sname"><Input id="sname" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} autoFocus /></Field>
              <Field label="Phone (optional)" htmlFor="sphone"><Input id="sphone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            </div>
            <Field label="Email (used to log in)" htmlFor="semail"><Input id="semail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
            <Field label="Starting password" htmlFor="spw" hint="At least 10 characters."><Input id="spw" type="text" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} /></Field>
            <Field label="Role" htmlFor="srole">
              <NativeSelect id="srole" value={f.roleId} onChange={(e) => setF({ ...f, roleId: e.target.value })} required>
                {assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Works at">
              <div className="grid gap-2 rounded-md border p-3">
                {branches.data?.filter((b) => b.active).map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={f.branchIds.includes(b.id)} onCheckedChange={(c) => setF({
                      ...f, branchIds: c ? [...f.branchIds, b.id] : f.branchIds.filter((x) => x !== b.id),
                    })} />
                    {b.name}
                  </label>
                ))}
              </div>
            </Field>
            <DialogFooter><Button type="submit" disabled={create.isPending || f.branchIds.length === 0}>Add staff</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
