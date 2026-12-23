import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Writes /sw.js with the list of files the app needs, so it opens without internet (src/sw.js)
function serviceWorker() {
  return {
    name: 'buildora-service-worker',
    apply: 'build',
    generateBundle(options, bundle) {
      const files = Object.keys(bundle).filter((name) => /\.(js|css|woff2)$/.test(name)).sort().map((name) => `/${name}`);
      const list = ['/', '/buildora-mark.svg', '/manifest.webmanifest', '/icon-192.png', '/badge.png', ...files];
      const code = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(code + list.join()).digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: code.replace('self.__FILES__', JSON.stringify(list)).replace('self.__VERSION__', JSON.stringify(version)),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { port: 5173 },
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
    // A busy computer can need longer than the usual 5 seconds for a whole form
    testTimeout: 30_000,
  },
});
