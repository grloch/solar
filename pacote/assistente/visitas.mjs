// Visitas e hóspedes de passagem, cadastrados pelo bot (/visita, /hospede, /visitas) por um administrador ou
// morador. Quem cadastra recebe um link (t.me/<bot>?start=v<código>) para mandar à pessoa: com ele, ela usa o bot
// até o fim do prazo, com o que o perfil Visita pode (luzes e cenas), o Wi-Fi das visitas (WIFI_VISITA, em Chaves)
// e recados para quem a cadastrou. Visita vale até uma hora do dia (padrão: 23:59); hóspede, até um dia.
//
// Enquanto houver alguém cadastrado, a central sabe pelo evento solar_visita (binary_sensor.visita_em_casa, do
// solar/casa.yaml): as rotinas de "saí de casa" e "casa vazia" contam a visita como gente em casa.
// O cadastro fica em /dados/visitas.json (só a assistente lê: tem os códigos dos links).
import crypto from 'node:crypto';
import { lerDados, gravarDados, ha, registrar } from './casa.mjs';
import { t } from './traduzir.mjs';

const ARQUIVO = 'visitas.json';
const DIA_MS = 864e5;

// ---------- Contas (sem ler nem gravar: o scripts/checar.mjs testa) ----------
const dois = (n) => String(n).padStart(2, '0');
const noDia = (base, dias, h = 23, m = 59) => {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + dias);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

// "/visita Ana até 18h", "/visita Ana 18:30", "/hospede Ana até 22/12", "/hospede Ana 3 dias", "/hospede Ana amanhã".
// Devolve { nome, ate } ou { erro }. A hora de visita que já passou hoje vale para amanhã.
export function lerCadastro(tipo, texto, agora = Date.now()) {
  let resto = String(texto || '').trim();
  let ate;
  if (tipo === 'visita') {
    const m = /\s*(?:at[ée]\s+)?(?:[àa]s\s+)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))$/i.exec(resto);
    if (m && Number(m[1]) < 24 && Number(m[2] ?? m[3] ?? 0) < 60) {
      resto = resto.slice(0, m.index).trim();
      const h = Number(m[1]);
      const min = Number(m[2] ?? m[3] ?? 0);
      ate = noDia(agora, 0, h, min);
      if (ate <= agora) ate = noDia(agora, 1, h, min);
    } else ate = noDia(agora, 0);
  } else {
    const data = /\s*(?:at[ée]\s+)?(?:o\s+dia\s+)?(\d{1,2})\/(\d{1,2})$/i.exec(resto);
    const dias = /\s*(?:por\s+)?(\d{1,2})\s*dias?$/i.exec(resto);
    const amanha = /\s*(?:at[ée]\s+)?amanh[ãa]$/i.exec(resto);
    if (data) {
      const hoje = new Date(agora);
      const [dia, mes] = [Number(data[1]), Number(data[2])];
      let d = new Date(hoje.getFullYear(), mes - 1, dia, 23, 59);
      if (d.getMonth() !== mes - 1 || d.getDate() !== dia) return { erro: t('Essa data não existe.') };
      if (d.getTime() < noDia(agora, 0, 0, 0)) d = new Date(hoje.getFullYear() + 1, mes - 1, dia, 23, 59); // 05/01 em dezembro
      resto = resto.slice(0, data.index).trim();
      ate = d.getTime();
    } else if (dias) {
      resto = resto.slice(0, dias.index).trim();
      ate = noDia(agora, Math.max(1, Number(dias[1])));
    } else if (amanha) {
      resto = resto.slice(0, amanha.index).trim();
      ate = noDia(agora, 1);
    } else return { erro: 'Até quando? Por exemplo: /hospede Ana até 22/12 (ou "3 dias", "amanhã").' };
    if (ate - agora > 61 * DIA_MS) return { erro: t('Hóspede fica no máximo 60 dias.') };
  }
  const nome = resto.replace(/^at[ée]$/i, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!nome) return { erro: tipo === 'visita' ? 'Quem? Por exemplo: /visita Ana (ou /visita Ana até 18h).' : 'Quem? Por exemplo: /hospede Ana até 22/12.' };
  return { nome, ate };
}

