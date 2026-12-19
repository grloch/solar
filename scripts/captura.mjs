// Abre o Solar de verdade (numa pasta de dados temporária) e salva capturas da janela: serve para
// conferir as telas sem clicar e para as imagens da documentação.
// Uso: npx electron scripts/captura.mjs <pasta-de-saida>
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const saida = path.resolve(process.argv[process.argv.length - 1]);
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-captura-'));
app.setPath('userData', pasta);
await import('../src/main/main.mjs');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await espera(2500);
  const j = BrowserWindow.getAllWindows()[0];
  fs.mkdirSync(saida, { recursive: true });
  const salvar = async (nome) => fs.writeFileSync(path.join(saida, `${nome}.png`), (await j.webContents.capturePage()).toPNG());
  const js = (c) => j.webContents.executeJavaScript(c);
  await salvar('1-chave');
  await js(`document.querySelector('[data-passo=licenca]').hidden = true; document.querySelector('[data-passo=destino]').hidden = false;`);
  await salvar('2-destino');
  await js(`document.querySelector('[data-passo=destino]').hidden = true; document.querySelector('[data-passo=casa]').hidden = false;`);
  await salvar('3-casa');
  await js(`document.querySelector('[data-passo=casa]').hidden = true; document.querySelector('[data-passo=chaves]').hidden = false;`);
  await salvar('4-servicos');
  // Console, com moradores de exemplo (só a tela; nada é salvo).
  await js(`document.getElementById('instalador').hidden = true; document.getElementById('console').hidden = false;
    document.querySelector('[data-aba=moradores]').click();`);
  await espera(800);
  await js(`const b = document.getElementById('morador-novo'); b.click(); b.click();
    const c = document.querySelectorAll('#moradores .morador');
    c[0].querySelector('[data-campo=nome]').value = 'Ana'; c[0].querySelector('[data-campo=perfil]').value = 'admin';
    c[0].querySelector('[data-campo=assistente]').value = 'Aurora'; c[0].removeAttribute('open');
    c[0].querySelector('summary').firstChild.textContent = 'Ana ';
    c[1].querySelector('[data-campo=nome]').value = 'Theo'; const p = c[1].querySelector('[data-campo=perfil]'); p.value = 'crianca';
    p.dispatchEvent(new Event('change', { bubbles: true })); c[1].querySelector('summary').firstChild.textContent = 'Theo ';`);
  await espera(300);
  await salvar('5-moradores');
  fs.rmSync(pasta, { recursive: true, force: true });
  app.exit(0);
});
