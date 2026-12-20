// Modo de desenvolvimento: `npm run dev`. Abre o Solar do código e o mantém em dia enquanto você edita:
// - src/renderer (React, estilo, preload): o Vite gera de novo e a janela recarrega (dev-electron.mjs);
// - src/main (o programa): o Solar fecha e abre de novo, em ~2 s.
// Fechar a janela encerra o modo dev. A casa (contêineres) nunca é desligada por aqui.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electron from 'electron'; // em Node, o pacote devolve o caminho do executável

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vite = path.join(raiz, 'node_modules', 'vite', 'bin', 'vite.js');
execFileSync(process.execPath, [vite, 'build', '--logLevel', 'warn'], { cwd: raiz, stdio: 'inherit' }); // a janela já abre pronta
// Sem limpar a pasta: a janela pode estar abrindo bem nessa hora.
const telas = spawn(process.execPath, [vite, 'build', '--watch', '--emptyOutDir', 'false', '--logLevel', 'warn'], { cwd: raiz, stdio: 'inherit' });
process.on('exit', () => telas.kill());

let filho = null;
let reiniciando = false;
let aberto = 0;

function abrir() {
  aberto = Date.now();
  filho = spawn(electron, [path.join(raiz, 'scripts', 'dev-electron.mjs')], {
    cwd: raiz,
    stdio: 'inherit',
    env: { ...process.env, SOLAR_DEV: '1' },
  });
  filho.on('exit', () => {
    if (reiniciando) {
      reiniciando = false;
      return abrir();
    }
    process.exit(0); // a janela foi fechada
  });
}

let espera = null;
fs.watch(path.join(raiz, 'src', 'main'), { recursive: true }, (_ev, arquivo) => {
  if (!arquivo || !/\.(mjs|js|cjs|pem|json)$/.test(arquivo)) return;
  // O Windows avisa até quando o arquivo só é lido: vale o que foi salvo depois de abrir.
  const salvo = fs.statSync(path.join(raiz, 'src', 'main', arquivo), { throwIfNoEntry: false });
  if (salvo && salvo.mtimeMs < aberto) return;
  clearTimeout(espera);
  espera = setTimeout(() => {
    console.log(`\n[dev] ${arquivo} mudou: reabrindo o Solar...`);
    reiniciando = true;
    filho.kill();
  }, 300);
});

process.on('SIGINT', () => {
  reiniciando = false;
  filho?.kill();
  process.exit(0);
});
abrir();
