import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { syncPlugin } from './server/sync.ts';

export default defineConfig({
  plugins: [react(), syncPlugin()],
  server: { port: 5187, strictPort: true, host: true },
  preview: { port: 5187, strictPort: true, host: true },
  build: { chunkSizeWarningLimit: 1200 },
});
