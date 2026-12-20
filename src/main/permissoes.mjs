// Permissões dos aparelhos: quem vê e quem controla o quê. Ficam na casa, em ~/solar/permissoes.json
// (só o administrador grava), e valem em toda tela do Solar. Quem barra é o programa (main), não a
// tela: os comandos saem pelo acesso da casa e o Solar recusa o que o morador não pode.
//
// Níveis: "oculto" (não vê), "ver" (vê o estado, não comanda) e "controlar".
// Regras por chave: o aparelho (light.sala), o cômodo (area:banheiro), o tipo (tipo:luzes) ou a casa
// toda (*). A regra mais específica vale (aparelho, cômodo, tipo, casa); na mesma especificidade, a do
// morador vence a dos conjuntos, e entre conjuntos vale o nível mais alto.
import { ler, escrever } from './executor.mjs';
import { PERFIS } from './moradores.mjs';

export const NIVEIS = ['oculto', 'ver', 'controlar'];

// Tipos de aparelho, na ordem da tela (luzes por último). Uma regra "tipo:<id>" vale para todos do tipo.
export const TIPOS = [
  { id: 'fechaduras', nome: 'Fechaduras', dominios: ['lock'] },
  { id: 'portas', nome: 'Portas e persianas', dominios: ['cover'] },
  { id: 'clima', nome: 'Climatização', dominios: ['climate'] },
  { id: 'ventiladores', nome: 'Ventiladores', dominios: ['fan'] },
  { id: 'tomadas', nome: 'Tomadas e interruptores', dominios: ['switch', 'input_boolean'] },
  { id: 'midia', nome: 'Som e TV', dominios: ['media_player'] },
  { id: 'aspiradores', nome: 'Aspiradores', dominios: ['vacuum'] },
  { id: 'pets', nome: 'Pets (pote de ração e caixa de areia)', dominios: ['pote', 'caixa'] },
  { id: 'sensores', nome: 'Sensores', dominios: ['sensor', 'binary_sensor'] },
  { id: 'cenas', nome: 'Cenas e rotinas', dominios: ['scene', 'script'] },
  { id: 'luzes', nome: 'Luzes', dominios: ['light'] },
];
export const tipoDe = (dominio) => TIPOS.find((t) => t.dominios.includes(dominio))?.id || 'outros';
const ARQUIVO = 'permissoes.json';

// Conjuntos que toda casa já tem, e o que cada perfil recebe enquanto o administrador não mexer.
const CONJUNTOS_INICIAIS = [
  { id: 'casa-toda', nome: 'Casa toda', regras: { '*': 'controlar' } },
  { id: 'so-ver', nome: 'Só ver a casa', regras: { '*': 'ver' } },
  { id: 'visita', nome: 'Visita: luzes e cenas', regras: { 'tipo:luzes': 'controlar', 'tipo:cenas': 'controlar' } },
];
// O que cada perfil de fábrica recebe (o administrador muda na tela Perfis). Morador sem regras próprias
// segue o perfil dele. O Administrador não entra aqui: tem sempre acesso total, e nada gravado muda isso.
const PERFIS_INICIAIS = {
  morador: { conjuntos: ['casa-toda'], regras: {} },
  crianca: { conjuntos: ['so-ver'], regras: {} },
  visita: { conjuntos: ['visita'], regras: {} },
};
const DE_FABRICA = Object.keys(PERFIS_INICIAIS);

// Perfis que o administrador criou: além dos conjuntos e das regras, guardam o nome, a descrição e se o
// login só entra pela rede de casa.
const ehCriado = (id) => id !== 'admin' && !DE_FABRICA.includes(id);
const limparTexto = (t, max) => String(t || '').trim().slice(0, max);
const limparId = (id) => String(id).replace(/[^a-z0-9-]/gi, '').slice(0, 40);

// Todos os perfis da casa (os de fábrica e os criados), no formato do PERFIS de moradores.mjs.
export function perfisDaCasa(p) {
  const criados = Object.entries(p.perfis).filter(([id]) => ehCriado(id));
  return {
    ...PERFIS,
    ...Object.fromEntries(criados.map(([id, c]) => [id, { rotulo: c.nome, descricao: c.descricao, grupoHa: 'system-users', soRedeDeCasa: c.soRedeDeCasa, criado: true }])),
  };
}

const limparRegras = (r) =>
  Object.fromEntries(Object.entries(r || {}).filter(([k, v]) => typeof k === 'string' && k && NIVEIS.includes(v)));

