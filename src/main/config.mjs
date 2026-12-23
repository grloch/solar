// Configuração da casa neste computador (pasta de dados do programa). Segredos (o acesso ao HA)
// ficam cifrados pelo sistema (safeStorage: DPAPI no Windows, Keychain no Mac, libsecret no Linux).
import { app, safeStorage } from 'electron';
import crypto from 'node:crypto';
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
// Ficam sempre a chave dos segredos da casa (chaveDaCasa: a casa segue com eles cifrados mesmo que este Solar a esqueça)
// e o certificado do painel (painelTls: os celulares guardaram a marca dele).
const SEMPRE = ['chaveDaCasa', 'painelTls'];
export function apagarConfig({ manter = [] } = {}) {
  const ficam = Object.fromEntries(Object.entries(lerSegredos()).filter(([k]) => manter.includes(k) || SEMPRE.includes(k)));
  for (const a of [arqConfig(), arqSegredos()]) fs.rmSync(a, { force: true });
  if (Object.keys(ficam).length) salvarSegredos(ficam);
}

export function lerSegredos(arquivo = arqSegredos()) {
  try {
    const bruto = fs.readFileSync(arquivo);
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

// A chave que cifra os segredos da casa no disco dela (cofre.mjs). Quem cria é o Solar que cuida da casa, na primeira
// vez que precisa. O do código (pasta Solar-dev) usa a do Solar instalado, porque a casa é a mesma, e nunca cria a
// sua: os dois gravariam com chaves diferentes e um deixaria de abrir o que o outro gravou. Sem a do instalado, ele
// grava como antes, sem cifrar (e não regrava o que já está cifrado).
export function chaveDaCasa() {
  const minha = lerSegredos().chaveDaCasa;
  if (minha) return minha;
  if (path.basename(pasta()) === 'Solar-dev') {
    const doInstalado = lerSegredos(path.join(path.dirname(pasta()), 'Solar', 'segredos.bin')).chaveDaCasa;
    if (doInstalado) salvarSegredos({ chaveDaCasa: doInstalado });
    return doInstalado || null;
  }
  const nova = crypto.randomBytes(32).toString('hex');
  salvarSegredos({ chaveDaCasa: nova });
  return nova;
}
