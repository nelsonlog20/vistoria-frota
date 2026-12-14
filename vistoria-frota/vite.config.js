import { defineConfig } from 'vite';

// O frontend fica em web/ e é compilado para dist/, servido pelo Express (R1)
export default defineConfig({
  root: 'web',
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': process.env.API_DEV || 'http://127.0.0.1:8080' } },
});
