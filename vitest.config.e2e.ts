import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // The files share one database, and some create gameweeks.
    fileParallelism: false,
    // Tests sign up many users from one address. rate-limit.e2e turns it on.
    env: { RATE_LIMITS_ENABLED: 'false' },
  },
});
