import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the bundle works when packed into an .ehpk.
  base: './',
  server: { host: true, port: 5173 },
  build: { outDir: 'dist', target: 'es2020' },
});
