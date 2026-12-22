import { t, LOCAL, diasDaSemana } from '../idioma';
// O uso do banheiro e do pote dos pets em barras, sem tela: cada período vira uma barra com o principal (visitas ou
// refeições), o segundo número (limpezas ou porções) e, nos dias que a central ainda guarda inteiros, o que aconteceu.
// O scripts/checar.mjs testa este arquivo direto.
export type Unidade = 'day' | 'week' | 'month';
export interface DadosUso {
  registrando: boolean;
  estados: { em: number; estado: string }[];
  alarmes: { em: number; estado: string }[];
  visitas: { em: number; n: number }[];
  limpezas: { em: number; n: number }[];
  ultimaVisita: number;
}
export interface Serie {
  em: number;
  n: number;
}
export interface DadosPote {
  registrando: boolean;
  refeicoes: { em: number; porcoes: number; naMao: boolean }[];
  problemas: { em: number; motivo: string }[];
  somas: { refeicoes: Serie[]; porcoes: Serie[]; problemas: Serie[] };
  guardado: number; // daqui para trás a central só tem os totais
  ultima: { em: number; porcoes: number; naMao: boolean } | null;
  proxima: { em: number; porcoes: number } | null;
  naRede: boolean;
  bateria: number; // -1: o pote não informa
}
export interface Evento {
  em: number;
  texto: string;
  alarme?: boolean;
}
// Evento que conta na barra: no principal (conta) e no segundo número (extra).
type Contado = Evento & { conta?: boolean; extra?: number };
export interface Barra {
  inicio: Date;
  valor: number; // visitas ou refeições
  extra: number; // limpezas ou porções
  alarmes: number; // problemas na entrega do pote
  eventos: Evento[] | null; // null: antigo demais, só os totais
}
export interface Resultado {
  barras: Barra[];
  antes: Barra[];
  mediaAntes: number | null;
  media: number;
}
export const PERIODOS: { id: string; nome: string; unidade: Unidade; n: number }[] = [
  { id: '7d', nome: t('7 dias'), unidade: 'day', n: 7 },
  { id: '30d', nome: t('30 dias'), unidade: 'day', n: 30 },
  { id: '6m', nome: t('6 meses'), unidade: 'week', n: 26 },
  { id: '1a', nome: t('1 ano'), unidade: 'month', n: 12 },
  { id: '2a', nome: '2 anos', unidade: 'month', n: 24 },
];
// Mais que isso em "gato dentro" é a balança travada (a mesma regra da assistente).
const VISITA_MAX_MS = 30 * 60e3;
const ALARMES = [t('Lixeira cheia'), t('Reservatório de areia'), t('Tampa aberta'), t('Motor travado'), t('Proteção do gato')]; // um bit para cada
const SEMANA = diasDaSemana('short');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEM_LEITURA = ['unknown', 'unavailable', 'offline'];

export const numero = (n: number) => n.toLocaleString(LOCAL, { maximumFractionDigits: 1 });
export const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;
export function duracaoDe(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : t('{floor} h {v} min', { floor: Math.floor(m / 60), v: m % 60 });
}

// Os começos dos n períodos até o atual, do mais antigo ao mais novo, na hora local. A semana começa na segunda.
export function inicios(unidade: Unidade, n: number, agora: Date): Date[] {
  const [a, m, d] = [agora.getFullYear(), agora.getMonth(), agora.getDate()];
  return Array.from({ length: n }, (_, k) => n - 1 - k).map((i) =>
    unidade === 'day' ? new Date(a, m, d - i) : unidade === 'month' ? new Date(a, m - i, 1) : new Date(a, m, d - ((agora.getDay() + 6) % 7) - 7 * i),
  );
}

function eventosDe(u: DadosUso, agora: number): Contado[] {
  const lista: Contado[] = [];
  u.estados.forEach(({ em, estado }, i) => {
    const antes = u.estados[i - 1]?.estado;
    if (!antes || antes === estado) return;
    if (estado === 'limpando' && !SEM_LEITURA.includes(antes)) lista.push({ em, texto: t('Limpeza'), extra: 1 });
    if (estado === 'soneca') lista.push({ em, texto: t('Modo soneca') });
    if (estado !== 'gato') return;
    const fim = u.estados.slice(i + 1).find((x) => x.estado !== 'gato');
    const ms = (fim?.em ?? agora) - em;
    if (!fim && ms <= VISITA_MAX_MS) lista.push({ em, texto: t('Gato dentro agora') });
    else if (ms > VISITA_MAX_MS) lista.push({ em, texto: t('"Gato dentro" por {duracaoDe} (balança travada?)', { duracaoDe: duracaoDe(ms) }) });
    else if (!SEM_LEITURA.includes(fim!.estado)) lista.push({ em, texto: t('Visita de {duracaoDe}', { duracaoDe: duracaoDe(ms) }), conta: true });
  });
  let antes = -1; // a primeira leitura só diz como estava
  for (const { em, estado } of u.alarmes) {
    if (SEM_LEITURA.includes(estado)) continue;
    const bits = Number(estado) || 0;
    const novos = antes < 0 ? [] : ALARMES.filter((_, b) => bits & ~antes & (1 << b));
    antes = bits;
    if (novos.length) lista.push({ em, texto: novos.join(', '), alarme: true });
  }
  return lista.sort((a, b) => b.em - a.em);
}

