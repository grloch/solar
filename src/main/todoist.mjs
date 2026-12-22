import { t } from './traduzir.mjs';
// Tarefas do Todoist de cada morador (o token fica em Meu perfil), para a página Hoje: as abertas, criar e concluir
// (com desfazer). No mordomo vinham pela integração da central; aqui o Solar fala direto com o Todoist, com o
// token de quem está usando. O token nunca sai daqui (nem no erro).
const API = 'https://api.todoist.com/api/v1';
const ANTIGA = 'https://api.todoist.com/rest/v2'; // a API anterior, se a nova não responder

async function pedir(token, caminho, { metodo = 'GET', corpo } = {}) {
  const headers = { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) };
  const tentar = (base) => fetch(base + caminho, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(20000) });
  let r = await tentar(API);
  if (r.status === 404 || r.status === 410) r = await tentar(ANTIGA);
  if (r.status === 401 || r.status === 403) throw new Error(t('o Todoist recusou o token (confira em Meu perfil)'));
  if (!r.ok) throw new Error(t('o Todoist respondeu {status}', { status: r.status }));
  return r.status === 204 ? null : r.json().catch(() => null);
}

// A data de vencimento: "2026-12-21" (dia) ou "2026-12-21T10:00:00" (com hora, na hora daqui).
const venceDe = (due) => due?.datetime || due?.date || null;
const dois = (n) => String(n).padStart(2, '0');
const diaDe = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
// O dia e a hora daqui (para editar): a hora só quando o vencimento tem hora.
function diaEHora(due) {
  if (due?.datetime) {
    const d = new Date(due.datetime);
    if (!Number.isNaN(d.getTime())) return { data: diaDe(d), hora: `${dois(d.getHours())}:${dois(d.getMinutes())}` };
  }
  return { data: /^\d{4}-\d{2}-\d{2}$/.test(due?.date || '') ? due.date : (due?.date || '').slice(0, 10) || null, hora: null };
}

export function arrumar(lista) {
  return lista
    .filter((item) => !item.is_completed && !item.checked && !item.completed_at && !item.is_deleted)
    .map((item2) => ({
      id: String(item2.id),
      texto: String(item2.content || ''),
      descricao: String(item2.description || ''),
      vence: venceDe(item2.due),
      ...diaEHora(item2.due),
      prazo: item2.deadline?.date || null, // o "Prazo" (Deadline) do Todoist
      prioridade: [1, 2, 3, 4].includes(item2.priority) ? item2.priority : 1,
      urgente: item2.priority === 4,
    }))
    .sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999') || Number(b.urgente) - Number(a.urgente));
}

// As abertas (todas as páginas da API nova; a antiga devolve tudo de uma vez).
export async function tarefas(token) {
  const todas = [];
  let cursor = '';
  for (let i = 0; i < 20; i++) {
    const r = await pedir(token, `/tasks?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    if (Array.isArray(r)) return arrumar(r);
    todas.push(...(r?.results || []));
    cursor = r?.next_cursor || '';
    if (!cursor) break;
  }
  return arrumar(todas);
}

const idLimpo = (id) => {
  const s = String(id || '');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(s)) throw new Error(t('Tarefa desconhecida.'));
  return s;
};
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;
const diaValido = (d, nome) => {
  if (!d) return null;
  if (!DIA.test(d) || Number.isNaN(new Date(`${d}T12:00:00`).getTime())) throw new Error(t('{nome} inválido.', { nome }));
  return d;
};

// O que vai ao Todoist ao criar (nova) ou editar uma tarefa: texto, descrição, o dia (com hora ou não), o prazo
// (Deadline, a data-limite) e a prioridade (4 é a urgente). Ao editar, dia e prazo vazios tiram o que havia.
// quando: 'hoje' ou 'amanha' (atalhos da tela); data: o dia escolhido; urgente: atalho para a prioridade 4.
export function camposDaTarefa({ texto, descricao, quando, data, hora, prazo, prioridade, urgente } = {}, { nova = false, agora = new Date() } = {}) {
  const content = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!content) throw new Error(t('Escreva a tarefa.'));
  if (content.length > 500) throw new Error(t('A tarefa ficou longa demais.'));
  const item = { content };
  if (descricao !== undefined) item.description = String(descricao || '').slice(0, 4000);
  const p = urgente ? 4 : Number(prioridade) || 1;
  item.priority = [1, 2, 3, 4].includes(p) ? p : 1;
  if (quando === 'hoje' || quando === 'amanha') data = diaDe(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + (quando === 'amanha' ? 1 : 0)));
  data = diaValido(data, 'Dia');
  if (hora && !HORA.test(hora)) throw new Error(t('Hora inválida.'));
  if (data && hora) item.due_datetime = new Date(`${data}T${hora}:00`).toISOString(); // a hora daqui, em UTC
  else if (data) item.due_date = data;
  else if (!nova) item.due_string = 'no date';
  const limite = diaValido(prazo, 'Prazo');
  if (limite) item.deadline_date = limite;
  else if (!nova) item.deadline_date = null;
  return item;
}
export const novaTarefa = (pedido, agora = new Date()) => camposDaTarefa(pedido, { nova: true, agora });
export async function criar(token, pedido) {
  const r = await pedir(token, '/tasks', { metodo: 'POST', corpo: novaTarefa(pedido) });
  return r?.id ? arrumar([r])[0] || null : null;
}
// Editar tudo numa tarefa (a tela manda todos os campos).
export async function editar(token, id, pedido) {
  const r = await pedir(token, `/tasks/${idLimpo(id)}`, { metodo: 'POST', corpo: camposDaTarefa(pedido) });
  return r?.id ? arrumar([r])[0] || null : null;
}

export const concluir = (token, id) => pedir(token, `/tasks/${idLimpo(id)}/close`, { metodo: 'POST' });
export const reabrir = (token, id) => pedir(token, `/tasks/${idLimpo(id)}/reopen`, { metodo: 'POST' });
