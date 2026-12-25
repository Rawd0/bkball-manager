import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // La pizarra comparte src/engine/board.ts con el motor: el servidor de desarrollo tiene que poder leerlo
  server: { proxy: { '/api': 'http://localhost:8080' }, fs: { allow: ['..'] } },
  build: { outDir: 'dist', emptyOutDir: true },
});
