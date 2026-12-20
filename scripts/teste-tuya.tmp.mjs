// Teste temporário (não vai para o git): com o código guardado, Conectar vai direto ao QR code; cancela.
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const saida = path.resolve(process.argv[process.argv.length - 1]);
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-teste-'));
const real = path.join(process.env.APPDATA, 'Solar');
for (const f of ['casa.json', 'segredos.bin', 'Local State']) fs.copyFileSync(path.join(real, f), path.join(pasta, f));
app.setPath('userData', pasta);
await import('../src/main/main.mjs');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const log = [];
  try {
    await espera(12000);
    const j = BrowserWindow.getAllWindows()[0];
    const js = (x) => j.webContents.executeJavaScript(x);
    await js(`document.querySelector('[data-aba=integracoes]').click()`);
    await espera(3000);
    const t0 = Date.now();
    await js(`document.getElementById('tuya-comecar').click()`);
    for (let s = 0; s < 120; s += 2) {
      await espera(2000);
      const v = await js(`({ qr: !document.querySelector('[data-tuya-passo=qr]').hidden, temImagem: (document.getElementById('tuya-qr').src || '').startsWith('data:image/png'), codigo: !document.querySelector('[data-tuya-passo=codigo]').hidden, msg: document.getElementById('tuya-msg').innerText })`);
      if (v.qr || v.codigo || v.msg) { log.push(`${((Date.now() - t0) / 1000).toFixed(1)}s qr=${v.qr} imagem=${v.temImagem} codigo=${v.codigo} msg="${v.msg}"`); break; }
    }
    await js(`document.getElementById('tuya-cancelar').click()`);
    await espera(2000);
    log.push('cancelado');
  } catch (e) {
    log.push('ERRO ' + e.message);
  }
  fs.mkdirSync(saida, { recursive: true });
  fs.writeFileSync(path.join(saida, 'r.txt'), log.join('\n'));
  fs.rmSync(pasta, { recursive: true, force: true });
  app.exit(0);
});
