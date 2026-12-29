import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  // In development the web app (port 5173) forwards /api to the lab server (port 3000),
  // so the browser sees ONE address, exactly like production.
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
