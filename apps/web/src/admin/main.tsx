import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import '../index.css';
import { AdminApp } from './app';

if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark');
const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true, retry: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AdminApp />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  </StrictMode>,
);
