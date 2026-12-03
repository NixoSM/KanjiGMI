import { defineConfig } from 'vite';
export default defineConfig({
  build: { outDir: 'dist', rollupOptions: { input: { main: 'index.html', about: 'about.html' } } },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
});
