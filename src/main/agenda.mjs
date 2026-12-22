// Agenda de cada morador: os links .ics dele (Meu perfil, "Agendas"), lidos aqui no Solar. As agendas são segredo
// de cada um: não passam pela central (lá, quem administra a central veria os links), e cada um vê só a própria.
// Lê o .ics (eventos, repetições, exceções e remarcações, fusos) e junta os feriados nacionais.
// As contas não leem nem gravam nada (o scripts/checar.mjs testa); buscar() é a única parte que sai para a rede.
import crypto from 'node:crypto';
import { t, nt } from './traduzir.mjs';

// ---------- Leitura do .ics ----------
const desdobrar = (texto) => String(texto || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
const semEscape = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

// Uma linha "NOME;PARAM=X;PARAM2=Y:valor".
function linha(l) {
  const i = l.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (i < 0) return null;
  const [nome, ...params] = l.slice(0, i).split(';');
  return { nome: nome.toUpperCase(), params: Object.fromEntries(params.map((p) => p.split('=')).map(([k, v = '']) => [k.toUpperCase(), v.replace(/^"|"$/g, '')])), valor: l.slice(i + 1) };
}

// Fusos do Windows (o Outlook manda assim) para os do resto do mundo. O que não estiver aqui vale como hora local.
const DO_WINDOWS = {
  'E. South America Standard Time': 'America/Sao_Paulo', 'SA Eastern Standard Time': 'America/Cayenne', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
  'Central Brazilian Standard Time': 'America/Cuiaba', 'SA Western Standard Time': 'America/La_Paz', 'SA Pacific Standard Time': 'America/Bogota',
  'Bahia Standard Time': 'America/Bahia', 'Tocantins Standard Time': 'America/Araguaina', 'UTC': 'UTC', 'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
};
const fusoValido = (tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return '';
  }
};
const fusoDe = (tz) => (tz ? fusoValido(DO_WINDOWS[tz] || tz) : '');

