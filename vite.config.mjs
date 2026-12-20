// As telas (src/renderer, React e TypeScript) viram arquivos prontos em src/renderer/dist, que é o que o
// Electron abre. Caminhos relativos: a tela abre por file://, sem servidor.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'chrome138', modulePreload: { polyfill: false } },
});
