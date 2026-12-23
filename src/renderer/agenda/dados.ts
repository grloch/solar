// A agenda de quem está usando (agenda:eventos, lida no Solar a partir dos links .ics de Meu perfil), o relógio que
// faz "agora" e "em 10 min" andarem, e o ajuste de cada pessoa (quantos dias, fins de semana, recusadas e
// canceladas), que vale para a Casa e para a página da Agenda.
import { useEffect, useState } from 'react';
import { chamar, type Resposta } from '../solar';
import { t, LOCAL } from '../idioma';

export interface Evento {
  id: string;
  agenda: string;
  titulo: string;
  inicio: number;
  fim: number;
  diaTodo: boolean;
  local: string;
  descricao: string;
  cancelado: boolean;
  recusado: boolean;
  provisorio: boolean;
}
export interface Agenda {
  id: string;
  nome: string;
  erro?: string;
}
export interface Dados {
  agendas: Agenda[];
  eventos: Evento[];
  semLinks: boolean;
  rede?: boolean;
}

const ATUALIZA_MS = 5 * 60e3;

// O que já foi lido, por pessoa e intervalo: entrar de novo na página (ou trocar de visão e voltar) mostra na hora, sem
// o "carregando", e só pede de novo depois de 5 minutos (ou no Atualizar).
const lidas = new Map<string, { em: number; dados: Dados }>();
const chaveDe = (de: number, ate: number) => `${quem || 'eu'}|${de}|${ate}`;

// Os eventos entre de e ate (ms), lidos de novo a cada 5 minutos.
export function useAgenda(de: number, ate: number) {
  const chave = chaveDe(de, ate);
  const [dados, setDados] = useState<Dados | null>(() => lidas.get(chave)?.dados || null);
  const [erro, setErro] = useState('');
  const [vez, setVez] = useState(0);
  const [forcar, setForcar] = useState(false);
  useEffect(() => {
    let vivo = true;
    const guardada = lidas.get(chave);
    if (guardada) setDados(guardada.dados);
    const falta = guardada && !forcar ? ATUALIZA_MS - (Date.now() - guardada.em) : 0;
    if (falta <= 0) {
      chamar<Resposta & Dados>('agenda:eventos', { de, ate, forcar }).then(
        (r) => {
          if (r.ok) lidas.set(chave, { em: Date.now(), dados: r });
          if (vivo) r.ok ? (setDados(r), setErro('')) : setErro(r.mensagem || t('Não deu para ler a agenda.'));
        },
        (e) => vivo && setErro(String(e?.message || e)),
      );
    }
    setForcar(false);
    const relogio = setTimeout(() => setVez((v) => v + 1), falta > 0 ? falta : ATUALIZA_MS);
    return () => {
      vivo = false;
      clearTimeout(relogio);
    };
  }, [chave, vez]);
  return { dados, erro, recarregar: () => (setForcar(true), setVez((v) => v + 1)) };
}

// O agora, andando de minuto em minuto (na virada do minuto).
export function useAgora() {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    let relogio: ReturnType<typeof setTimeout>;
    const marcar = () => {
      setAgora(Date.now());
      relogio = setTimeout(marcar, 60e3 - (Date.now() % 60e3) + 50);
    };
    relogio = setTimeout(marcar, 60e3 - (Date.now() % 60e3) + 50);
    return () => clearTimeout(relogio);
  }, []);
  return agora;
}

// ---------- Ajuste (de cada pessoa, neste computador) ----------
export type Fds = 'mostrar' | 'esconder' | 'compromisso';
export interface Ajuste {
  dias: number;
  fds: Fds;
  fora: boolean; // recusadas e canceladas aparecem, riscadas
  ocultas: string[]; // agendas escondidas
}
export const DIAS_MIN = 2;
export const DIAS_MAX = 7;
const PADRAO: Ajuste = { dias: 5, fds: 'mostrar', fora: false, ocultas: [] };
const EVENTO = 'agenda-ajuste';
let quem = '';
export const definirQuem = (id: string) => void (quem = id);
const chave = () => `agenda.ajuste.${quem || 'eu'}`;

