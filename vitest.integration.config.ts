import { defineConfig } from 'vitest/config';

// Paid tests: every case calls the real Gemini API with GEMINI_API_KEY.
// Run on purpose with `npm run test:integration`; never part of test:run,
// check:all or prepublishOnly.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
  },
});
