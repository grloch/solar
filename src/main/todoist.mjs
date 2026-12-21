// Tarefas do Todoist de cada morador (o token fica em Meu perfil), para a página Hoje: as abertas e concluir
// (com desfazer). No mordomo vinham pela integração da central; aqui o Solar fala direto com o Todoist, com o
// token de quem está usando. O token nunca sai daqui (nem no erro).
const API = 'https://api.todoist.com/api/v1';
const ANTIGA = 'https://api.todoist.com/rest/v2'; // a API anterior, se a nova não responder

async function pedir(token, caminho, { metodo = 'GET' } = {}) {
  const tentar = (base) => fetch(base + caminho, { method: metodo, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
  let r = await tentar(API);
  if (r.status === 404 || r.status === 410) r = await tentar(ANTIGA);
  if (r.status === 401 || r.status === 403) throw new Error('o Todoist recusou o token (confira em Meu perfil)');
  if (!r.ok) throw new Error(`o Todoist respondeu ${r.status}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

// A data de vencimento: "2026-12-21" (dia) ou "2026-12-21T10:00:00" (com hora, na hora daqui).
const venceDe = (due) => due?.datetime || due?.date || null;

export function arrumar(lista) {
  return lista
    .filter((t) => !t.is_completed && !t.checked && !t.completed_at && !t.is_deleted)
    .map((t) => ({ id: String(t.id), texto: String(t.content || ''), vence: venceDe(t.due), urgente: t.priority === 4 }))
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
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(s)) throw new Error('Tarefa desconhecida.');
  return s;
};
export const concluir = (token, id) => pedir(token, `/tasks/${idLimpo(id)}/close`, { metodo: 'POST' });
export const reabrir = (token, id) => pedir(token, `/tasks/${idLimpo(id)}/reopen`, { metodo: 'POST' });
