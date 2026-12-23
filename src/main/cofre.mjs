// Os segredos da casa cifrados no disco: o .env (cada valor secreto) e o arquivo de segredos de cada morador.
// AES-256-GCM, com a chave guardada só pelo Solar da casa (nos segredos dele, pelo sistema); a assistente a recebe
// ao ser ligada, pelo ambiente, e nunca a grava. A pasta da casa (~/solar) e as cópias dela ficam sem nada legível.
// O pacote/assistente/cofre.mjs é cópia deste (o checar confere).
import crypto from 'node:crypto';

export const PREFIXO = 'cifrado:1:';
export const cifrado = (texto) => String(texto ?? '').startsWith(PREFIXO);

// A chave em texto (64 letras hexadecimais) vira os 32 bytes; qualquer outra coisa, nenhuma chave.
export function chaveDe(hex) {
  const s = String(hex || '').trim();
  return /^[0-9a-f]{64}$/i.test(s) ? Buffer.from(s, 'hex') : null;
}
export const novaChave = () => crypto.randomBytes(32).toString('hex');

export function cifrar(texto, chave) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', chave, iv);
  const corpo = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return PREFIXO + Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64url');
}

// Texto que não está cifrado volta como veio (a casa de antes de cifrar). Sem a chave certa, lança.
export function decifrar(texto, chave) {
  const s = String(texto ?? '');
  if (!cifrado(s)) return s;
  if (!chave) throw new Error('sem a chave');
  const b = Buffer.from(s.slice(PREFIXO.length), 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', chave, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
