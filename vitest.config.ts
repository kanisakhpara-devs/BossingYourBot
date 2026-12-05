import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Workspace packages export their TS source under the "source" condition, so tests never need a build first.
  resolve: { conditions: ['source'] },
  ssr: { resolve: { conditions: ['source'], externalConditions: ['source'] } },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
  },
});
