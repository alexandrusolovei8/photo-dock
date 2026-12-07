import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    // The shared package is plain TypeScript: bundle it instead of externalizing it.
    build: { externalizeDeps: { exclude: ['@photodock/shared'] } },
  },
  preload: {
    build: { externalizeDeps: { exclude: ['@photodock/shared'] } },
  },
  renderer: {
    resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
    plugins: [react()],
  },
});
