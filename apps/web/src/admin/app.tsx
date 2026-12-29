import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LogOut, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AdminLogin } from './login';
import { PaymentsPage } from './payments';
import { LabsPage } from './labs';
import { LabDetailPage } from './lab-detail';
import { PlansPage } from './plans';

export function useAdmin() {
  return useQuery({
    queryKey: ['admin-me'],
    queryFn: async () => {
      try { return await api<{ id: string; email: string }>('/admin/auth/me'); } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
  });
}

/** Pending payments count for the menu badge: the superadmin's main job is clearing this inbox. */
function usePendingCount() {
  return useQuery({ queryKey: ['receipts', 'submitted'], queryFn: () => api<unknown[]>('/admin/receipts?status=submitted'), refetchInterval: 60_000 });
}

function Shell() {
  const me = useAdmin().data!;
  const pending = usePendingCount().data?.length ?? 0;
  const link = ({ isActive }: { isActive: boolean }) => cn('rounded-md px-3 py-2 text-sm font-medium text-slate-300 hover:text-white', isActive && 'bg-white/10 text-white');
  async function logout() {
    await api('/admin/auth/logout', { method: 'POST' }).catch(() => {});
    // Full reload: wipes every bit of data held in memory (safest on a shared computer).
    window.location.assign('/');
  }
  return (
    <div className="min-h-screen">
      {/* Dark bar on purpose: you always know you are in the superadmin, not a lab. */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:px-8">
          <span className="mr-4 flex items-center gap-2 font-semibold"><ShieldAlert className="size-5 text-amber-400" /> Labdost Superadmin</span>
          <nav className="flex flex-1 gap-1">
            <NavLink to="/payments" className={link}>Payments {pending > 0 && <span className="ml-1 rounded-full bg-amber-400 px-1.5 text-xs font-semibold text-slate-900">{pending}</span>}</NavLink>
            <NavLink to="/labs" className={link}>Labs</NavLink>
            <NavLink to="/plans" className={link}>Plans</NavLink>
          </nav>
          <span className="hidden text-sm text-slate-400 md:inline">{me.email}</span>
          <Button variant="ghost" size="sm" className="text-slate-300 hover:bg-white/10 hover:text-white" onClick={logout}><LogOut className="size-4" /> Log out</Button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}

export function AdminApp() {
  const me = useAdmin();
  if (me.isLoading) return null;
  if (me.isError) return <div className="p-10 text-center text-muted-foreground">Can’t reach the superadmin server. Is it running?</div>;
  if (!me.data) return <AdminLogin />;
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/labs" element={<LabsPage />} />
          <Route path="/labs/:id" element={<LabDetailPage />} />
          <Route path="/plans" element={<PlansPage />} />
          <Route path="*" element={<Navigate to="/payments" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
