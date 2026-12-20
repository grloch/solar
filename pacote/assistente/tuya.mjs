// Nuvem da Tuya (projeto do iot.tuya.com, chaves TUYA_ACCESS_ID e TUYA_ACCESS_SECRET): para os aparelhos
// que a central não sabe comandar, como o pote de ração e a caixa de areia (pets.mjs). Só usa o ID e o
// Secret; sem eles, nada aqui é chamado.
//
// Assinatura (HMAC-SHA256): id [+ acesso] + hora + texto, onde texto = método, sha256(corpo), vazio e caminho.
import crypto from 'node:crypto';

const ENDPOINT = 'https://openapi.tuyaus.com';

export const temNuvem = (env) => Boolean(env.TUYA_ACCESS_ID && env.TUYA_ACCESS_SECRET);

export function criarNuvem(env) {
  const { TUYA_ACCESS_ID: id, TUYA_ACCESS_SECRET: segredo } = env;
  const base = (env.TUYA_ENDPOINT || ENDPOINT).replace(/\/+$/, '');
  let acesso = null; // { valor, ate }

  async function pedir(metodo, caminho, corpo, { entrar = true, denovo = true } = {}) {
    const texto = corpo === undefined ? '' : JSON.stringify(corpo);
    const token = entrar ? await entrarNaNuvem() : '';
    const t = String(Date.now());
    const resumo = crypto.createHash('sha256').update(texto).digest('hex');
    const assinar = id + token + t + [metodo, resumo, '', caminho].join('\n');
    const r = await fetch(base + caminho, {
      method: metodo,
      headers: {
        client_id: id,
        sign: crypto.createHmac('sha256', segredo).update(assinar).digest('hex').toUpperCase(),
        t,
        sign_method: 'HMAC-SHA256',
        ...(token ? { access_token: token } : {}),
        ...(texto ? { 'Content-Type': 'application/json' } : {}),
      },
      body: texto || undefined,
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json();
    if (d.success) return d.result;
    // Acesso vencido antes da hora: entra de novo, uma vez.
    if (entrar && denovo && [1010, 1011].includes(d.code)) {
      acesso = null;
      return pedir(metodo, caminho, corpo, { denovo: false });
    }
    throw new Error(`A nuvem da Tuya recusou o pedido (${d.code}: ${d.msg}).`);
  }

  async function entrarNaNuvem() {
    if (acesso && Date.now() < acesso.ate) return acesso.valor;
    const r = await pedir('GET', '/v1.0/token?grant_type=1', undefined, { entrar: false });
    acesso = { valor: r.access_token, ate: Date.now() + (r.expire_time - 60) * 1000 };
    return acesso.valor;
  }

  const caminhoDe = (aparelho) => `/v2.0/cloud/thing/${encodeURIComponent(aparelho)}`;
  return {
    // O que o aparelho informa agora: { codigo: valor }.
    async propriedades(aparelho) {
      const r = await pedir('GET', `${caminhoDe(aparelho)}/shadow/properties`);
      return Object.fromEntries((r?.properties || []).map((p) => [p.code, p.value]));
    },
    naRede: async (aparelho) => (await pedir('GET', caminhoDe(aparelho)))?.is_online !== false,
    mandar: (aparelho, valores) => pedir('POST', `${caminhoDe(aparelho)}/shadow/properties/issue`, { properties: JSON.stringify(valores) }),
  };
}
