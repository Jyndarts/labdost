import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Two builds from one project:
 *  - default:      the lab website (index.html → dist/), served by the lab server
 *  - --mode admin: the superadmin screens (admin.html → dist-admin/), served only by the admin server on your PC
 * They share components, but the lab website's bundle contains no admin code.
 */
export default defineConfig(({ mode }) => {
  const admin = mode === 'admin';
  return {
    plugins: [react(), tailwindcss(), ...(admin ? [adminFallback()] : [])],
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    build: admin
      ? { outDir: 'dist-admin', emptyOutDir: true, rolldownOptions: { input: path.resolve(__dirname, 'admin.html') } }
      : { outDir: 'dist', emptyOutDir: true },
    // In development the screens forward /api to the matching server, so the browser sees ONE address, like production.
    server: admin
      ? { port: 5174, proxy: { '/api': 'http://127.0.0.1:3001' } }
      : { proxy: { '/api': 'http://127.0.0.1:3000' } },
  };
});

/** Dev only: page addresses in admin mode load admin.html (not the lab website's index.html). */
function adminFallback(): Plugin {
  return {
    name: 'labdost-admin-fallback',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? '/';
        if (req.method === 'GET' && !url.startsWith('/api') && !url.startsWith('/@') && !url.startsWith('/src') &&
            !url.startsWith('/node_modules') && !path.extname(url.split('?')[0])) req.url = '/admin.html';
        next();
      });
    },
  };
}
