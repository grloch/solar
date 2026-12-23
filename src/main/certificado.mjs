// O certificado do painel do celular (HTTPS na rede de casa): gerado pelo próprio Solar, assinado por ele mesmo, sem
// depender de ninguém. Nenhum navegador o conhece; o app do Android guarda a marca dele (o resumo SHA-256) na primeira
// conexão e daí em diante só aceita esse (Principal.java, Seguro.java). Chave de curva elíptica (P-256), que o Android 5
// já entende. O certificado é montado aqui, em DER, porque o Node não gera certificados.
import crypto from 'node:crypto';

const tamanho = (n) => {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let x = n; x > 0; x = Math.floor(x / 256)) bytes.unshift(x & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
};
const tlv = (tag, ...partes) => {
  const corpo = Buffer.concat(partes);
  return Buffer.concat([Buffer.from([tag]), tamanho(corpo.length), corpo]);
};
const seq = (...p) => tlv(0x30, ...p);
const conjunto = (...p) => tlv(0x31, ...p);
function oid(texto) {
  const n = texto.split('.').map(Number);
  const bytes = [n[0] * 40 + n[1]];
  for (const v of n.slice(2)) {
    const grupo = [v & 0x7f];
    for (let x = Math.floor(v / 128); x > 0; x = Math.floor(x / 128)) grupo.unshift(0x80 | (x & 0x7f));
    bytes.push(...grupo);
  }
  return tlv(0x06, Buffer.from(bytes));
}
const inteiro = (b) => tlv(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
const texto = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
// Datas até 2049 em UTCTime; depois, GeneralizedTime (a regra do X.509).
function data(d) {
  const iso = d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
  return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(iso.slice(2))) : tlv(0x18, Buffer.from(iso));
}

const ECDSA_SHA256 = '1.2.840.10045.4.3.2';
const NOME_COMUM = '2.5.4.3';

// Um certificado novo e a chave dele, em PEM. Vale por 20 anos (a marca guardada no celular não muda).
export function gerarCertificado({ nome = 'Solar', agora = new Date() } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const nomeDer = seq(conjunto(seq(oid(NOME_COMUM), texto(nome))));
  const serie = crypto.randomBytes(16);
  serie[0] &= 0x7f;
  const algoritmo = seq(oid(ECDSA_SHA256));
  const ate = new Date(agora);
  ate.setUTCFullYear(ate.getUTCFullYear() + 20);
  const tbs = seq(
    inteiro(serie),
    algoritmo,
    nomeDer,
    seq(data(new Date(agora.getTime() - 86400e3)), data(ate)),
    nomeDer,
    publicKey.export({ type: 'spki', format: 'der' }),
  );
  const assinatura = crypto.sign('sha256', tbs, { key: privateKey, dsaEncoding: 'der' });
  const der = seq(tbs, algoritmo, tlv(0x03, Buffer.from([0]), assinatura));
  const pem = (rotulo, b) => `-----BEGIN ${rotulo}-----\n${b.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${rotulo}-----\n`;
  return { cert: pem('CERTIFICATE', der), key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

// A marca do certificado (SHA-256 do DER, em hexadecimal): a mesma que o app calcula e guarda.
export const marcaDe = (certPem) => new crypto.X509Certificate(certPem).fingerprint256.replace(/:/g, '').toLowerCase();
