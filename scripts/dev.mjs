// Modo de desenvolvimento: `npm run dev`. Abre o Solar do código e o mantém em dia enquanto você edita:
// - src/renderer (tela, estilo, preload): a janela recarrega na hora (feito em dev-electron.mjs);
// - src/main (o programa): o Solar fecha e abre de novo, em ~2 s.
// Fechar a janela encerra o modo dev. A casa (contêineres) nunca é desligada por aqui.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electron from 'electron'; // em Node, o pacote devolve o caminho do executável

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let filho = null;
let reiniciando = false;

function abrir() {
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