// Quanto um fuso está à frente do UTC (ms) num instante.
function deslocamento(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
// Hora de relógio (a, m, d, h, mi, s) num fuso -> instante. Sem fuso: a hora deste computador.
export function instante(w, tz) {
  if (!tz) return new Date(w.a, w.m - 1, w.d, w.h, w.mi, w.s).getTime();
  const chute = Date.UTC(w.a, w.m - 1, w.d, w.h, w.mi, w.s);
  const instante = chute - deslocamento(chute, tz);
  return chute - deslocamento(instante, tz);
}
// Instante -> hora de relógio num fuso (para repetir no mesmo horário de relógio).
function relogio(ms, tz) {
  const d = tz ? new Date(ms + deslocamento(ms, tz)) : new Date(ms);
  const u = tz ? (k) => d[`getUTC${k}`]() : (k) => d[`get${k}`]();
  return { a: u('FullYear'), m: u('Month') + 1, d: u('Date'), h: u('Hours'), mi: u('Minutes'), s: u('Seconds') };
}

// DTSTART/DTEND/EXDATE/RECURRENCE-ID: { w (relógio), tz, diaTodo, ms }.
function data(p, padraoTz) {
  const v = p.valor.trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const w = { a: +m[1], m: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
  const diaTodo = !m[4] || p.params.VALUE === 'DATE';
  const tz = diaTodo ? '' : m[7] ? 'UTC' : fusoDe(p.params.TZID) || padraoTz;
  return { w, tz, diaTodo, ms: instante(w, tz) };
}
const listaDeDatas = (p, tz) => p.valor.split(',').map((v) => data({ ...p, valor: v }, tz)).filter(Boolean);

function duracao(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
  if (!m) return 0;
  const ms = ((+m[2] || 0) * 7 * 864e5) + ((+m[3] || 0) * 864e5) + ((+m[4] || 0) * 36e5) + ((+m[5] || 0) * 6e4) + ((+m[6] || 0) * 1e3);
  return m[1] === '-' ? -ms : ms;
}

// O .ics em { nome, eventos: [{ uid, titulo, inicio, fim, regra, excecoes, recorrencia, status, ... }] }.
export function lerIcs(texto) {
  const linhas = desdobrar(texto).split('\n');
  let nome = '';
  let tzPadrao = '';
  const eventos = [];
  let ev = null;
  let dentro = 0; // componentes dentro do evento (VALARM), que não contam
  for (const l of linhas) {
    const p = linha(l);
    if (!p) continue;
    if (p.nome === 'BEGIN' && p.valor.toUpperCase() === 'VEVENT') {
      ev = { props: [] };
      dentro = 0;
      continue;
    }
    if (ev && p.nome === 'BEGIN') dentro++;
    if (ev && p.nome === 'END' && p.valor.toUpperCase() !== 'VEVENT') {
      dentro--;
      continue;
    }
    if (ev && p.nome === 'END') {
      eventos.push(ev.props);
      ev = null;
      continue;
    }
    if (ev) {
      if (!dentro) ev.props.push(p);
      continue;
    }
    if (p.nome === 'X-WR-CALNAME') nome = semEscape(p.valor).trim();
    if (p.nome === 'X-WR-TIMEZONE') tzPadrao = fusoDe(p.valor.trim());
  }
  return {
    nome,
    eventos: eventos
      .map((props) => {
        const um = (n) => props.find((x) => x.nome === n);
        const inicio = um('DTSTART') && data(um('DTSTART'), tzPadrao);
        if (!inicio) return null;
        let fim = um('DTEND') && data(um('DTEND'), tzPadrao);
        const dur = um('DURATION') ? duracao(um('DURATION').valor) : inicio.diaTodo ? 864e5 : 0;
        const texto = (n) => (um(n) ? semEscape(um(n).valor).trim() : '');
        return {
          uid: texto('UID'),
          titulo: texto('SUMMARY'),
          local: texto('LOCATION'),
          descricao: texto('DESCRIPTION'),
          status: texto('STATUS').toUpperCase(),
          ocupado: texto('X-MICROSOFT-CDO-BUSYSTATUS').toUpperCase(),
          inicio,
          duracao: fim ? fim.ms - inicio.ms : dur,
          regra: um('RRULE') ? Object.fromEntries(um('RRULE').valor.split(';').map((x) => x.split('=')).map(([k, v]) => [k.toUpperCase(), v])) : null,
          excecoes: props.filter((x) => x.nome === 'EXDATE').flatMap((x) => listaDeDatas(x, inicio.tz || tzPadrao)).map((d) => d.ms),
          recorrencia: um('RECURRENCE-ID') ? data(um('RECURRENCE-ID'), inicio.tz || tzPadrao)?.ms ?? null : null,
        };
      })
      .filter(Boolean),
  };
}

// ---------- Repetições (RRULE) ----------
const DIAS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const diasNoMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const diaDaSemana = (a, m, d) => new Date(Date.UTC(a, m - 1, d)).getUTCDay();
const somaDias = (w, n) => {
  const data = new Date(Date.UTC(w.a, w.m - 1, w.d + n));
  return { ...w, a: data.getUTCFullYear(), m: data.getUTCMonth() + 1, d: data.getUTCDate() };
};
// Os dias de um mês que a regra pede (BYMONTHDAY, BYDAY com ou sem posição), ou o dia do começo.
function diasDoMes(a, m, regra, w0) {
  const n = diasNoMes(a, m);
  if (regra.BYMONTHDAY) return regra.BYMONTHDAY.split(',').map(Number).map((x) => (x < 0 ? n + x + 1 : x)).filter((x) => x >= 1 && x <= n);
  if (regra.BYDAY) {
    const dias = [];
    for (const b of regra.BYDAY.split(',')) {
      const mm = /^([+-]?\d+)?([A-Z]{2})$/.exec(b);
      if (!mm) continue;
      const alvo = DIAS.indexOf(mm[2]);
      const todos = [];
      for (let d = 1; d <= n; d++) if (diaDaSemana(a, m, d) === alvo) todos.push(d);
      if (!mm[1]) dias.push(...todos);
      else {
        const k = Number(mm[1]);
        const d = k > 0 ? todos[k - 1] : todos[todos.length + k];
        if (d) dias.push(d);
      }
    }
    return [...new Set(dias)];
  }
  return w0.d <= n ? [w0.d] : [];
}

// As vezes de um evento entre de e ate (ms), como inícios (ms).
export function repeticoes(ev, de, ate) {
  const r = ev.regra;
  const tz = ev.inicio.tz;
  if (!r) return ev.inicio.ms + ev.duracao > de && ev.inicio.ms < ate ? [ev.inicio.ms] : [];
  const w0 = ev.inicio.w;
  const passo = Math.max(1, Number(r.INTERVAL) || 1);
  const limite = r.COUNT ? Number(r.COUNT) : Infinity;
  const ultimo = r.UNTIL ? data({ valor: r.UNTIL, params: {} }, tz)?.ms ?? Infinity : Infinity;
  const fora = new Set(ev.excecoes);
  const saida = [];
  let contadas = 0;
  const contar = (w) => {
    const ms = instante({ ...w, h: w0.h, mi: w0.mi, s: w0.s }, tz);
    if (ms < ev.inicio.ms) return true;
    if (ms > ultimo || contadas >= limite || ms >= ate) return false;
    contadas++;
    if (!fora.has(ms) && ms + ev.duracao > de) saida.push(ms);
    return true;
  };
  const freq = String(r.FREQ || '').toUpperCase();
  // Sem COUNT, as voltas antes de "de" não precisam ser contadas: começa perto dele (evento diário desde 2015).
  const periodo = { DAILY: 864e5, WEEKLY: 7 * 864e5, MONTHLY: 31 * 864e5, YEARLY: 366 * 864e5 }[freq]; // por cima: nunca pula além de "de"
  const i0 = !r.COUNT && periodo ? Math.max(0, Math.floor((de - ev.inicio.ms) / (periodo * passo)) - 2) : 0;
  for (let i = i0, segue = true; segue && i < i0 + 3000; i++) {
    let candidatos = [];
    if (freq === 'DAILY') candidatos = [somaDias(w0, i * passo)];
    else if (freq === 'WEEKLY') {
      const inicioDaSemana = somaDias(w0, -((diaDaSemana(w0.a, w0.m, w0.d) + 6) % 7) + i * 7 * passo); // semana começa na segunda
      const dias = r.BYDAY ? r.BYDAY.split(',').map((b) => DIAS.indexOf(b.slice(-2))).filter((x) => x >= 0) : [diaDaSemana(w0.a, w0.m, w0.d)];
      candidatos = dias.map((x) => somaDias(inicioDaSemana, (x + 6) % 7)).sort((a, b) => Date.UTC(a.a, a.m, a.d) - Date.UTC(b.a, b.m, b.d));
    } else if (freq === 'MONTHLY') {
      const instante = w0.m - 1 + i * passo;
      const a = w0.a + Math.floor(instante / 12);
      const m = (instante % 12) + 1;
      candidatos = diasDoMes(a, m, r, w0).sort((x, y) => x - y).map((d) => ({ ...w0, a, m, d }));
    } else if (freq === 'YEARLY') {
      const a = w0.a + i * passo;
      const meses = r.BYMONTH ? r.BYMONTH.split(',').map(Number) : [w0.m];
      candidatos = meses.sort((x, y) => x - y).flatMap((m) => (r.BYDAY || r.BYMONTHDAY ? diasDoMes(a, m, r, w0) : w0.d <= diasNoMes(a, m) ? [w0.d] : []).sort((x, y) => x - y).map((d) => ({ ...w0, a, m, d })));
    } else {
      contar(w0);
      break;
    }
    for (const w of candidatos) if (!(segue = contar(w))) break;
  }
  return saida;
}

// ---------- Eventos de uma agenda, já repetidos e com as remarcações ----------
const CANCELADO = /^\s*(cancelad[oa]|canceled|cancelled)\s*:\s*/i;
const RECUSADO = /^\s*(recusad[oa]|declined)\s*:\s*/i;
export function eventosDe(ics, agenda, de, ate) {
  const { eventos } = typeof ics === 'string' ? lerIcs(ics) : ics;
  const remarcados = new Map(); // uid -> Set(início original)
  for (const e of eventos) if (e.recorrencia != null) (remarcados.get(e.uid) || remarcados.set(e.uid, new Set()).get(e.uid)).add(e.recorrencia);
  const saida = [];
  for (const e of eventos) {
    const pulos = e.recorrencia == null ? remarcados.get(e.uid) : null;
    for (const inicio of repeticoes(e, de, ate)) {
      if (pulos?.has(inicio)) continue;
      const fim = inicio + Math.max(0, e.duracao);
      const titulo = e.titulo || t('(sem título)');
      saida.push({
        id: `${agenda}:${e.uid || titulo}:${inicio}`,
        agenda,
        titulo: titulo.replace(CANCELADO, '').replace(RECUSADO, '') || t('(sem título)'),
        inicio,
        fim,
        diaTodo: e.inicio.diaTodo,
        local: e.local,
        descricao: e.descricao.slice(0, 2000),
        cancelado: e.status === 'CANCELLED' || CANCELADO.test(titulo),
        recusado: RECUSADO.test(titulo),
        provisorio: e.status === 'TENTATIVE' || e.ocupado === 'TENTATIVE',
      });
    }
  }
  return saida;
}

// ---------- Feriados nacionais ----------
export function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(ano, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}
const FIXOS = [[1, 1, nt('Confraternização Universal')], [4, 21, nt('Tiradentes')], [5, 1, nt('Dia do Trabalho')], [9, 7, nt('Independência')], [10, 12, nt('Nossa Senhora Aparecida')], [11, 2, nt('Finados')], [11, 15, nt('Proclamação da República')], [11, 20, nt('Consciência Negra')], [12, 25, nt('Natal')]];
export function feriados(de, ate) {
  const saida = [];
  for (let ano = new Date(de).getFullYear(); ano <= new Date(ate).getFullYear(); ano++) {
    const p = pascoa(ano);
    const daPascoa = (n, nome) => [new Date(ano, p.getMonth(), p.getDate() + n), nome];
    const dias = [...FIXOS.map(([m, d, nome]) => [new Date(ano, m - 1, d), nome]), daPascoa(-48, 'Carnaval'), daPascoa(-47, 'Carnaval'), daPascoa(-2, 'Sexta-feira Santa'), daPascoa(60, 'Corpus Christi')];
    for (const [d, nome] of dias) {
      const inicio = d.getTime();
      if (inicio + 864e5 > de && inicio < ate) saida.push({ id: `feriados:${inicio}:${nome}`, agenda: 'feriados', titulo: nome, inicio, fim: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), diaTodo: true, local: '', descricao: '', cancelado: false, recusado: false, provisorio: false });
    }
  }
  return saida;
}

// ---------- Buscar as agendas de um morador ----------
export const linksDe = (m) => String(m?.agendas || '').split(/\s+/).map((x) => x.trim().replace(/^webcal:\/\//i, 'https://')).filter((x) => /^https?:\/\//i.test(x));
const idDoLink = (url) => crypto.createHash('sha1').update(url).digest('hex').slice(0, 8);
const guardadas = new Map(); // url -> { em, texto }
const VALE_MS = 10 * 60e3;

async function baixar(url, forcar) {
  const g = guardadas.get(url);
  if (g && !forcar && Date.now() - g.em < VALE_MS) return g.lido;
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { Accept: 'text/calendar, */*' } });
  if (!r.ok) throw new Error(t('a agenda respondeu {status}', { status: r.status }));
  const texto = await r.text();
  if (!/BEGIN:VCALENDAR/i.test(texto)) throw new Error(t('o link não é de uma agenda (.ics)'));
  const lido = lerIcs(texto);
  guardadas.set(url, { em: Date.now(), lido });
  return lido;
}

// As agendas do morador, uma a uma, para ele ver e apagar uma só: o nome que a agenda dá a si mesma e o site de onde
// vem (nunca o link inteiro, que é a chave dela).
const siteDe = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
const semLink = (e) => (e.name === 'TimeoutError' ? t('não respondeu a tempo') : String(e.message || e).replace(/https?:\/\/\S+/g, ''));
export async function listaDeAgendas(m) {
  return Promise.all(
    linksDe(m).map(async (url, n) => {
      const base = { id: idDoLink(url), site: siteDe(url) };
      try {
        return { ...base, nome: (await baixar(url)).nome || `Agenda ${n + 1}` };
      } catch (e) {
        return { ...base, nome: guardadas.get(url)?.lido?.nome || `Agenda ${n + 1}`, erro: semLink(e) };
      }
    }),
  );
}

// O texto das agendas sem a de "id" (as outras ficam como estão).
export function semAgenda(m, id) {
  const links = linksDe(m);
  if (!links.some((u) => idDoLink(u) === id)) throw new Error(t('Essa agenda já não está no seu perfil.'));
  return links.filter((u) => idDoLink(u) !== id).join('\n');
}

// Junta links novos (um ou vários, um por linha) aos que já estão: cada um é conferido antes (precisa responder
// como agenda); o repetido e o que falha ficam de fora, com o motivo, e os bons entram mesmo assim.
export async function comAgendasNovas(m, texto) {
  const atuais = linksDe(m);
  const pedidos = String(texto || '').split(/\s+/).map((x) => x.trim()).filter(Boolean);
  if (!pedidos.length) throw new Error(t('Cole pelo menos um link de agenda.'));
  const novos = [];
  const problemas = [];
  for (const [n, bruto] of pedidos.entries()) {
    const url = bruto.replace(/^webcal:\/\//i, 'https://');
    const qual = pedidos.length > 1 ? `Link ${n + 1}` : 'O link';
    if (!/^https?:\/\//i.test(url)) problemas.push(`${qual} não é um endereço (começa com https:// ou webcal://)`);
    else if ([...atuais, ...novos].includes(url)) problemas.push(t('{qual} já está no seu perfil', { qual }));
    else
      try {
        await baixar(url, true);
        novos.push(url);
      } catch (e) {
        problemas.push(`${qual}: ${semLink(e)}`);
      }
  }
  return { texto: [...atuais, ...novos].join('\n'), novos: novos.length, problemas };
}

// As agendas e os eventos do morador entre de e ate. O link nunca sai daqui (nem no erro).
export async function agendaDe(m, de, ate, { forcar = false } = {}) {
  const links = linksDe(m);
  const agendas = [];
  const eventos = [];
  await Promise.all(
    links.map(async (url, n) => {
      const id = idDoLink(url);
      try {
        const lido = await baixar(url, forcar);
        agendas[n] = { id, nome: lido.nome || `Agenda ${n + 1}` };
        eventos.push(...eventosDe(lido, id, de, ate));
      } catch (e) {
        agendas[n] = { id, nome: guardadas.get(url)?.lido?.nome || `Agenda ${n + 1}`, erro: semLink(e) };
      }
    }),
  );
  agendas.push({ id: 'feriados', nome: 'Feriados' });
  eventos.push(...feriados(de, ate));
  return { agendas: agendas.filter(Boolean), eventos: eventos.sort((a, b) => a.inicio - b.inicio || a.fim - b.fim) };
}
