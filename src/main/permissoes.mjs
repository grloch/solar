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
import { DE_FABRICA, NIVEIS, PERFIS_INICIAIS, decidir, ehCriado, nivel, permissoesDe, regrasDe, TIPOS } from './regras.mjs';
import { t } from './traduzir.mjs';

export { NIVEIS, TIPOS, tipoDe, nivel, regrasDe, permissoesDe } from './regras.mjs';

const ARQUIVO = 'permissoes.json';
// Perfis que o administrador criou: além dos conjuntos e das regras, guardam o nome, a descrição e se o
// login só entra pela rede de casa.
const limparTexto = (item, max) => String(item || '').trim().slice(0, max);
const limparId = (id) => String(id).replace(/[^a-z0-9-]/gi, '').slice(0, 40);

// Todos os perfis da casa (os de fábrica e os criados), no formato do PERFIS de moradores.mjs.
export function perfisDaCasa(p) {
  const criados = Object.entries(p.perfis).filter(([id]) => ehCriado(id));
  return {
    // Os de fábrica no idioma de quem pediu; os criados, como o administrador escreveu.
    ...Object.fromEntries(Object.entries(PERFIS).map(([id, x]) => [id, { ...x, rotulo: t(x.rotulo), descricao: t(x.descricao) }])),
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
  return permissoesDe(p);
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
    if (!nome) throw new Error(t('Todo perfil precisa de um nome.'));
    if (nomes.has(nome.toLowerCase())) throw new Error(t('Já existe um perfil com o nome {nome}.', { nome }));
    nomes.add(nome.toLowerCase());
    perfis[id] = { nome, descricao: limparTexto(c.descricao, 200), soRedeDeCasa: c.soRedeDeCasa !== false, ...limparEntrada(c) };
  }
  const orfaos = moradoresDaCasa.filter((m) => m.perfil && m.perfil !== 'admin' && !perfis[m.perfil]);
  if (orfaos.length) throw new Error(t('Este perfil ainda está em uso por {nomes}. Troque o perfil em Moradores antes de apagar.', { nomes: orfaos.map((m) => m.nome).join(', ') }));
  return { conjuntos, moradores, perfis };
}

// Só o administrador chama (o main confere).
export async function salvarPermissoes(destino, p, moradoresDaCasa) {
  const limpo = limparPermissoes(p, moradoresDaCasa);
  await escrever(destino, ARQUIVO, JSON.stringify(limpo, null, 2) + '\n', { privado: true });
  return limpo;
}

// Muda o acesso de um perfil, ou de um morador com regras próprias, a um aparelho só. nivel vazio: tira a regra
// e volta a valer o que vem dos conjuntos. Quem segue o perfil muda pelo perfil.
export function mudarAcesso(p, { de, id }, aparelho, nivel) {
  const donos = de === 'perfil' ? p.perfis : de === 'morador' ? p.moradores : {};
  if (id === 'admin' || !Object.hasOwn(donos, id)) throw new Error(t('Este acesso se muda em Perfis.'));
  if (nivel && !NIVEIS.includes(nivel)) throw new Error(t('Nível de acesso desconhecido.'));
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
    : chave.startsWith('tipo:') ? `tipo ${TIPOS.find((item) => `tipo:${item.id}` === chave)?.nome || 'Outros'}`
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
  const perfis = Object.entries(rotulos).map(([id, x]) => (id === 'admin' ? { id, nome: x.rotulo, nivel: 'controlar', de: t('Acesso total, sempre') } : mudavel(linha(id, x.rotulo, p.perfis[id], t('Exceção do perfil')), p.perfis[id])));
  const conjuntos = p.conjuntos.map((c) => ({
    ...linha(c.id, c.nome, { regras: c.regras }, t('Regra do conjunto')),
    usam: [
      ...Object.entries(p.perfis).filter(([, x]) => x.conjuntos.includes(c.id)).map(([id]) => `perfil ${rotulos[id]?.rotulo || id}`),
      ...moradores.filter((m) => m.perfil !== 'admin' && p.moradores[m.id]?.conjuntos.includes(c.id)).map((m) => m.nome),
    ],
  }));
  const pessoas = moradores.map((m) => {
    if (m.perfil === 'admin') return { id: m.id, nome: m.nome, nivel: 'controlar', de: `Perfil ${rotulos.admin.rotulo}` };
    if (p.moradores[m.id]) return mudavel(linha(m.id, m.nome, p.moradores[m.id], t('Regra só deste morador')), p.moradores[m.id]);
    return { id: m.id, nome: m.nome, nivel: nivel(p, m, item), de: `Perfil ${rotulos[m.perfil]?.rotulo || 'desconhecido'}` };
  });
  return { perfis, conjuntos, moradores: pessoas };
}
