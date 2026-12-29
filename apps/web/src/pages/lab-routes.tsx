import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { can, useBranding, useLab, useMe } from '@/lib/lab';
import { useAccent } from '@/lib/brand';
import { BrandingPage } from './branding';
import { Page, Empty } from '@/components/page';
import { LoginPage } from './login';
import { Shell } from './shell';
import { DashboardPage } from './dashboard';
import { BranchesPage } from './branches';
import { StaffPage } from './staff';
import { RolesPage } from './roles';
import { SubscriptionPage } from './subscription';
import { HistoryPage } from './history';
import { SecurityPage } from './security';
import { ComingSoon } from './coming-soon';

/** Screen-level check for a typed-in address. The server still enforces it; this just explains instead of showing an empty page. */
function Need({ perm, children }: { perm: string; children: ReactNode }) {
  const me = useMe().data;
  if (can(me, perm)) return <>{children}</>;
  return <Page title="No access"><Empty title="Your role doesn’t include this page." hint="Ask the lab owner if you need it." /></Page>;
}

/** Everything inside one lab. Not logged in → login page. */
export function LabRoutes() {
  const { base } = useLab();
  const me = useMe();
  useAccent(useBranding().data?.accent); // the lab's colour everywhere inside the lab, login page included
  if (me.isLoading) return null;
  const loggedIn = !!me.data;

  return (
    <Routes>
      <Route path="login" element={loggedIn ? <Navigate to={`${base}/`} replace /> : <LoginPage />} />
      <Route element={loggedIn ? <Shell /> : <Navigate to={`${base}/login`} replace />}>
        <Route index element={<DashboardPage />} />
        <Route path="branches" element={<BranchesPage />} />
        <Route path="staff" element={<Need perm="users.manage"><StaffPage /></Need>} />
        <Route path="roles" element={<Need perm="roles.manage"><RolesPage /></Need>} />
        <Route path="subscription" element={<Need perm="subscription.manage"><SubscriptionPage /></Need>} />
        <Route path="history" element={<Need perm="audit.view"><HistoryPage /></Need>} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="branding" element={<Need perm="settings.manage"><BrandingPage /></Need>} />
        <Route path="invoices" element={<ComingSoon title="Invoices" slice="Slice 2 (Reception)" />} />
        <Route path="patients" element={<ComingSoon title="Patients" slice="Slice 2 (Reception)" />} />
        <Route path="reports" element={<ComingSoon title="Reports" slice="Slice 5 (Money)" />} />
        <Route path="*" element={<Navigate to={`${base}/`} replace />} />
      </Route>
    </Routes>
  );
}
