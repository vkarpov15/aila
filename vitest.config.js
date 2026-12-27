import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    coverage: {
      include: ['index.js'],
      thresholds: { 100: true }
    }
  }
});
