import { t, nt } from './traduzir.mjs';
// Página Histórico (só administrador), trazida do mordomo (camera-relay/historico.mjs): o que aconteceu na casa
// nos últimos 7 dias, pelo logbook da central. O logbook traz tudo (centenas de linhas por hora): aqui fica só o que
// uma pessoa quer ler. Fora: idas e vindas de "indisponível" (lâmpadas desligadas no interruptor, nuvens que caem),
// sensores de movimento, controles internos dos aparelhos e as rotinas que rodam sozinhas o tempo todo.
//
// info(entityId) -> { nome, classe } (o nome que a central dá e a device_class), para escrever a frase.

export const DIAS = 7;
const SEM_ESTADO = new Set(['unavailable', 'unknown', '']);
// Rotinas que rodam por relógio ou a cada mudança de sensor: não são "acontecimentos".
const ROTINA_DE_RELOGIO = /time pattern|padrão de tempo/i;

const LIGA = { on: nt('ligou'), off: nt('desligou') };
const POR_DOMINIO = {
  light: { on: nt('acendeu'), off: nt('apagou') },
  switch: LIGA,
  fan: LIGA,
  climate: { off: nt('desligou'), cool: nt('começou a esfriar'), heat: nt('começou a aquecer'), auto: nt('ligou no automático'), dry: nt('ligou para secar'), fan_only: nt('ligou só o ventilador') },
  media_player: { on: nt('ligou'), off: nt('desligou') },
  vacuum: { cleaning: nt('começou a limpar'), returning: nt('voltando para a base'), docked: nt('voltou para a base'), error: nt('com erro') },
  lock: { locked: nt('trancou'), unlocked: nt('destrancou'), open: nt('abriu'), jammed: nt('travou com erro') },
  person: { home: nt('chegou em casa'), not_home: nt('saiu de casa') },
  cover: { open: nt('abriu'), closed: nt('fechou') },
  alarm_control_panel: { armed_away: nt('armou (fora de casa)'), armed_home: nt('armou (em casa)'), armed_night: nt('armou (noite)'), disarmed: nt('desarmou'), triggered: nt('disparou') },
};
// Sensores de abrir e fechar, e os de perigo. Movimento e presença ficam de fora (mudam o tempo todo).
const ABRE = { on: nt('abriu'), off: nt('fechou') };
const POR_CLASSE = {
  door: ABRE,
  window: ABRE,
  garage_door: ABRE,
  opening: ABRE,
  moisture: { on: nt('detectou água'), off: nt('secou') },
  smoke: { on: nt('detectou fumaça'), off: nt('normalizou') },
  gas: { on: nt('detectou gás'), off: nt('normalizou') },
  carbon_monoxide: { on: nt('detectou monóxido de carbono'), off: nt('normalizou') },
  safety: { on: nt('detectou perigo'), off: nt('normalizou') },
  tamper: { on: nt('foi mexido'), off: nt('normalizou') },
};
// O tipo (para o ícone e o filtro da tela).
const TIPO = { light: 'luz', switch: 'luz', fan: 'luz', climate: 'luz', scene: 'luz', person: 'pessoa', lock: 'porta', cover: 'porta', vacuum: 'aparelho', media_player: 'aparelho', alarm_control_panel: 'alarme' };
const TIPO_DA_CLASSE = { door: 'porta', window: 'porta', garage_door: 'porta', opening: 'porta' };

// Os sensores dos pets que o Solar cria (src/main/banheiro.mjs): o banheiro (estado) e o pote (refeição, problemas).
const BANHEIRO = /^sensor\.banheiro_.+_estado$/;
const POTE_REFEICAO = /^sensor\.pote_.+_refeicao$/;
const POTE_PROBLEMAS = /^sensor\.pote_.+_problemas$/;
const NO_BANHEIRO = { gato: nt('o pet entrou'), limpando: 'limpeza' };

