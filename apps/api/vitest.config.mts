import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
// SWC keeps NestJS decorator metadata working inside tests.
export default defineConfig({
  test: { include: ['test/**/*.test.ts'], testTimeout: 30000, fileParallelism: false },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
