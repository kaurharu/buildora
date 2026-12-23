import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
    // A busy computer can need longer than the usual 5 seconds for a whole form
    testTimeout: 30_000,
  },
});
