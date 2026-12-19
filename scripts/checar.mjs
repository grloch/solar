// Conferência rápida sem Electron: sintaxe de todos os .mjs/.cjs/.js e o que dá para testar em
// Node puro (licença com chave de teste, .env, moradores). Roda no CI antes de gerar os instaladores.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let falhas = 0;
const ok = (cond, nome) => {
  console.log(`${cond ? 'ok  ' : 'ERRO'} ${nome}`);
  if (!cond) falhas++;
};

// 1. Sintaxe.
const arquivos = [];
(function andar(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) andar(p);
    else if (/\.(mjs|cjs|js)$/.test(e.name)) arquivos.push(p);
  }
})(path.join(raiz, 'src'));
for (const a of arquivos) {
  try {
    execFileSync(process.execPath, ['--check', a], { stdio: 'pipe' });
    ok(true, `sintaxe ${path.relative(raiz, a)}`);
  } catch (e) {
    ok(false, `sintaxe ${path.relative(raiz, a)}: ${e.stderr}`);
  }
}

// 2. Formato da licença com um par de teste (mesmo algoritmo e formato do solar-chaves).
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const b64 = (b) => Buffer.from(b).toString('base64url');
const dados = b64(JSON.stringify({ v: 1, casa: 'teste123', nome: 'Casa de teste', emitida: new Date().toISOString() }));
const chave = `SOLAR-${dados}.${b64(crypto.sign(null, Buffer.from(dados), privateKey))}`;
const m = chave.match(/^SOLAR-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
ok(Boolean(m) && crypto.verify(null, Buffer.from(m[1]), publicKey, Buffer.from(m[2], 'base64url')), 'licença: assinatura confere');
const adulterada = b64(JSON.stringify({ v: 1, casa: 'outra', nome: 'x' }));
ok(!crypto.verify(null, Buffer.from(adulterada), publicKey, Buffer.from(m[2], 'base64url')), 'licença: dados trocados não conferem');

// 3. Chave pública do programa existe e é Ed25519.
try {
  const pub = crypto.createPublicKey(fs.readFileSync(path.join(raiz, 'src', 'main', 'chave-publica.pem'), 'utf8'));
  ok(pub.asymmetricKeyType === 'ed25519', 'chave pública Ed25519');
} catch (e) {
  ok(false, 'chave pública: ' + e.message);
}

// 4. .env: ler e escrever de volta.
const { lerEnv, escreverEnv } = await import(new URL('../src/main/env.mjs', import.meta.url));
const env = lerEnv('A=1\nTELEGRAM_TOKEN="x y"\n# comentário\nexport B=2 # fim\nTUYA_ACCESS_ID=abc');
ok(env.A === '1' && env.TELEGRAM_TOKEN === 'x y' && env.B === '2', '.env: leitura');
const volta = lerEnv(escreverEnv(env));
ok(Object.keys(env).length === Object.keys(volta).length && Object.entries(env).every(([k, v]) => volta[k] === v), '.env: ida e volta');

// 5. Pacote: manifesto e arquivos preservados existem.
const man = JSON.parse(fs.readFileSync(path.join(raiz, 'pacote', 'solar.json'), 'utf8'));
ok(man.preservar.every((p) => fs.existsSync(path.join(raiz, 'pacote', p))), 'pacote: arquivos preservados existem');

if (falhas) {
  console.log(`\n${falhas} falha(s).`);
  process.exit(1);
}
console.log('\nTudo certo.');
