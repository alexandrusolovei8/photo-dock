import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Builds only the UI, with a made-up library instead of the desktop app behind it. The result is a
 * folder of static files that works from any path of any web server (GitHub Pages, for example).
 */
export default defineConfig({
  root: 'src/renderer',
  base: './',
  define: { 'import.meta.env.VITE_PHOTODOCK_DEMO': JSON.stringify('true') },
  plugins: [react()],
  build: { outDir: resolve('dist-web-demo'), emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
