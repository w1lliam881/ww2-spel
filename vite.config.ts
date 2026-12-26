/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Vendor code in its own chunks (ruling R13): it changes less often than the game, so browsers keep it
 * cached across releases, and the main chunk stays under Vite's 500 kB warning. Vite 8 bundles with
 * Rolldown, where `codeSplitting.groups` replaces Rollup's `manualChunks`. The worker is bundled on its
 * own and is not affected.
 */
const VENDOR_GROUPS: { name: string; test: RegExp }[] = [
  { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/ },
  { name: 'vendor-map', test: /[\\/]node_modules[\\/](d3-[^\\/]+|topojson-client)[\\/]/ },
  { name: 'vendor-data-i18n', test: /[\\/]node_modules[\\/](zod|i18next|react-i18next)[\\/]/ },
];

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: VENDOR_GROUPS } },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
  },
});
