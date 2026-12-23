import { t } from '../idioma';
// O dicionário de humores (docs/HUMORES.md): o que todo avatar faz. Cada avatar implementa todos os humores e todos os
// momentos daqui (os tipos obrigam: Record<Humor, ...> e Record<Momento, ...>). Humor novo entra aqui primeiro e depois
// em todos os avatares.

export const HUMORES = {
  normal: { nome: t('Normal'), grupo: 'fundo', desc: t('Está tudo bem; a casa está viva.') },
  pego: { nome: t('Pego'), grupo: 'fundo', desc: t('Está no colo (o dedo segurando).') },
  duvida: { nome: t('Dúvida'), grupo: 'fundo', desc: t('A casa fez uma pergunta e espera a resposta.') },
  atento: { nome: t('Atento'), grupo: 'fundo', desc: t('A casa tem um aviso para você.') },
  tedio: { nome: t('Tédio'), grupo: 'fundo', desc: t('Nada acontece há um tempo.') },
  cochilo: { nome: t('Cochilo'), grupo: 'fundo', desc: t('Ninguém deu atenção faz tempo; cochilando de dia.') },
  dormindo: { nome: t('Dormindo'), grupo: 'fundo', desc: t('É madrugada; a casa está quieta.') },
  desligado: { nome: t('Desligado'), grupo: 'fundo', desc: t('Sem conexão com a casa.') },
  feliz: { nome: t('Feliz'), grupo: 'reacao', ms: 1800, desc: t('Gostei (carinho, alguém chegou, respondeu a pergunta).') },
  cocegas: { nome: t('Cócegas'), grupo: 'reacao', ms: 2200, desc: t('Está fazendo cócegas.') },
  surpreso: { nome: t('Surpreso'), grupo: 'reacao', ms: 1500, desc: t('Opa, aconteceu algo.') },
  semjeito: { nome: t('Sem jeito'), grupo: 'reacao', ms: 2000, desc: t('Vergonha, encabulado.') },
  indignado: { nome: t('Indignado'), grupo: 'reacao', ms: 2400, desc: t('Desconfiança, "hum, sei".') },
  curioso: { nome: t('Curioso'), grupo: 'reacao', ms: 3000, desc: t('Algo chamou a atenção.') },
  bocejo: { nome: t('Bocejo'), grupo: 'reacao', ms: 1600, desc: t('Sono chegando.') },
  pigarro: { nome: t('Pigarro'), grupo: 'reacao', ms: 1200, desc: t('"Ahem": tem algo esperando você.') },
} as const satisfies Record<string, { nome: string; grupo: 'fundo' | 'reacao'; ms?: number; desc: string }>;
export type Humor = keyof typeof HUMORES;
export const duracao = (h: Humor) => ('ms' in HUMORES[h] ? (HUMORES[h] as { ms: number }).ms : 1500);

// O que acontece; cada avatar decide com que reação responde (a personalidade dele).
export const MOMENTOS = {
  carinho: t('Carinho'),
  pulo: t('Pulo'),
  cocegas: t('Cócegas'),
  colo: t('Pegar no colo'),
  solto: t('Soltar do colo'),
  chegada: t('Chegada'),
  porta: t('Porta'),
  aviso: t('Aviso'),
  pergunta: t('Pergunta'),
  resposta: t('Resposta'),
  pet: t('Pet'),
  voltou: t('Voltou'),
} as const;
export type Momento = keyof typeof MOMENTOS;

// Um avatar desenhado num canvas. O que a tela (e, depois, o celular) pede a ele.
export interface Avatar {
  fundo(h: Humor): void; // o humor que dura (aviso aberto, madrugada...)
  reagir(h: Humor): void; // um humor curto, que volta ao fundo sozinho
  momento(m: Momento): void;
  manias: { id: string; nome: string }[];
  mania(id: string): void;
  musica(sim: boolean): void;
  robo(sim: boolean): void;
  impressora(sim: boolean): void; // a impressora 3D imprimindo: de vez em quando, uma camada na frente dele
  lento(sim: boolean): void; // câmera lenta, para ver os quadros
  opcoes: { id: string; nome: string }[]; // opções de desenho do avatar (ex.: a pupila dos Olhos)
  opcao(id: string, sim: boolean): void;
  opcaoPadrao: Record<string, boolean>; // como as opções começam
  fantasia(f: Fantasia | null): void;
  ouvir(fn: (atual: Humor, fundo: Humor) => void): void;
  parar(): void;
}

// As fantasias das datas: todo avatar veste todas (Record<Fantasia, ...>). Aparecem na semana da data (dos 6 dias antes
// até o dia); cada morador escolhe em Meu perfil entre automática (pela data), nenhuma ou uma fixa.
export const FANTASIAS = { natal: t('Natal'), anonovo: t('Ano Novo'), pascoa: t('Páscoa'), carnaval: t('Carnaval') } as const;
export type Fantasia = keyof typeof FANTASIAS;
const SEMANA = 6;
const DIA = 86400e3;
// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano).
export function pascoa(ano: number) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}
// A fantasia da data (pela semana de cada uma), ou null.
export function fantasiaDaData(agora = new Date()): Fantasia | null {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const ano = agora.getFullYear();
  const p = pascoa(ano);
  const datas: [Fantasia, Date][] = [
    ['natal', new Date(ano, 11, 25)],
    ['anonovo', new Date(ano, 0, 1)],
    ['anonovo', new Date(ano + 1, 0, 1)],
    ['pascoa', p],
    ['carnaval', new Date(p.getFullYear(), p.getMonth(), p.getDate() - 47)], // terça de Carnaval
  ];
  for (const [f, data] of datas) {
    const falta = Math.round((data.getTime() - hoje) / DIA);
    if (falta >= 0 && falta <= SEMANA) return f;
  }
  return null;
}
