// Configuração da casa neste computador (pasta de dados do programa). Segredos (o acesso ao HA)
// ficam cifrados pelo sistema (safeStorage: DPAPI no Windows, Keychain no Mac, libsecret no Linux).
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const pasta = () => app.getPath('userData');
const arqConfig = () => path.join(pasta(), 'casa.json');
const arqSegredos = () => path.join(pasta(), 'segredos.bin');

export function lerConfig() {
  try {
    return JSON.parse(fs.readFileSync(arqConfig(), 'utf8'));
  } catch {
    return null;
  }
}

export function salvarConfig(mudancas) {
  const atual = lerConfig() || {};
  const nova = { ...atual, ...mudancas };
  fs.mkdirSync(pasta(), { recursive: true });
  fs.writeFileSync(arqConfig(), JSON.stringify(nova, null, 2));
  return nova;
}

// manter: segredos que sobrevivem (as casas lembradas por 12 h ao conectar em outra casa).
export function apagarConfig({ manter = [] } = {}) {
  const ficam = Object.fromEntries(Object.entries(lerSegredos()).filter(([k]) => manter.includes(k)));
  for (const a of [arqConfig(), arqSegredos()]) fs.rmSync(a, { force: true });
  if (Object.keys(ficam).length) salvarSegredos(ficam);
}

export function lerSegredos() {
  try {
    const bruto = fs.readFileSync(arqSegredos());
    const texto = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(bruto) : bruto.toString('utf8');
    return JSON.parse(texto);
  } catch {
    return {};
  }
}

export function salvarSegredos(mudancas) {
  const novos = { ...lerSegredos(), ...mudancas };
  const texto = JSON.stringify(novos);
  const bruto = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(texto) : Buffer.from(texto, 'utf8');
  fs.mkdirSync(pasta(), { recursive: true });
  fs.writeFileSync(arqSegredos(), bruto, { mode: 0o600 });
}
