// O que a assistente sabe da casa: o .env (pelo compose), os moradores (relidos a cada volta, porque o
// Solar muda o cadastro com a casa ligada) e o acesso à central (HA), pela API REST.
import { abrir } from './chaves.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { t } from './traduzir.mjs';

export const PASTA = process.env.SOLAR_PASTA || '/casa';
export const HA_URL = process.env.HA_URL || `http://127.0.0.1:${process.env.SOLAR_PORTA_HA || 8123}`;
export const ASSISTENTE = process.env.ASSISTENTE_NOME || 'Assistente';
export const CASA = process.env.SOLAR_CASA || 'Casa';

export const registrar = (...a) => console.log(new Date().toLocaleString('pt-BR'), ...a);

// O que a assistente guarda (a pasta assistente-dados da casa). Os arquivos ficam com o dono da casa, para o Solar
// ler e apagar, e só ele lê (600).
export const DADOS = process.env.SOLAR_DADOS || '/dados';
export function lerDados(rel, padrao) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DADOS, rel), 'utf8'));
  } catch {
    return padrao;
  }
}
function doDono(p) {
  try {
    const { uid, gid } = fs.statSync(PASTA);
    fs.chownSync(p, uid, gid);
  } catch {}
}
export function gravarDados(rel, dados) {
  const p = path.join(DADOS, rel);
  for (const d of [DADOS, path.dirname(p)]) {
    fs.mkdirSync(d, { recursive: true });
    doDono(d);
  }
  fs.writeFileSync(p + '.novo', JSON.stringify(dados, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(p + '.novo', p);
  doDono(p);
}
export const apagarDados = (rel) => fs.rmSync(path.join(DADOS, rel), { force: true });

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
// Os segredos de cada morador vão cifrados (chaves.mjs).
export function segredosDe(m) {
  try {
    return JSON.parse(abrir(fs.readFileSync(path.join(PASTA, `segredos/${String(m.id).replace(/[^a-z0-9]/gi, '')}.json`), 'utf8')) || '{}');
  } catch {
    return {};
  }
}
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
  if (!r.ok) throw new Error(t('central respondeu {status} em {caminho}', { status: r.status, caminho }));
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
