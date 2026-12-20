// Abre o Solar de verdade (numa pasta de dados temporária) e salva capturas da janela: serve para
// conferir as telas sem clicar e para as imagens da documentação. As respostas do programa que dependem de
// uma casa de verdade (chave, Docker, moradores) são de mentira; nada é instalado nem salvo.
// Uso: npm run telas && npx electron scripts/captura.mjs <pasta-de-saida>
import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { moradoresParaTela } from '../src/main/moradores.mjs';

const saida = path.resolve(process.argv[process.argv.length - 1]);
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-captura-'));
app.setPath('userData', pasta);
await import('../src/main/main.mjs');

const fingir = (canal, resposta) => {
  ipcMain.removeHandler(canal);
  ipcMain.handle(canal, () => resposta);
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  fingir('rede:procurar', []);
  fingir('licenca:ler', { nome: 'Casa da Ana', validade: null });
  fingir('ambiente:detectar', { pronto: true, docker: '27', compose: '2', arquitetura: 'x86_64' });
  await espera(2500);
  const j = BrowserWindow.getAllWindows()[0];
  fs.mkdirSync(saida, { recursive: true });
  const salvar = async (nome) => fs.writeFileSync(path.join(saida, `${nome}.png`), (await j.webContents.capturePage()).toPNG());
  const js = (c) => j.webContents.executeJavaScript(`(() => { ${c} })()`);
  const clicar = async (seletor, ms = 400) => {
    await js(`document.querySelector(${JSON.stringify(seletor)}).click()`);
    await espera(ms);
  };
  // O React só percebe o valor posto pelo jeito do navegador.
  const escrever = (id, valor) =>
    js(`const el = document.getElementById(${JSON.stringify(id)});
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(valor)});
      el.dispatchEvent(new Event('input', { bubbles: true }));`);

  await salvar('0-rede');
  await clicar('#rede-instalar');
  await salvar('1-chave');
  await clicar('#chave-seguir', 1200);
  await salvar('2-destino');
  await clicar('#ambiente-conferir');
  await clicar('#ambiente-conferir');
  await salvar('3-casa');
  for (const [id, v] of [['casa-assistente', 'Aurora'], ['admin-nome', 'Ana'], ['admin-usuario', 'ana'], ['admin-senha', 'senha-de-exemplo'], ['admin-senha2', 'senha-de-exemplo']]) await escrever(id, v);
  await clicar('#casa-seguir');
  await salvar('4-servicos');

  // Console, com moradores de exemplo.
  fingir('estado', { plataforma: process.platform, versao: app.getVersion(), config: { instalado: true, casa: 'Casa da Ana', assistente: 'Aurora', sessao: { nome: 'Ana', perfil: 'admin' } } });
  fingir('casa:painel', { ok: false, mensagem: 'Casa de exemplo.' });
  fingir('moradores:ler', moradoresParaTela([{ id: '1', nome: 'Ana', pessoa: 'ana', perfil: 'admin', assistente: 'Aurora' }, { id: '2', nome: 'Theo', pessoa: 'theo', perfil: 'crianca' }], ''));
  j.webContents.reload();
  await espera(1500);
  await clicar('[data-aba=moradores]');
  await clicar('#moradores .morador:last-child summary');
  await salvar('5-moradores');
  try {
    fs.rmSync(pasta, { recursive: true, force: true });
  } catch {} // o Windows ainda segura alguns arquivos; a pasta é temporária
  app.exit(0);
});