export async function lerPermissoes(destino) {
  let p = null;
  try {
    p = JSON.parse((await ler(destino, ARQUIVO)) || 'null');
  } catch {}
  return {
    conjuntos: Array.isArray(p?.conjuntos) ? p.conjuntos : CONJUNTOS_INICIAIS,
    moradores: p?.moradores && typeof p.moradores === 'object' ? p.moradores : {},
    perfis: {
      ...Object.fromEntries(DE_FABRICA.map((id) => [id, p?.perfis?.[id] || structuredClone(PERFIS_INICIAIS[id])])),
      ...Object.fromEntries(Object.entries(p?.perfis || {}).filter(([id, c]) => ehCriado(id) && c?.nome)),
    },
  };
}

// Limpa o que vier da tela. Confere os nomes dos perfis e não deixa sumir um perfil em uso.
export function limparPermissoes(p, moradoresDaCasa = []) {
  const conjuntos = (p.conjuntos || [])
    .filter((c) => c && String(c.nome || '').trim())
    .map((c) => ({ id: String(c.id).replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'conjunto', nome: String(c.nome).trim().slice(0, 60), regras: limparRegras(c.regras) }));
  const ids = new Set(conjuntos.map((c) => c.id));
  const limparEntrada = (m) => ({ conjuntos: (m.conjuntos || []).filter((c) => ids.has(c)), regras: limparRegras(m.regras) });
  // Morador sem entrada (null) segue o padrão do perfil.
  const moradores = Object.fromEntries(
    Object.entries(p.moradores || {})
      .filter(([, m]) => m && typeof m === 'object')
      .map(([id, m]) => [id, limparEntrada(m)]),
  );
  const perfis = Object.fromEntries(DE_FABRICA.map((id) => [id, limparEntrada(p.perfis?.[id] || PERFIS_INICIAIS[id])]));
  const nomes = new Set(Object.values(PERFIS).map((x) => x.rotulo.toLowerCase()));
  for (const [bruto, c] of Object.entries(p.perfis || {})) {
    const id = limparId(bruto);
    if (!id || !ehCriado(id) || !c || typeof c !== 'object') continue;
    const nome = limparTexto(c.nome, 60);
    if (!nome) throw new Error('Todo perfil precisa de um nome.');
    if (nomes.has(nome.toLowerCase())) throw new Error(`Já existe um perfil com o nome ${nome}.`);
    nomes.add(nome.toLowerCase());
    perfis[id] = { nome, descricao: limparTexto(c.descricao, 200), soRedeDeCasa: c.soRedeDeCasa !== false, ...limparEntrada(c) };
  }
  const orfaos = moradoresDaCasa.filter((m) => m.perfil && m.perfil !== 'admin' && !perfis[m.perfil]);
  if (orfaos.length) throw new Error(`Este perfil ainda está em uso por ${orfaos.map((m) => m.nome).join(', ')}. Troque o perfil em Moradores antes de apagar.`);
  return { conjuntos, moradores, perfis };
}

// Só o administrador chama (o main confere).
export async function salvarPermissoes(destino, p, moradoresDaCasa) {
  const limpo = limparPermissoes(p, moradoresDaCasa);
  await escrever(destino, ARQUIVO, JSON.stringify(limpo, null, 2) + '\n', { privado: true });
  return limpo;
}

// As regras de um morador: as próprias dele ou, sem nada salvo, o padrão do perfil.
export function regrasDe(p, morador) {
  return p.moradores[morador.id] || p.perfis?.[morador.perfil] || { conjuntos: [], regras: {} };
}

const maior = (niveis) => niveis.reduce((a, b) => (NIVEIS.indexOf(b) > NIVEIS.indexOf(a) ? b : a), 'oculto');

// Nível que um dono de regras (perfil, morador ou conjunto) dá num aparelho, com a regra que decidiu e os
// conjuntos de onde ela veio (nenhum: é uma regra do próprio dono).
function decidir(p, { conjuntos = [], regras }, item) {
  const dominio = item.dominio || String(item.id).split('.')[0];
  const chaves = [item.id, item.comodo ? `area:${item.comodo}` : null, `tipo:${tipoDe(dominio)}`, '*'].filter(Boolean);
  for (const k of chaves) {
    if (regras[k]) return { nivel: regras[k], chave: k, conjuntos: [] };
    const achados = conjuntos.map((id) => p.conjuntos.find((c) => c.id === id)).filter((c) => c?.regras?.[k]);
    if (!achados.length) continue;
    const n = maior(achados.map((c) => c.regras[k]));
    return { nivel: n, chave: k, conjuntos: achados.filter((c) => c.regras[k] === n).map((c) => c.nome) };
  }
  return { nivel: 'oculto', chave: '', conjuntos: [] };
}

