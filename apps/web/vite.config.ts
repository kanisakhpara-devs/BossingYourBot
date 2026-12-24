import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { DEFAULT_BACKEND_PORT } from '@bossingyourbot/protocol';

const backend = `127.0.0.1:${DEFAULT_BACKEND_PORT}`;

export default defineConfig({
  plugins: [react()],
  // Use workspace packages' TS source directly (see "source" in their package.json exports).
  resolve: { conditions: ['source'] },
  // Relative asset paths, so the build works when served by the backend inside Electron.
  base: './',
  // Three.js alone is ~1 MB; the app loads from local disk, so one big chunk is fine.
  build: { chunkSizeWarningLimit: 2000 },
  // The physics worker imports packages, so it must be an ES module worker.
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // The UI always talks to /api and /ws on its own origin; in dev Vite forwards them to the backend.
    proxy: {
      '/api': `http://${backend}`,
      '/ws': { target: `ws://${backend}`, ws: true },
    },
  },
});
