import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import { normalizeApiUrl, validateStagingApi } from './src/config/api-url.ts';

export default defineConfig(({ mode }) => {
  const envDir = fileURLToPath(new URL('..', import.meta.url));
  // Fail at dev/build startup, before a bad public URL can cause a blank page.
  const publicEnv = loadEnv(mode, envDir, 'VITE_');
  normalizeApiUrl(publicEnv.VITE_API_URL);
  validateStagingApi(publicEnv);
  return {
  plugins: [react(), tailwindcss()],
  envDir,
  server: { host: 'localhost', port: 5173, strictPort: true },
  preview: { host: 'localhost', port: 4173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    clearMocks: true,
    restoreMocks: true,
  },
  };
});