// Nível de um morador num aparelho. item: { id, comodo, dominio }.
export function nivel(p, morador, item) {
  if (!morador) return 'oculto';
  if (morador.perfil === 'admin') return 'controlar'; // sempre, antes de olhar qualquer regra
  return decidir(p, regrasDe(p, morador), item).nivel;
}

// Muda o acesso de um perfil, ou de um morador com regras próprias, a um aparelho só. nivel vazio: tira a regra
// e volta a valer o que vem dos conjuntos. Quem segue o perfil muda pelo perfil.
export function mudarAcesso(p, { de, id }, aparelho, nivel) {
  const donos = de === 'perfil' ? p.perfis : de === 'morador' ? p.moradores : {};
  if (id === 'admin' || !Object.hasOwn(donos, id)) throw new Error('Este acesso se muda em Perfis.');
  if (nivel && !NIVEIS.includes(nivel)) throw new Error('Nível de acesso desconhecido.');
  const novo = structuredClone(p);
  const { regras } = novo[de === 'perfil' ? 'perfis' : 'moradores'][id];
  if (nivel) regras[aparelho] = nivel;
  else delete regras[aparelho];
  return novo;
}

// Quem tem acesso a um aparelho, e por quê: os perfis, os conjuntos e os moradores. nomeComodo: o do aparelho.
export function acessoDoAparelho(p, moradores, item, nomeComodo = '') {
  const regra = (chave) =>
    chave === item.id ? 'este aparelho'
    : chave.startsWith('area:') ? `cômodo ${nomeComodo}`
    : chave.startsWith('tipo:') ? `tipo ${TIPOS.find((t) => `tipo:${t.id}` === chave)?.nome || 'Outros'}`
    : 'casa toda';
  const linha = (id, nome, dono, proprias) => {
    const r = decidir(p, dono, item);
    const de = !r.chave ? '' : r.conjuntos.length ? `${r.conjuntos.length > 1 ? 'Conjuntos' : 'Conjunto'} ${r.conjuntos.join(', ')} (${regra(r.chave)})` : `${proprias} (${regra(r.chave)})`;
    return { id, nome, nivel: r.nivel, de };
  };
  // Dono que pode ganhar ou perder a regra deste aparelho aqui mesmo: a que ele tem e o que valeria sem ela.
  const mudavel = (x, dono) => {
    const { [item.id]: propria = '', ...resto } = dono.regras;
    return { ...x, propria, semRegra: decidir(p, { ...dono, regras: resto }, item).nivel };
  };
  const rotulos = perfisDaCasa(p);
  const perfis = Object.entries(rotulos).map(([id, x]) => (id === 'admin' ? { id, nome: x.rotulo, nivel: 'controlar', de: 'Acesso total, sempre' } : mudavel(linha(id, x.rotulo, p.perfis[id], 'Exceção do perfil'), p.perfis[id])));
  const conjuntos = p.conjuntos.map((c) => ({
    ...linha(c.id, c.nome, { regras: c.regras }, 'Regra do conjunto'),
    usam: [
      ...Object.entries(p.perfis).filter(([, x]) => x.conjuntos.includes(c.id)).map(([id]) => `perfil ${rotulos[id]?.rotulo || id}`),
      ...moradores.filter((m) => m.perfil !== 'admin' && p.moradores[m.id]?.conjuntos.includes(c.id)).map((m) => m.nome),
    ],
  }));
  const pessoas = moradores.map((m) => {
    if (m.perfil === 'admin') return { id: m.id, nome: m.nome, nivel: 'controlar', de: `Perfil ${rotulos.admin.rotulo}` };
    if (p.moradores[m.id]) return mudavel(linha(m.id, m.nome, p.moradores[m.id], 'Regra só deste morador'), p.moradores[m.id]);
    return { id: m.id, nome: m.nome, nivel: nivel(p, m, item), de: `Perfil ${rotulos[m.perfil]?.rotulo || 'desconhecido'}` };
  });
  return { perfis, conjuntos, moradores: pessoas };
}
