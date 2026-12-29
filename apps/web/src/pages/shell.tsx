import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Building2, ChevronDown, FileText, FlaskConical, LayoutDashboard, LogOut, Moon, ShieldCheck, Sun, UserRound, Users,
  BarChart3, Settings2,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { can, useBranding, useLab, useLogoUrl, useMe } from '@/lib/lab';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { SubscriptionNotice } from '@/components/subscription-notice';

/** Top navigation bar, as in the PMS screens the user liked (not a sidebar). */
export function Shell() {
  const { base } = useLab();
  const logo = useLogoUrl(useBranding().data?.logoVersion);
  const me = useMe().data!;
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'));

  function toggleTheme() {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
    setDark(next);
  }
  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    // Full reload: wipes every bit of patient/lab data held in memory (reception PCs are shared).
    window.location.assign(`${base}/login`);
  }

  const nav = [
    { to: '', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: 'invoices', label: 'Invoices', icon: FileText },
    { to: 'patients', label: 'Patients', icon: UserRound },
    { to: 'branches', label: 'Collection Centers', icon: Building2 },
    { to: 'reports', label: 'Reports', icon: BarChart3 },
  ];
  const admin = [
    { to: 'staff', label: 'Staff', show: can(me, 'users.manage') },
    { to: 'roles', label: 'Roles & permissions', show: can(me, 'roles.manage') },
    { to: 'subscription', label: 'Subscription', show: can(me, 'subscription.manage') },
    { to: 'history', label: 'History log', show: can(me, 'audit.view') },
    { to: 'branding', label: 'Lab branding', show: can(me, 'settings.manage') },
  ].filter((a) => a.show);

  const linkCls = ({ isActive }: { isActive: boolean }) => cn(
    'flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
    isActive && 'bg-primary/10 text-primary hover:text-primary',
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:px-8">
          <Link to={`${base}/`} className="mr-3 flex items-center gap-2 font-semibold">
            {logo
              ? <img src={logo} alt="" className="h-8 max-w-32 object-contain" />
              : <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><FlaskConical className="size-4" /></span>}
            {/* With a logo the name is usually in the logo already: show it only on wide screens. */}
            <span className={cn('max-w-48 truncate', logo ? 'hidden 2xl:inline' : 'hidden sm:inline')}>{me.lab.name}</span>
          </Link>
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
            {nav.map((n) => (
              <NavLink key={n.label} to={`${base}/${n.to}`} end={n.end} className={linkCls}>
                <n.icon className="size-4" /> <span className="hidden lg:inline">{n.label}</span>
              </NavLink>
            ))}
            {admin.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-muted-foreground"><Settings2 className="size-4" /> <span className="hidden lg:inline">Administration</span> <ChevronDown className="size-3" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {admin.map((a) => (
                    <DropdownMenuItem key={a.to} asChild><Link to={`${base}/${a.to}`}>{a.label}</Link></DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </nav>
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Switch light/dark">{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2"><Users className="size-4" /><span className="hidden md:inline">{me.user.name}</span></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <div className="font-medium">{me.user.name}</div>
                <div className="text-xs text-muted-foreground">{me.role}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to={`${base}/security`}><ShieldCheck className="size-4" /> 2-step login</Link></DropdownMenuItem>
              <DropdownMenuItem onClick={logout}><LogOut className="size-4" /> Log out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {me.lab.status !== 'active' && <Badge variant="destructive" className="hidden sm:inline-flex">{me.lab.status.replace('_', ' ')}</Badge>}
        </div>
      </header>
      <SubscriptionNotice />
      <Outlet />
    </div>
  );
}
