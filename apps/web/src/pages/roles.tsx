import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, messageOf } from '@/lib/api';
import { useMe } from '@/lib/lab';
import type { Role } from '@/lib/types';
import { Page } from '@/components/page';
import { Field } from '@/components/form-bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardAction } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

/** Permission keys look like "invoices.create": group them by the part before the dot. */
const GROUPS: Record<string, string> = {
  branches: 'Administration', users: 'Administration', roles: 'Administration', audit: 'Administration',
  subscription: 'Administration', settings: 'Administration', tests: 'Tests & prices',
  invoices: 'Reception', payments: 'Reception', patients: 'Reception',
  samples: 'Lab bench', results: 'Lab bench', reports: 'Reports',
  referrals: 'Money', finance: 'Money', analytics: 'Money',
};

export function RolesPage() {
  const me = useMe().data!;
  const qc = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Role[]>('/roles') });
  const catalog = useQuery({ queryKey: ['permissions'], queryFn: () => api<{ key: string; label: string }[]>('/permissions'), staleTime: Infinity });
  const [editing, setEditing] = useState<{ id?: string; name: string; permissions: string[] } | null>(null);

  const save = useMutation({
    mutationFn: () => editing!.id
      ? api(`/roles/${editing!.id}`, { method: 'PATCH', body: { name: editing!.name, permissions: editing!.permissions } })
      : api('/roles', { method: 'POST', body: { name: editing!.name, permissions: editing!.permissions } }),
    onSuccess: () => { toast.success('Role saved'); setEditing(null); qc.invalidateQueries({ queryKey: ['roles'] }); },
    onError: (e) => toast.error(messageOf(e)),
  });

  const grouped = Object.entries((catalog.data ?? []).reduce<Record<string, { key: string; label: string }[]>>((acc, p) => {
    const g = GROUPS[p.key.split('.')[0]] ?? 'Other';
    (acc[g] ??= []).push(p); return acc;
  }, {}));
  // You can only hand out powers you hold yourself (the server enforces this too).
  const mine = (k: string) => me.user.isOwner || me.permissions.includes(k);

  return (
    <Page title="Roles & permissions" description="A role is a set of permissions. Give each staff member one role."
      actions={<Button onClick={() => setEditing({ name: '', permissions: [] })}><Plus className="size-4" /> New role</Button>}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.data?.map((r) => {
          const isOwner = r.name === 'Owner';
          return (
            <Card key={r.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">{r.name} {isOwner && <Lock className="size-3.5 text-muted-foreground" />}</CardTitle>
                <CardDescription>{isOwner ? 'Every permission, always.' : `${r.permissions.length} permissions`}</CardDescription>
                {!isOwner && <CardAction><Button variant="outline" size="sm" onClick={() => setEditing({ id: r.id, name: r.name, permissions: r.permissions })}>Edit</Button></CardAction>}
              </CardHeader>
              {!isOwner && (
                <CardContent className="flex flex-wrap gap-1">
                  {r.permissions.slice(0, 8).map((p) => <Badge key={p} variant="secondary" className="font-normal">{p}</Badge>)}
                  {r.permissions.length > 8 && <Badge variant="outline">+{r.permissions.length - 8}</Badge>}
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? 'Edit role' : 'New role'}</DialogTitle>
            <DialogDescription>Changes apply the next time the staff member opens a page.</DialogDescription>
          </DialogHeader>
          {editing && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <Field label="Role name" htmlFor="rname"><Input id="rname" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required minLength={2} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                {grouped.map(([group, perms]) => (
                  <fieldset key={group} className="rounded-md border p-3">
                    <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</legend>
                    <div className="grid gap-2">
                      {perms.map((p) => (
                        <label key={p.key} className={`flex items-start gap-2 text-sm ${mine(p.key) ? '' : 'opacity-50'}`}>
                          <Checkbox className="mt-0.5" disabled={!mine(p.key)} checked={editing.permissions.includes(p.key)}
                            onCheckedChange={(c) => setEditing({ ...editing, permissions: c ? [...editing.permissions, p.key] : editing.permissions.filter((x) => x !== p.key) })} />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              <DialogFooter><Button type="submit" disabled={save.isPending}>Save role</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
