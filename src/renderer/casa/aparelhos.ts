// Os aparelhos como as telas os mostram: estado em linguagem de gente, ícone e o que dá para comandar.
import type { NomeIcone } from '../comum';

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
  luz?: Luz | null;
  pet?: Pet;
  temCamera?: boolean; // pote com câmera
}
export interface Comodo {
  id: string;
  nome: string;
  itens: Item[];
}

export const ESTADO_CAIXA: Record<string, string> = { pronta: 'Pronta', secando: 'Esperando a areia secar', limpando: 'Limpando', soneca: 'Modo soneca', pesando: 'Pesando', gato: 'Gato dentro' };
// "hoje 17:32", "ontem 08:00" ou "10/12 08:00".
export function quandoFoi(ms: number) {
  const d = new Date(ms);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(new Date()) - dia(d)) / 864e5);
  return `${dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

const TEXTOS: Record<string, Record<string, string>> = {
  lock: { locked: 'Trancada', unlocked: 'Destrancada', locking: 'Trancando...', unlocking: 'Destrancando...', jammed: 'Travada' },
  cover: { open: 'Aberta', closed: 'Fechada', opening: 'Abrindo...', closing: 'Fechando...' },
  media_player: { playing: 'Tocando', paused: 'Pausado', idle: 'Parado', off: 'Desligado', on: 'Ligado' },
  vacuum: { cleaning: 'Limpando', docked: 'Na base', returning: 'Voltando', idle: 'Parado', paused: 'Pausado' },
};
// O status das impressoras 3D (o mesmo de src/main/impressora.mjs).
export const ESTADO_IMPRESSORA: Record<string, string> = { running: 'imprimindo', prepare: 'preparando', pause: 'pausada', finish: 'terminou', failed: 'falhou', idle: 'parada', slicing: 'fatiando', init: 'iniciando', offline: 'desligada' };
export const ABERTURAS = ['door', 'window', 'opening', 'garage_door'];
export const ACIONAVEIS = ['light', 'switch', 'fan', 'input_boolean', 'scene', 'script', 'cover', 'lock', 'media_player', 'vacuum', 'climate', 'pote', 'caixa'];
export const PETS = ['pote', 'caixa']; // os comandos ficam na página do aparelho
export const LIGA_DESLIGA = ['light', 'switch', 'fan', 'input_boolean'];

export function textoEstado(i: Item): string {
  if (!i.disponivel) return 'Sem resposta';
  if (i.dominio === 'pote') return i.pet?.refeicao ? `Última refeição ${quandoFoi(i.pet.refeicao.em)}` : 'Sem refeição registrada';
  if (i.dominio === 'caixa') return i.pet?.alarmes?.[0] || ESTADO_CAIXA[i.estado] || i.estado;
  if (i.dominio === 'impressora') return `${(ESTADO_IMPRESSORA[i.estado] || i.estado).replace(/^./, (c) => c.toUpperCase())}${i.info?.[0] ? ` · ${i.info[0]}` : ''}`;
  const on = i.estado === 'on';
  if (i.dominio === 'light') return on ? 'Acesa' : 'Apagada';
  if (LIGA_DESLIGA.includes(i.dominio)) return on ? 'Ligado' : 'Desligado';
  if (i.dominio === 'scene') return 'Cena';
  if (i.dominio === 'script') return 'Rotina';
  if (i.dominio === 'climate') return i.estado === 'off' ? 'Desligado' : 'Ligado';
  if (i.dominio === 'binary_sensor') {
    if (ABERTURAS.includes(i.classe)) return on ? 'Aberta' : 'Fechada';
    if (['motion', 'occupancy', 'presence'].includes(i.classe)) return on ? 'Movimento' : 'Parado';
    if (i.classe === 'moisture') return on ? 'Molhado' : 'Seco';
    return on ? 'Ligado' : 'Desligado';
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
    sub = `${i.estado !== '' && Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : i.estado} ${i.unidade}`.trim();
  }
  // Fechadura que só abre na porta: o estado não diz nada; mostra a bateria e o que mais tiver.
  if (i.naPorta && i.disponivel) sub = (i.info || []).join(' · ') || '—';
  if (i.dominio === 'vacuum' && i.disponivel && i.info?.[0]) sub += ` · ${i.info[0]}`;
  if (i.nivel === 'ver' && ACIONAVEIS.includes(i.dominio)) sub += ' · só ver';
  if (i.dominio === 'light' && ligado(i) && i.luz?.brilho) sub += ` · ${i.luz.brilho}%`;
  return sub;
}