// "Luminária Luminária" (aparelho + entidade com o mesmo nome) -> "Luminária".
const limpo = (n) => String(n ?? '').replace(/^(.+?)\s+\1$/, '$1').trim();
// A hora da entrada: a central manda segundos (WebSocket) ou um texto ISO (REST).
const quando = (w) => (typeof w === 'number' ? Math.round(w * 1000) : Date.parse(w));

// Uma entrada do logbook -> { em, texto, tipo, chave, valor } ou null (fica de fora).
export function acontecimento(e, info = () => ({})) {
  const id = String(e?.entity_id ?? '');
  const [dominio, obj = ''] = id.split('.');
  const estado = String(e?.state ?? '');
  const em = quando(e?.when);
  if (!Number.isFinite(em)) return null;
  const { nome: nomeDaCentral, classe } = info(id) || {};
  const nome = limpo(e?.name || nomeDaCentral || obj.replace(/_/g, ' '));
  if (dominio === 'automation') {
    if (!id || ROTINA_DE_RELOGIO.test(e?.message ?? '') || obj.startsWith('solar_')) return null;
    return { em, texto: t('Rotina: {nome}', { nome }), tipo: 'rotina' };
  }
  if (dominio === 'script') return estado === 'on' && !obj.startsWith('solar_') ? { em, texto: t('Script: {nome}', { nome }), tipo: 'rotina' } : null;
  if (dominio === 'scene') return SEM_ESTADO.has(estado) ? null : { em, texto: t('Cena: {nome}', { nome }), tipo: 'luz' };
  if (SEM_ESTADO.has(estado)) return null;
  if (BANHEIRO.test(id)) return NO_BANHEIRO[estado] ? { em, texto: `${nome}: ${t(NO_BANHEIRO[estado])}`, tipo: 'pet', chave: id, valor: estado } : null;
  if (POTE_REFEICAO.test(id)) return Date.parse(estado) ? { em: Date.parse(estado), texto: t('{nome}: refeição servida', { nome: limpo(nome.replace(/: última refeição$/, '')) }), tipo: 'pet', chave: id, valor: estado } : null;
  if (POTE_PROBLEMAS.test(id)) return Number(estado) > 0 ? { em, texto: t('{nome}: problema na entrega', { nome: limpo(nome.replace(/: problemas na entrega$/, '')) }), tipo: 'pet', chave: id, valor: estado } : null;
  const verbo = dominio === 'binary_sensor' ? POR_CLASSE[classe]?.[estado] : POR_DOMINIO[dominio]?.[estado];
  if (!verbo) return null;
  const tipo = dominio === 'binary_sensor' ? TIPO_DA_CLASSE[classe] || 'alarme' : TIPO[dominio] || 'outro';
  return { em, texto: t('{nome} {verbo}', { nome, verbo: t(verbo) }), tipo, chave: id, valor: estado };
}

// As entradas do logbook -> os acontecimentos desde `desde` (ms), do mais novo ao mais antigo: [{ em, texto, tipo }].
// O mesmo valor de novo (depois de um "indisponível") não conta duas vezes; o problema do pote só conta quando sobe.
export function acontecimentos(entradas, info, desde = 0) {
  const ultimo = new Map();
  const itens = [];
  for (const e of [...(entradas || [])].sort((a, b) => quando(a?.when) - quando(b?.when))) {
    const x = acontecimento(e, info);
    if (!x) continue;
    if (x.chave) {
      const antes = ultimo.get(x.chave);
      ultimo.set(x.chave, x.valor);
      if (antes === x.valor) continue;
      if (POTE_PROBLEMAS.test(x.chave) && antes !== undefined && Number(x.valor) <= Number(antes)) continue;
      if (POTE_PROBLEMAS.test(x.chave) && antes === undefined) continue; // a primeira leitura só marca o ponto de partida
    }
    if (x.em < desde) continue;
    itens.push({ em: x.em, texto: x.texto, tipo: x.tipo });
  }
  return itens.sort((a, b) => b.em - a.em).slice(0, 3000);
}