// "hoje às 18:00", "amanhã às 18:00", "22/12" (hóspede e prazos longos: o dia basta).
export function prazo(ate, agora = Date.now()) {
  const d = new Date(ate);
  const hora = `${dois(d.getHours())}:${dois(d.getMinutes())}`;
  if (ate <= noDia(agora, 0)) return t('hoje às {hora}', { hora });
  if (ate <= noDia(agora, 1)) return d.getHours() === 23 && d.getMinutes() === 59 ? t('amanhã') : t('amanhã às {hora}', { hora });
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
}

// Quem pode cadastrar: administradores e o perfil Morador (criança e visita, não).
export const podeCadastrar = (m) => m?.perfil === 'admin' || m?.perfil === 'morador';
// O convidado como "morador" para as permissões: o perfil Visita decide o que ele vê e comanda.
export const comoMorador = (c) => ({ id: `visita-${c.id}`, nome: c.nome, perfil: 'visita' });
export const ativos = (lista, agora = Date.now()) => (lista || []).filter((c) => c.ate > agora);
// O que vai para a central (sem códigos nem chats).
export const resumoDaCentral = (lista, agora = Date.now()) => {
  const a = ativos(lista, agora);
  return { convidados: a.map((c) => c.nome), hospede: a.some((c) => c.tipo === 'hospede'), ate: a.length ? new Date(Math.max(...a.map((c) => c.ate))).toISOString() : null };
};

// ---------- Com o disco e a central ----------
const ler = () => ({ convidados: [], ...lerDados(ARQUIVO, {}) });
const gravar = (d) => gravarDados(ARQUIVO, d);
export const lista = () => ativos(ler().convidados);
export const porId = (id) => lista().find((c) => c.id === id) || null;
export const doChat = (chat) => lista().find((c) => c.chat && c.chat === String(chat)) || null;

let publicado = '';
export async function publicar(forcar = false) {
  const corpo = resumoDaCentral(ler().convidados);
  const assinatura = JSON.stringify(corpo);
  if (!forcar && assinatura === publicado) return;
  await ha('events/solar_visita', { metodo: 'POST', corpo });
  publicado = assinatura;
}
const publicarJa = () => publicar().catch((e) => registrar('visitas: a central não soube:', e.message));

// Cadastra (o mesmo nome ainda no prazo só muda o prazo e o tipo). Devolve { convidado, novo }.
export function adicionar(tipo, nome, ate, quem) {
  const d = ler();
  d.convidados = ativos(d.convidados);
  let c = d.convidados.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
  const novo = !c;
  if (c) Object.assign(c, { tipo, ate });
  else {
    c = { id: crypto.randomBytes(4).toString('hex'), tipo, nome, ate, quem, codigo: crypto.randomBytes(16).toString('base64url'), chat: '' };
    d.convidados.push(c);
  }
  gravar(d);
  publicarJa();
  registrar(`visitas: ${nome} (${tipo}) até ${new Date(ate).toLocaleString('pt-BR')}`);
  return { convidado: c, novo };
}

// O link aberto pelo convidado: liga o chat dele (um link vale para um Telegram só). Devolve o convidado ou null.
export function usarLink(codigo, chat) {
  const d = ler();
  const c = ativos(d.convidados).find((x) => x.codigo === codigo);
  if (!c || (c.chat && c.chat !== String(chat))) return null;
  c.chat = String(chat);
  gravar(d);
  return c;
}

export function encerrar(id) {
  const d = ler();
  const c = d.convidados.find((x) => x.id === id);
  if (!c) return null;
  d.convidados = d.convidados.filter((x) => x !== c);
  gravar(d);
  publicarJa();
  return c;
}

// Os que venceram agora: saem do cadastro (o bot avisa cada um e quem cadastrou).
export function vencidos(agora = Date.now()) {
  const d = ler();
  const fora = d.convidados.filter((c) => c.ate <= agora);
  if (fora.length) {
    d.convidados = d.convidados.filter((c) => c.ate > agora);
    gravar(d);
  }
  publicarJa();
  return fora;
}
