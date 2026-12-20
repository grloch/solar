// Entrada do Electron no modo de desenvolvimento (aberto por scripts/dev.mjs).
// Dados numa pasta própria ("Solar-dev"), para rodar junto com o Solar instalado. Na primeira vez,
// copia dele o acesso à casa (configuração e segredos; o "Local State" tem a chave que decifra os
// segredos). Depois disso, as duas pastas seguem cada uma o seu caminho; a casa é a mesma.
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const instalado = path.join(app.getPath('appData'), 'Solar');
const dev = path.join(app.getPath('appData'), 'Solar-dev');
if (!fs.existsSync(path.join(dev, 'casa.json')) && fs.existsSync(path.join(instalado, 'casa.json'))) {
  fs.mkdirSync(dev, { recursive: true });
  for (const f of ['Local State', 'casa.json', 'segredos.bin']) {
    if (fs.existsSync(path.join(instalado, f))) fs.copyFileSync(path.join(instalado, f), path.join(dev, f));
  }
  console.log('[dev] acesso à casa copiado do Solar instalado para', dev);
}
app.setPath('userData', dev);

await import('../src/main/main.mjs');

// Tela: recarrega a janela quando o Vite termina de gerar as telas (src/renderer/dist) ou o preload muda.
let espera = null;
const recarregar = () => {
  clearTimeout(espera);
  espera = setTimeout(() => {
    if (!fs.existsSync(path.join(raiz, 'src', 'renderer', 'dist', 'index.html'))) return recarregar(); // ainda gerando
    console.log('[dev] recarregando a tela');
    for (const j of BrowserWindow.getAllWindows()) j.webContents.reloadIgnoringCache();
  }, 300);
};
fs.watch(path.join(raiz, 'src', 'renderer'), { recursive: true }, (_ev, arquivo) => {
  if (arquivo && (arquivo.startsWith('dist') || arquivo.endsWith('preload.cjs'))) recarregar();
});
