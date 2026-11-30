import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts so tests do not load the PWA build plugin. Tests run in Node;
// a screen test opts into a simulated browser page with a `@vitest-environment happy-dom` docblock.
export default defineConfig({
  test: { include: ['test/**/*.test.{ts,tsx}'], environment: 'node' },
});