// n barras do período pedido e as n de antes dele (para comparar). primeiro: o começo do registro (antes dele, os
// períodos não contam na média: não são períodos sem uso).
function agrupar(
  { principal, extra, alarmes = [], eventos, guardado, primeiro }: { principal: Serie[]; extra: Serie[]; alarmes?: Serie[]; eventos: Contado[]; guardado: number; primeiro: number },
  unidade: Unidade,
  n: number,
  agora: Date,
): Resultado {
  const comecos = inicios(unidade, n * 2, agora);
  const todas = comecos.map((inicio, i): Barra => {
    const [de, ate] = [inicio.getTime(), comecos[i + 1]?.getTime() ?? Infinity];
    const dentro = <T extends { em: number }>(l: T[]) => l.filter((x) => x.em >= de && x.em < ate);
    const soma = (l: Serie[]) => dentro(l).reduce((soma, x) => soma + x.n, 0);
    const doDia = unidade === 'day' ? dentro(eventos) : [];
    // As somas chegam com até 1 hora de atraso, e os eventos só cobrem os últimos dias: vale o que tiver mais.
    return {
      inicio,
      valor: Math.max(soma(principal), doDia.filter((e) => e.conta).length),
      extra: Math.max(soma(extra), doDia.reduce((soma, e) => soma + (e.extra || 0), 0)),
      alarmes: Math.max(soma(alarmes), doDia.filter((e) => e.alarme && e.conta === false).length),
      eventos: unidade === 'day' && ate > guardado ? doDia.map(({ em, texto, alarme }) => ({ em, texto, ...(alarme ? { alarme } : {}) })) : null,
    };
  });
  const antes = todas.slice(0, n);
  const atuais = todas.slice(n);
  const comRegistro = atuais.filter((_, i) => (atuais[i + 1]?.inicio.getTime() ?? Infinity) > primeiro);
  const media = (l: Barra[]) => (l.length ? l.reduce((soma, b) => soma + b.valor, 0) / l.length : 0);
  return { barras: atuais, antes, media: media(comRegistro), mediaAntes: primeiro <= antes[0].inicio.getTime() ? media(antes) : null };
}

// Banheiro: visitas e limpezas.
export function barras(u: DadosUso, unidade: Unidade, n: number, agora = new Date()): Resultado {
  const guardado = u.estados[0]?.em ?? Infinity;
  const eventos = unidade === 'day' ? eventosDe(u, agora.getTime()) : [];
  return agrupar({ principal: u.visitas, extra: u.limpezas, eventos, guardado, primeiro: Math.min(guardado, u.visitas[0]?.em ?? Infinity) }, unidade, n, agora);
}

const porcoesDe = (n: number) => `${n} ${n === 1 ? t('porção') : t('porções')}`;
// Pote: refeições e porções; os problemas na entrega ficam marcados no dia.
export function barrasPote(u: DadosPote, unidade: Unidade, n: number, agora = new Date()): Resultado {
  const eventos: Contado[] = [
    ...u.refeicoes.map((r) => ({ em: r.em, texto: r.porcoes ? (r.naMao ? t('Refeição de {porcoes}, na mão', { porcoes: porcoesDe(r.porcoes) }) : t('Refeição de {porcoes}, programada', { porcoes: porcoesDe(r.porcoes) })) : r.naMao ? t('Refeição, na mão') : t('Refeição, programada'), conta: true, extra: r.porcoes })),
    ...u.problemas.map((p) => ({ em: p.em, texto: p.motivo === 'sem_rede' ? t('Não soltou a ração do horário (sem conexão)') : t('Não soltou a ração do horário'), alarme: true, conta: false })),
  ].sort((a, b) => b.em - a.em);
  const primeiro = Math.min(u.guardado, u.somas.refeicoes[0]?.em ?? Infinity);
  return agrupar({ principal: u.somas.refeicoes, extra: u.somas.porcoes, alarmes: u.somas.problemas, eventos, guardado: u.guardado, primeiro }, unidade, n, agora);
}

export function rotuloDaBarra(b: Barra, i: number, total: number, unidade: Unidade) {
  const d = b.inicio;
  if (unidade === 'day') return total <= 7 ? SEMANA[d.getDay()] : (total - 1 - i) % 5 === 0 ? String(d.getDate()) : '';
  if (unidade === 'week') return (total - 1 - i) % 5 === 0 ? `${d.getDate()}/${d.getMonth() + 1}` : '';
  if (total > 12 && i % 3 !== 0) return '';
  return d.getMonth() === 0 ? `${MESES[0]}/${String(d.getFullYear()).slice(2)}` : MESES[d.getMonth()];
}
export function tituloDaBarra(b: Barra, unidade: Unidade, atual: boolean) {
  const d = b.inicio;
  const dia = `${d.getDate()}/${d.getMonth() + 1}`;
  if (unidade === 'day') return atual ? t('Hoje') : `${SEMANA[d.getDay()]}, ${dia}`;
  if (unidade === 'week') return atual ? t('Esta semana') : t('Semana de {dia}', { dia });
  return atual ? t('Este mês') : `${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}
