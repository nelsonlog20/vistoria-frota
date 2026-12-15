import { defineConfig } from 'vite';

// O frontend fica em web/ e é compilado para dist/, servido pelo Express (R1)
export default defineConfig({
  root: 'web',
  build: { outDir: '../dist', emptyOutDir: true },
  // Só desenvolvimento (npm run dev:web): a API roda localmente na porta padrão
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
});
