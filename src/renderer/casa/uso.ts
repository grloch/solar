// O uso do banheiro dos pets em barras, sem tela: cada período vira uma barra com as visitas, as limpezas e, nos
// dias que a central ainda guarda inteiros, o que aconteceu. O scripts/checar.mjs testa este arquivo direto.
export type Unidade = 'day' | 'week' | 'month';
export interface DadosUso {
  registrando: boolean;
  estados: { em: number; estado: string }[];
  alarmes: { em: number; estado: string }[];
  visitas: { em: number; n: number }[];
  limpezas: { em: number; n: number }[];
  ultimaVisita: number;
}
export interface Evento {
  em: number;
  texto: string;
  alarme?: boolean;
}
export interface Barra {
  inicio: Date;
  visitas: number;
  limpezas: number;
  eventos: Evento[] | null; // null: antigo demais, só os totais
}
export const PERIODOS: { id: string; nome: string; unidade: Unidade; n: number }[] = [
  { id: '7d', nome: '7 dias', unidade: 'day', n: 7 },
  { id: '30d', nome: '30 dias', unidade: 'day', n: 30 },
  { id: '6m', nome: '6 meses', unidade: 'week', n: 26 },
  { id: '1a', nome: '1 ano', unidade: 'month', n: 12 },
  { id: '2a', nome: '2 anos', unidade: 'month', n: 24 },
];
// Mais que isso em "gato dentro" é a balança travada (a mesma regra da assistente).
const VISITA_MAX_MS = 30 * 60e3;
const ALARMES = ['Lixeira cheia', 'Reservatório de areia', 'Tampa aberta', 'Motor travado', 'Proteção do gato']; // um bit para cada
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEM_LEITURA = ['unknown', 'unavailable', 'offline'];

export const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;
export function duracaoDe(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// Os começos dos n períodos até o atual, do mais antigo ao mais novo, na hora local. A semana começa na segunda.
export function inicios(unidade: Unidade, n: number, agora: Date): Date[] {
  const [a, m, d] = [agora.getFullYear(), agora.getMonth(), agora.getDate()];
  return Array.from({ length: n }, (_, k) => n - 1 - k).map((i) =>
    unidade === 'day' ? new Date(a, m, d - i) : unidade === 'month' ? new Date(a, m - i, 1) : new Date(a, m, d - ((agora.getDay() + 6) % 7) - 7 * i),
  );
}

function eventosDe(u: DadosUso, agora: number): (Evento & { visita?: boolean; limpeza?: boolean })[] {
  const lista: (Evento & { visita?: boolean; limpeza?: boolean })[] = [];
  u.estados.forEach(({ em, estado }, i) => {
    const antes = u.estados[i - 1]?.estado;
    if (!antes || antes === estado) return;
    if (estado === 'limpando' && !SEM_LEITURA.includes(antes)) lista.push({ em, texto: 'Limpeza', limpeza: true });
    if (estado === 'soneca') lista.push({ em, texto: 'Modo soneca' });
    if (estado !== 'gato') return;
    const fim = u.estados.slice(i + 1).find((x) => x.estado !== 'gato');
    const ms = (fim?.em ?? agora) - em;
    if (!fim && ms <= VISITA_MAX_MS) lista.push({ em, texto: 'Gato dentro agora' });
    else if (ms > VISITA_MAX_MS) lista.push({ em, texto: `"Gato dentro" por ${duracaoDe(ms)} (balança travada?)` });
    else if (!SEM_LEITURA.includes(fim!.estado)) lista.push({ em, texto: `Visita de ${duracaoDe(ms)}`, visita: true });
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

// n barras do período pedido e as n de antes dele (para comparar).
export function barras(u: DadosUso, unidade: Unidade, n: number, agora = new Date()): { barras: Barra[]; antes: Barra[]; mediaAntes: number | null; media: number } {
  const comecos = inicios(unidade, n * 2, agora);
  const eventos = unidade === 'day' ? eventosDe(u, agora.getTime()) : [];
  const guardado = u.estados[0]?.em ?? Infinity; // daqui para trás a central só tem os totais
  const todas = comecos.map((inicio, i): Barra => {
    const [de, ate] = [inicio.getTime(), comecos[i + 1]?.getTime() ?? Infinity];
    const dentro = <T extends { em: number }>(l: T[]) => l.filter((x) => x.em >= de && x.em < ate);
    const soma = (l: { em: number; n: number }[]) => dentro(l).reduce((t, x) => t + x.n, 0);
    const doDia = dentro(eventos);
    // As somas chegam com até 1 hora de atraso, e os eventos só cobrem os últimos dias: vale o que tiver mais.
    return {
      inicio,
      visitas: Math.max(soma(u.visitas), doDia.filter((e) => e.visita).length),
      limpezas: Math.max(soma(u.limpezas), doDia.filter((e) => e.limpeza).length),
      eventos: unidade === 'day' && ate > guardado ? doDia.map(({ em, texto, alarme }) => ({ em, texto, alarme })) : null,
    };
  });
  const antes = todas.slice(0, n);
  const atuais = todas.slice(n);
  // Média só do que foi registrado: os dias de antes do primeiro registro não são dias sem visita.
  const primeiro = Math.min(guardado, u.visitas[0]?.em ?? Infinity);
  const comRegistro = atuais.filter((_, i) => (atuais[i + 1]?.inicio.getTime() ?? Infinity) > primeiro);
  const media = (l: Barra[]) => (l.length ? l.reduce((t, b) => t + b.visitas, 0) / l.length : 0);
  return { barras: atuais, antes, media: media(comRegistro), mediaAntes: primeiro <= antes[0].inicio.getTime() ? media(antes) : null };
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
  if (unidade === 'day') return atual ? 'Hoje' : `${SEMANA[d.getDay()]}, ${dia}`;
  if (unidade === 'week') return atual ? 'Esta semana' : `Semana de ${dia}`;
  return atual ? 'Este mês' : `${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}
