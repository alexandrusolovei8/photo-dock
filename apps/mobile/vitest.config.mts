import { defineConfig } from 'vitest/config';

// Only the platform-independent logic in src/core is unit-tested here.
export default defineConfig({
  test: { include: ['src/core/**/*.test.ts'], environment: 'node' },
});
