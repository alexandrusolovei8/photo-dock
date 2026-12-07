import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    // Bundle every dependency into the main process: the installed app then needs no node_modules,
    // which keeps installers small and avoids packaging a pnpm workspace.
    build: { externalizeDeps: false },
  },
  preload: {
    build: { externalizeDeps: { exclude: ['@photodock/shared'] } },
  },
  renderer: {
    resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
    plugins: [react()],
  },
});
