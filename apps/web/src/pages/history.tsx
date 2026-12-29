import { useQuery } from '@tanstack/react-query';
import { api, dateTime } from '@/lib/api';
import type { AuditLine, Staff } from '@/lib/types';
import { Page, Empty } from '@/components/page';
import { thead } from '@/components/form-bits';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

/** Readable words for the action codes the server writes. */
const ACTIONS: Record<string, string> = {
  'lab.signed_up': 'Lab signed up', 'auth.login': 'Logged in', 'auth.login_failed': 'Failed login attempt',
  'auth.mfa_failed': 'Wrong 2-step code', 'auth.2fa_enabled': 'Turned on 2-step login',
  'branch.created': 'Added a collection center', 'user.created': 'Added a staff member', 'user.updated': 'Changed a staff member',
  'role.created': 'Created a role', 'role.updated': 'Changed a role', 'receipt.submitted': 'Sent a payment receipt',
  'receipt.rejected': 'Payment rejected by Labdost', 'subscription.purchased': 'Plan activated (payment verified)',
  'subscription.extended': 'Plan end date extended', 'quota.topup': 'Top-up invoices added',
  'quota.grant': 'Free invoices added by Labdost', 'quota.restore': 'Invoices restored by Labdost',
  'quota.correction': 'Invoice count corrected by Labdost', 'quota.expired': 'Unused invoices expired (plan ended)',
  'branding.updated': 'Changed lab colour or contact details', 'branding.logo_changed': 'Uploaded a new logo',
  'branding.logo_removed': 'Removed the logo',
  'plan.access_granted': 'Private plan offered by Labdost', 'plan.access_revoked': 'Private plan withdrawn',
};

export function HistoryPage() {
  const log = useQuery({ queryKey: ['audit'], queryFn: () => api<AuditLine[]>('/audit') });
  const staff = useQuery({ queryKey: ['users'], queryFn: () => api<Staff[]>('/users'), retry: false });
  const who = (l: AuditLine) => l.actorType === 'platform_admin' ? 'Labdost support'
    : l.actorType === 'system' ? 'System' : staff.data?.find((s) => s.id === l.actorId)?.name ?? 'Staff';

  return (
    <Page title="History log" description="Every important change: who did it and when. It can’t be edited or deleted.">
      {log.data?.length === 0 ? <Empty title="Nothing recorded yet." /> : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className={thead}><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>What</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
            <TableBody>
              {log.data?.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(l.at)}</TableCell>
                  <TableCell>{who(l)}</TableCell>
                  <TableCell>{ACTIONS[l.action] ?? l.action}</TableCell>
                  <TableCell className="text-muted-foreground">{l.reason ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Page>
  );
}
