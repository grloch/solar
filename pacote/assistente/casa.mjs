// O que a assistente sabe da casa: o .env (pelo compose), os moradores (relidos a cada volta, porque o
// Solar muda o cadastro com a casa ligada) e o acesso à central (HA), pela API REST.
import fs from 'node:fs';
import path from 'node:path';

export const PASTA = process.env.SOLAR_PASTA || '/casa';
export const HA_URL = process.env.HA_URL || `http://127.0.0.1:${process.env.SOLAR_PORTA_HA || 8123}`;
export const ASSISTENTE = process.env.ASSISTENTE_NOME || 'Assistente';
export const CASA = process.env.SOLAR_CASA || 'Casa';

export const registrar = (...a) => console.log(new Date().toLocaleString('pt-BR'), ...a);

export function lerJson(rel, padrao) {
  try {
    return JSON.parse(fs.readFileSync(path.join(PASTA, rel), 'utf8'));
  } catch {
    return padrao;
  }
}

// Moradores sem os segredos (cada um tem o seu arquivo em segredos/, lido só quando precisa).
export function moradores() {
  const d = lerJson('moradores.json', []);
  return Array.isArray(d) ? d : d.moradores || [];
}
export const segredosDe = (m) => lerJson(`segredos/${m.id}.json`, {});
export const admins = () => moradores().filter((m) => m.perfil === 'admin');

// Grupo do perfil na central (o mesmo de src/main/moradores.mjs).
export const grupoDoPerfil = (id) => (id === 'visita' ? 'solar_visitas' : `solar_perfil_${String(id).toLowerCase().replace(/[^a-z0-9]/g, '_')}`);
// Para quem vai um aviso: "admins", "todos", o id ou a Pessoa de um morador, o grupo de um perfil ou o de todos
// (group.solar_todos), sozinho ou numa lista. Cada morador recebe uma vez só.
export function destinatarios(para, lista = moradores()) {
  const saida = new Map();
  for (const x of [].concat(para ?? 'admins').map(String)) {
    const achados =
      x === 'todos' || x === 'group.solar_todos' ? lista
      : x === 'admins' ? lista.filter((m) => m.perfil === 'admin')
      : x.startsWith('group.') ? lista.filter((m) => m.perfil && `group.${grupoDoPerfil(m.perfil)}` === x)
      : lista.filter((m) => m.id === x || (m.pessoa && (m.pessoa === x || `person.${m.pessoa}` === x)));
    for (const m of achados) saida.set(m.id, m);
  }
  return [...saida.values()];
}

// Perfis que avisam os administradores quando o morador chega ou sai (como em src/main/moradores.mjs).
export const AVISAR_ADMINS = { crianca: ['chegou', 'saiu'] };

export async function ha(caminho, { metodo = 'GET', corpo } = {}) {
  const r = await fetch(`${HA_URL}/api/${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${process.env.HA_TOKEN}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`central respondeu ${r.status} em ${caminho}`);
  return r.json();
}

// Quem está em casa: a Pessoa de cada morador (person.*), achada pelo id guardado no cadastro.
export async function quemEstaEmCasa() {
  const estados = await ha('states');
  const pessoas = estados.filter((e) => e.entity_id.startsWith('person.'));
  return moradores().map((m) => {
    const p = pessoas.find((e) => e.attributes.id === m.pessoa || e.entity_id === `person.${m.pessoa}`);
    return { morador: m, estado: p?.state || 'unknown' };
  });
}
