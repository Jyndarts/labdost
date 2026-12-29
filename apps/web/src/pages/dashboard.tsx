import { Link } from 'react-router-dom';
import { Building2, CalendarClock, FileText, ShieldCheck, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { can, useLab, useMe } from '@/lib/lab';
import { shortDate } from '@/lib/api';
import { Page } from '@/components/page';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** Coloured stat tiles (kept from PMS), each one clickable (our improvement). */
function Tile({ label, value, icon: Icon, tone, to }: { label: string; value: string; icon: LucideIcon; tone: string; to?: string }) {
  const body = (
    <div className={cn('relative overflow-hidden rounded-xl p-5 text-white shadow-sm transition-transform hover:-translate-y-0.5', tone)}>
      <Icon className="absolute -right-3 -bottom-3 size-20 opacity-15" />
      <div className="text-sm font-medium opacity-90">{label}</div>
      <div className="mt-3 text-3xl font-semibold tabular-nums">{value}</div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export function DashboardPage() {
  const me = useMe().data!;
  const { base } = useLab();
  const owner = can(me, 'subscription.manage');
  return (
    <Page title="Dashboard" description={`Welcome, ${me.user.name}`}>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Patient visits" value="0" icon={Users} tone="bg-emerald-600" />
        <Tile label="Tests booked" value="0" icon={FileText} tone="bg-violet-600" />
        <Tile label="Pending reports" value="0" icon={CalendarClock} tone="bg-slate-800" />
        <Tile label="Cash received" value="Rs 0" icon={Wallet} tone="bg-sky-600" />
        <Tile label="Invoices left" value={String(me.plan.balance)} icon={ShieldCheck} tone="bg-teal-700" to={owner ? `${base}/subscription` : undefined} />
        <Tile label="Branches" value={String(me.branches.length)} icon={Building2} tone="bg-amber-600" to={`${base}/branches`} />
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Today’s work</CardTitle>
            <CardDescription>Invoices, samples and reports appear here once reception goes live (Slice 2).</CardDescription>
          </CardHeader>
          <CardContent><p className="text-sm text-muted-foreground">No invoices yet today.</p></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your plan</CardTitle>
            <CardDescription>Invoices are used from one pool for the whole term.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Invoices left</span><b className="tabular-nums">{me.plan.balance}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Plan ends</span><b>{shortDate(me.plan.endsAt)}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Status</span><b className="capitalize">{me.lab.status.replace('_', ' ')}</b></div>
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
