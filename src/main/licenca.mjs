// Licença por casa. A chave da casa e a lista de casas cortadas são assinadas (Ed25519) com uma
// chave privada que só o dono do Solar tem; aqui só vai a chave pública, que confere.
//
// Chave da casa: SOLAR-<dados>.<assinatura> (base64url); dados = {v, casa, nome, emitida, validade}.
// Lista: arquivo público no ramo "licencas" do repositório, refeita todo dia, com prazo
// (valida_ate). Sem internet, a casa segue com a última lista até esse prazo; depois para.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const CHAVE_PUBLICA = crypto.createPublicKey(fs.readFileSync(path.join(aqui, 'chave-publica.pem'), 'utf8'));

export const URL_LISTA = 'https://raw.githubusercontent.com/grloch/solar/licencas/licencas.json';
// Casa recém-instalada que ainda não conseguiu baixar a lista: quanto tempo ela roda assim.
const TOLERANCIA_SEM_LISTA = 7 * 24 * 3600e3;

const b64 = (s) => Buffer.from(s, 'base64url');
const confere = (dados, assinatura) => {
  try {
    return crypto.verify(null, Buffer.from(dados), CHAVE_PUBLICA, b64(assinatura));
  } catch {
    return false;
  }
};

// Lê e confere a chave digitada. Devolve os dados da casa ou lança um erro explicando.
export function lerChave(texto) {
  const limpo = String(texto || '').trim().replace(/\s+/g, '');
  const m = limpo.match(/^SOLAR-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) throw new Error('Chave em formato errado: ela começa com SOLAR- e tem um ponto no meio.');
  if (!confere(m[1], m[2])) throw new Error('Chave inválida: a assinatura não confere.');
  const dados = JSON.parse(b64(m[1]).toString('utf8'));
  if (dados.validade && Date.parse(dados.validade) < Date.now()) {
    throw new Error(`Chave vencida em ${dados.validade}.`);
  }
  return { ...dados, chave: limpo };
}

function lerLista(json) {
  if (!json?.dados || !json?.assinatura || !confere(json.dados, json.assinatura)) return null;
  return JSON.parse(b64(json.dados).toString('utf8'));
}

// Confere a licença da casa. Devolve { estado, mensagem, lista? } com estado:
// ok | cortada | vencida | sem_chave | sem_lista (tolerância correndo).
export async function verificar(config, { baixar = fetch } = {}) {
  if (!config?.licenca) return { estado: 'sem_chave', mensagem: 'Esta casa ainda não tem chave.' };
  let casa;
  try {
    casa = lerChave(config.licenca);
  } catch (e) {
    return { estado: 'vencida', mensagem: e.message };
  }

  let lista = null;
  let guardar = null;
  try {
    const r = await baixar(`${URL_LISTA}?t=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
    if (r.ok) {
      const json = await r.json();
      lista = lerLista(json);
      // Só guarda uma lista mais nova que a que já tinha (ninguém volta no tempo com uma velha).
      const antiga = config.ultimaLista ? lerLista(config.ultimaLista.json) : null;
      if (lista && (!antiga || Date.parse(lista.gerada) >= Date.parse(antiga.gerada))) {
        guardar = { json, baixadaEm: new Date().toISOString() };
      } else if (lista) {
        lista = antiga;
      }
    }
  } catch {
    // Sem internet: segue com a última lista guardada.
  }
  const guardada = config.ultimaLista ? lerLista(config.ultimaLista.json) : null;
  const usada = lista || guardada;

  if (!usada) {
    const desde = Date.parse(config.instaladoEm || 0) || Date.now();
    const resta = desde + TOLERANCIA_SEM_LISTA - Date.now();
    if (resta <= 0) {
      return { estado: 'vencida', mensagem: 'Faz mais de 7 dias que o Solar não consegue conferir a licença (sem internet?).' };
    }
    return { estado: 'sem_lista', mensagem: `Sem conferir a licença ainda; ${Math.ceil(resta / 864e5)} dia(s) de tolerância.` };
  }
  if (usada.cortadas?.includes(casa.casa)) {
    return { estado: 'cortada', mensagem: 'A licença desta casa foi cortada.', casa, guardar };
  }
  if (Date.parse(usada.valida_ate) < Date.now()) {
    return { estado: 'vencida', mensagem: 'A última lista de licenças venceu e não deu para baixar outra (sem internet?).', casa, guardar };
  }
  return { estado: 'ok', mensagem: `Licença em dia (${casa.nome}).`, casa, guardar };
}
