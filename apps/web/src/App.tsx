import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useMemo } from 'react';
import { setCurrentLab } from '@/lib/api';
import { LabContext, slugFromHostname, useConfig } from '@/lib/lab';
import { DemoBanner } from '@/components/demo-banner';
import { HomePage } from '@/pages/home';
import { SignupPage } from '@/pages/signup';
import { LabRoutes } from '@/pages/lab-routes';

/** Demo mode: /l/:slug/... — the lab comes from the path. */
function PathLab({ demoMode }: { demoMode: boolean }) {
  const { slug = '' } = useParams();
  // Set BEFORE children render: child effects (their first API calls) run before a parent's useEffect.
  setCurrentLab(slug);
  const ctx = useMemo(() => ({ slug, base: `/l/${slug}`, demoMode }), [slug, demoMode]);
  return <LabContext.Provider value={ctx}><LabRoutes /></LabContext.Provider>;
}

export default function App() {
  const config = useConfig();
  if (config.isLoading) return null;
  if (config.isError || !config.data) {
    return <div className="p-10 text-center text-muted-foreground">Can’t reach the Labdost server. Please try again in a minute.</div>;
  }
  const { demoMode, labFrom, baseDomain } = config.data;
  const hostLab = labFrom === 'subdomain' ? slugFromHostname(window.location.hostname, baseDomain) : null;

  return (
    <BrowserRouter>
      {demoMode && <DemoBanner />}
      {hostLab ? (
        // Production: carelab.labdost.online — the whole site is that lab.
        <LabContext.Provider value={{ slug: hostLab, base: '', demoMode }}>
          <LabRoutes />
        </LabContext.Provider>
      ) : (
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/l/:slug/*" element={<PathLab demoMode={demoMode} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </BrowserRouter>
  );
}
