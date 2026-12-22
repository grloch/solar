// Permissões, só as regras: quem vê e quem controla cada aparelho (sem ler nem gravar nada). O Solar usa por
// src/main/permissoes.mjs, e a assistente da casa (o bot) tem uma cópia igual em pacote/assistente/regras.mjs
// (o scripts/checar.mjs confere).
import { nt } from './traduzir.mjs';

export const NIVEIS = ['oculto', 'ver', 'controlar'];

// Tipos de aparelho, na ordem da tela (luzes por último). Uma regra "tipo:<id>" vale para todos do tipo.
export const TIPOS = [
  { id: 'fechaduras', nome: nt('Fechaduras'), dominios: ['lock'] },
  { id: 'portas', nome: nt('Portas e persianas'), dominios: ['cover'] },
  { id: 'clima', nome: nt('Climatização'), dominios: ['climate'] },
  { id: 'ventiladores', nome: nt('Ventiladores'), dominios: ['fan'] },
  { id: 'tomadas', nome: nt('Tomadas e interruptores'), dominios: ['switch', 'input_boolean'] },
  { id: 'midia', nome: nt('Som e TV'), dominios: ['media_player'] },
  { id: 'aspiradores', nome: nt('Aspiradores'), dominios: ['vacuum'] },
  { id: 'pets', nome: nt('Pets (pote de ração e caixa de areia)'), dominios: ['pote', 'caixa'] },
  { id: 'impressoras', nome: nt('Impressoras 3D'), dominios: ['impressora'] },
  { id: 'listas', nome: nt('Listas de compras'), dominios: ['todo'] },
  { id: 'sensores', nome: nt('Sensores'), dominios: ['sensor', 'binary_sensor'] },
  { id: 'cenas', nome: nt('Cenas e rotinas'), dominios: ['scene', 'script'] },
  { id: 'luzes', nome: nt('Luzes'), dominios: ['light'] },
];
export const tipoDe = (dominio) => TIPOS.find((t) => t.dominios.includes(dominio))?.id || 'outros';

// Conjuntos que toda casa já tem, e o que cada perfil recebe enquanto o administrador não mexer.
export const CONJUNTOS_INICIAIS = [
  { id: 'casa-toda', nome: nt('Casa toda'), regras: { '*': 'controlar' } },
  { id: 'so-ver', nome: nt('Só ver a casa'), regras: { '*': 'ver' } },
  { id: 'visita', nome: nt('Visita: luzes e cenas'), regras: { 'tipo:luzes': 'controlar', 'tipo:cenas': 'controlar' } },
];
// O que cada perfil de fábrica recebe (o administrador muda na tela Perfis). Morador sem regras próprias
// segue o perfil dele. O Administrador não entra aqui: tem sempre acesso total, e nada gravado muda isso.
export const PERFIS_INICIAIS = {
  morador: { conjuntos: ['casa-toda'], regras: {} },
  crianca: { conjuntos: ['so-ver'], regras: {} },
  visita: { conjuntos: ['visita'], regras: {} },
};
export const DE_FABRICA = Object.keys(PERFIS_INICIAIS);

export const ehCriado = (id) => id !== 'admin' && !DE_FABRICA.includes(id);

// O que está gravado (permissoes.json, ou nada), com o padrão de fábrica no que faltar.
export function permissoesDe(p) {
  return {
    conjuntos: Array.isArray(p?.conjuntos) ? p.conjuntos : CONJUNTOS_INICIAIS,
    moradores: p?.moradores && typeof p.moradores === 'object' ? p.moradores : {},
    perfis: {
      ...Object.fromEntries(DE_FABRICA.map((id) => [id, p?.perfis?.[id] || structuredClone(PERFIS_INICIAIS[id])])),
      ...Object.fromEntries(Object.entries(p?.perfis || {}).filter(([id, c]) => ehCriado(id) && c?.nome)),
    },
  };
}

// As regras de um morador: as próprias dele ou, sem nada salvo, o padrão do perfil.
export function regrasDe(p, morador) {
  return p.moradores[morador.id] || p.perfis?.[morador.perfil] || { conjuntos: [], regras: {} };
}

const maior = (niveis) => niveis.reduce((a, b) => (NIVEIS.indexOf(b) > NIVEIS.indexOf(a) ? b : a), 'oculto');

// Nível que um dono de regras (perfil, morador ou conjunto) dá num aparelho, com a regra que decidiu e os
// conjuntos de onde ela veio (nenhum: é uma regra do próprio dono).
export function decidir(p, { conjuntos = [], regras }, item) {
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