function lerAjuste(): Ajuste {
  let a: Partial<Ajuste> = {};
  try {
    a = JSON.parse(localStorage.getItem(chave()) || '{}');
  } catch {}
  return {
    dias: Math.min(DIAS_MAX, Math.max(DIAS_MIN, Number(a.dias) || PADRAO.dias)),
    fds: a.fds === 'esconder' || a.fds === 'compromisso' ? a.fds : 'mostrar',
    fora: a.fora === true,
    ocultas: Array.isArray(a.ocultas) ? a.ocultas.map(String) : [],
  };
}
export function useAjuste(): [Ajuste, (a: Ajuste) => void] {
  const [ajuste, setAjuste] = useState(lerAjuste);
  useEffect(() => {
    const mudou = () => setAjuste(lerAjuste());
    window.addEventListener(EVENTO, mudou);
    return () => window.removeEventListener(EVENTO, mudou);
  }, []);
  return [ajuste, (a) => (localStorage.setItem(chave(), JSON.stringify(a)), window.dispatchEvent(new Event(EVENTO)))];
}

// ---------- Dias e cores ----------
export const inicioDoDia = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
export const maisDias = (ms: number, n: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
};
const fimDeSemana = (ms: number) => [0, 6].includes(new Date(ms).getDay());

// Os dias a mostrar a partir de hoje: "dias" dias, pulando o fim de semana escondido (ou vazio, no "só com
// compromisso"), que não conta.
// Os dias de um intervalo, a partir de "inicio" (para trás, com passo -1). Hoje nunca é pulado.
export function diasDaAgenda(inicio: number, a: Ajuste, temCompromisso: (dia: number) => boolean, passo: 1 | -1 = 1) {
  const hoje = inicioDoDia(Date.now());
  const lista: number[] = [];
  for (let i = 0; lista.length < a.dias && i < 21; i++) {
    const d = maisDias(inicio, i * passo);
    const pula = d !== hoje && fimDeSemana(d) && (a.fds === 'esconder' || (a.fds === 'compromisso' && !temCompromisso(d)));
    if (!pula) lista.push(d);
  }
  return passo === 1 ? lista : lista.reverse();
}
// Os eventos que tocam um dia (o de vários dias aparece em cada um; o que começou antes e segue entra hoje).
export const doDia = (eventos: Evento[], dia: number) => eventos.filter((e) => e.inicio < maisDias(dia, 1) && e.fim > dia && !(e.diaTodo && e.fim <= dia));

// O que aparece: sem as agendas escondidas e, se o ajuste pedir, sem recusadas e canceladas.
export const visiveis = (eventos: Evento[], a: Ajuste) => eventos.filter((e) => !a.ocultas.includes(e.agenda) && (a.fora || !(e.recusado || e.cancelado)));

// A cor segue a agenda (a ordem da lista), nunca a posição na tela. Feriados sempre no mesmo tom.
const PALETA = ['#5b9be8', '#5bd88a', '#f0a35e', '#b08ce8', '#e87ab0', '#4ec9c9', '#e8c35b'];
export function coresDe(agendas: Agenda[]) {
  const cores: Record<string, string> = { feriados: '#e8635b' };
  agendas.filter((a) => a.id !== 'feriados').forEach((a, i) => (cores[a.id] = PALETA[i % PALETA.length]));
  return cores;
}

export const hora = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });
// curto (as colunas dos dias no celular): "Qui, 24", numa linha só.
export function nomeDoDia(dia: number, hoje: number, curto = false) {
  if (dia === hoje) return t('Hoje');
  if (dia === maisDias(hoje, 1)) return t('Amanhã');
  if (curto) {
    const d = new Date(dia);
    const s = d.toLocaleDateString(LOCAL, { weekday: 'short' }).replace('.', '');
    return `${s[0].toUpperCase()}${s.slice(1)}, ${d.getDate()}`;
  }
  const texto = new Date(dia).toLocaleDateString(LOCAL, { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
  return texto[0].toUpperCase() + texto.slice(1);
}
export function emQuanto(ms: number, agora: number) {
  const min = Math.max(1, Math.round((ms - agora) / 60e3));
  return min < 60 ? t('em {min} min', { min }) : min % 60 ? t('em {h} h {min}', { h: Math.floor(min / 60), min: min % 60 }) : t('em {h} h', { h: Math.floor(min / 60) });
}
