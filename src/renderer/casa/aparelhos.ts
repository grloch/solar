// Os aparelhos como as telas os mostram: estado em linguagem de gente, ícone e o que dá para comandar.
import type { NomeIcone } from '../comum';
import { t, LOCAL } from '../idioma';

export interface Luz {
  regula: boolean;
  temp: boolean;
  cor: boolean;
  min: number;
  max: number;
  brilho: number;
  valorTemp?: number;
}
export interface Pet {
  refeicao?: { em: number; porcoes: number } | null;
  limpezas?: number;
  alarmes?: string[];
  areia?: string;
}
export interface Item {
  id: string;
  dominio: string;
  nome: string;
  comodo: string;
  estado: string;
  unidade: string;
  classe: string;
  disponivel: boolean;
  nivel: string;
  naPorta?: boolean;
  info?: string[];
  bateria?: number | null; // a do robô aspirador
  luz?: Luz | null;
  pet?: Pet;
  temCamera?: boolean; // pote com câmera
}
export interface Comodo {
  id: string;
  nome: string;
  itens: Item[];
}

export const ESTADO_CAIXA: Record<string, string> = { pronta: t('Pronta'), secando: t('Esperando a areia secar'), limpando: t('Limpando'), soneca: t('Modo soneca'), pesando: t('Pesando'), gato: t('Gato dentro') };
// "hoje 17:32", "ontem 08:00" ou "10/12 08:00".
export function quandoFoi(ms: number) {
  const d = new Date(ms);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(new Date()) - dia(d)) / 864e5);
  return `${dias === 0 ? t('hoje') : dias === 1 ? t('ontem') : d.toLocaleDateString(LOCAL, { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' })}`;
}

const TEXTOS: Record<string, Record<string, string>> = {
  lock: { locked: t('Trancada'), unlocked: t('Destrancada'), locking: t('Trancando...'), unlocking: t('Destrancando...'), jammed: t('Travada') },
  cover: { open: t('Aberta'), closed: t('Fechada'), opening: t('Abrindo...'), closing: t('Fechando...') },
  media_player: { playing: t('Tocando'), paused: t('Pausado'), idle: t('Parado'), off: t('Desligado'), on: t('Ligado') },
  vacuum: { cleaning: t('Limpando'), docked: t('Na base'), returning: t('Voltando'), idle: t('Parado'), paused: t('Pausado') },
};
// O status das impressoras 3D (o mesmo de src/main/impressora.mjs).
export const ESTADO_IMPRESSORA: Record<string, string> = { running: t('imprimindo'), prepare: t('preparando'), pause: t('pausada'), finish: t('terminou'), failed: t('falhou'), idle: t('parada'), slicing: t('fatiando'), init: t('iniciando'), offline: t('desligada') };
export const ABERTURAS = ['door', 'window', 'opening', 'garage_door'];
export const ACIONAVEIS = ['light', 'switch', 'fan', 'input_boolean', 'scene', 'script', 'cover', 'lock', 'media_player', 'vacuum', 'climate', 'pote', 'caixa'];
export const PETS = ['pote', 'caixa']; // os comandos ficam na página do aparelho
export const LIGA_DESLIGA = ['light', 'switch', 'fan', 'input_boolean'];

export function textoEstado(i: Item): string {
  if (!i.disponivel) return t('Sem resposta');
  if (i.dominio === 'pote') return i.pet?.refeicao ? t('Última refeição {quandoFoi}', { quandoFoi: quandoFoi(i.pet.refeicao.em) }) : t('Sem refeição registrada');
  if (i.dominio === 'caixa') return i.pet?.alarmes?.[0] || ESTADO_CAIXA[i.estado] || i.estado;
  if (i.dominio === 'impressora') return `${(ESTADO_IMPRESSORA[i.estado] || i.estado).replace(/^./, (c) => c.toUpperCase())}${i.info?.[0] ? ` · ${i.info[0]}` : ''}`;
  const on = i.estado === 'on';
  if (i.dominio === 'light') return on ? t('Acesa') : t('Apagada');
  if (LIGA_DESLIGA.includes(i.dominio)) return on ? t('Ligado') : t('Desligado');
  if (i.dominio === 'scene') return t('Cena');
  if (i.dominio === 'script') return t('Rotina');
  if (i.dominio === 'climate') return i.estado === 'off' ? t('Desligado') : t('Ligado');
  if (i.dominio === 'binary_sensor') {
    if (ABERTURAS.includes(i.classe)) return on ? t('Aberta') : t('Fechada');
    if (['motion', 'occupancy', 'presence'].includes(i.classe)) return on ? t('Movimento') : t('Parado');
    if (i.classe === 'moisture') return on ? t('Molhado') : t('Seco');
    return on ? t('Ligado') : t('Desligado');
  }
  return TEXTOS[i.dominio]?.[i.estado] || i.estado;
}

export const ligado = (i: Item) => i.disponivel && ['on', 'open', 'unlocked', 'playing', 'cleaning', 'limpando', 'gato', 'running', 'prepare'].includes(i.estado) && !['binary_sensor', 'sensor'].includes(i.dominio);
export const podeComandar = (i: Item) => ACIONAVEIS.includes(i.dominio) && i.disponivel && i.nivel !== 'ver' && !i.naPorta;

const ICONE_DO_TIPO: Record<string, NomeIcone> = { light: 'lampada', switch: 'tomada', input_boolean: 'tomada', fan: 'vento', climate: 'vento', lock: 'cadeado', cover: 'porta', media_player: 'som', vacuum: 'robo', scene: 'play', script: 'play', pote: 'comida', caixa: 'pata', impressora: 'impressora' };
export const iconeDe = (i: { dominio: string; classe?: string }): NomeIcone =>
  i.classe === 'battery' ? 'bateria' : ABERTURAS.includes(i.classe || '') ? 'porta' : ICONE_DO_TIPO[i.dominio] || 'sensor';

// O estado com os detalhes que cabem embaixo do nome.
export function textoDoBloco(i: Item) {
  let sub = textoEstado(i);
  if (i.dominio === 'sensor' && i.disponivel) {
    const n = Number(i.estado);
    sub = `${i.estado !== '' && Number.isFinite(n) ? n.toLocaleString(LOCAL, { maximumFractionDigits: 1 }) : i.estado} ${i.unidade}`.trim();
  }
  // Fechadura que só abre na porta: o estado não diz nada; mostra a bateria e o que mais tiver.
  if (i.naPorta && i.disponivel) sub = (i.info || []).join(' · ') || '—';
  if (i.dominio === 'vacuum' && i.disponivel && i.bateria != null) sub += ` · ${t('Bateria {n}%', { n: i.bateria.toLocaleString(LOCAL) })}`;
  if (i.nivel === 'ver' && ACIONAVEIS.includes(i.dominio)) sub += t(' · só ver');
  if (i.dominio === 'light' && ligado(i) && i.luz?.brilho) sub += ` · ${i.luz.brilho}%`;
  return sub;
}
