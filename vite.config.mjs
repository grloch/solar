// As telas (src/renderer, React e TypeScript) viram arquivos prontos em src/renderer/dist, que é o que o
// Electron abre. Caminhos relativos: a tela abre por file://, sem servidor. As mesmas telas vão ao celular (painel.mjs),
// e o app do Android abre no WebView do aparelho: no Android 5 ele para por volta do Chrome 95. Por isso o alvo é o
// Chrome 87 (o primeiro com tudo de que o CSS precisa: gap no flex, inset), e o que falta de JavaScript vem do antigos.ts.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'chrome87', modulePreload: { polyfill: false } },
});
