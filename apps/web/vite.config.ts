/// <reference types="vitest/config" />
import { randomUUID } from 'node:crypto';
import babel from '@rolldown/plugin-babel';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const buildId = randomUUID();
const versionFile = 'app-version.json';
const versionJson = JSON.stringify({ version: buildId });

export default defineConfig({
  define: { __LOGIS_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
    {
      name: 'logis-app-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: versionFile, source: versionJson });
      },
      configureServer(server) {
        server.middlewares.use(`/${versionFile}`, (_request, response) => {
          response.setHeader('Content-Type', 'application/json');
          response.setHeader('Cache-Control', 'no-store');
          response.end(versionJson);
        });
      },
    },
    // Generates src/routeTree.gen.ts from src/routes; must run before the React plugin.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    // React Compiler 1.0 (stable Babel version): memoises components automatically,
    // so the code never needs manual useMemo/useCallback.
    babel({ presets: [reactCompilerPreset()] }),
  ],
  server: {
    // Not Vite's default 5173: other projects on this machine (js-icp) use it. Fails loudly
    // instead of moving to another port when this one is taken.
    port: 5273,
    strictPort: true,
    // The e2e test runs its own API on another port.
    proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3401' },
  },
  test: {
    name: 'web',
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    // Room for a slow `findBy…` (see src/test/setup.ts) and the rest of its test.
    testTimeout: 15_000,
  },
});
