// Permissões dos aparelhos: quem vê e quem controla o quê. Ficam na casa, em ~/solar/permissoes.json
// (só o administrador grava), e valem em toda tela do Solar. Quem barra é o programa (main), não a
// tela: os comandos saem pelo acesso da casa e o Solar recusa o que o morador não pode.
//
// Níveis: "oculto" (não vê), "ver" (vê o estado, não comanda) e "controlar".
// Regras por chave: o aparelho (light.sala), o cômodo (area:banheiro), o tipo (tipo:luzes) ou a casa
// toda (*). A regra mais específica vale (aparelho, cômodo, tipo, casa); na mesma especificidade, a do
// morador vence a dos conjuntos, e entre conjuntos vale o nível mais alto.
import { ler, escrever } from './executor.mjs';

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
// O padrão de cada perfil (o administrador muda na tela Perfis). Morador sem regras próprias segue o
// do perfil dele; o administrador sempre controla tudo.
const PERFIS_INICIAIS = {
  morador: { conjuntos: ['casa-toda'], regras: {} },
  crianca: { conjuntos: ['so-ver'], regras: {} },
  visita: { conjuntos: ['visita'], regras: {} },
};
export const PERFIS_COM_PADRAO = Object.keys(PERFIS_INICIAIS);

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
    perfis: Object.fromEntries(PERFIS_COM_PADRAO.map((id) => [id, p?.perfis?.[id] || structuredClone(PERFIS_INICIAIS[id])])),
  };
}

// Só o administrador chama (o main confere). Limpa o que vier da tela antes de gravar.
export async function salvarPermissoes(destino, p) {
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
  const perfis = Object.fromEntries(PERFIS_COM_PADRAO.map((id) => [id, limparEntrada(p.perfis?.[id] || PERFIS_INICIAIS[id])]));
  const limpo = { conjuntos, moradores, perfis };
  await escrever(destino, ARQUIVO, JSON.stringify(limpo, null, 2) + '\n', { privado: true });
  return limpo;
}

// As regras de um morador: as próprias dele ou, sem nada salvo, o padrão do perfil.
export function regrasDe(p, morador) {
  return p.moradores[morador.id] || p.perfis?.[morador.perfil] || { conjuntos: [], regras: {} };
}

const maior = (niveis) => niveis.reduce((a, b) => (NIVEIS.indexOf(b) > NIVEIS.indexOf(a) ? b : a), 'oculto');

// Nível de um morador num aparelho. item: { id, comodo, dominio }.
export function nivel(p, morador, item) {
  if (!morador) return 'oculto';
  if (morador.perfil === 'admin') return 'controlar';
  const { conjuntos, regras } = regrasDe(p, morador);
  const dominio = item.dominio || String(item.id).split('.')[0];
  const chaves = [item.id, item.comodo ? `area:${item.comodo}` : null, `tipo:${tipoDe(dominio)}`, '*'].filter(Boolean);
  for (const k of chaves) {
    if (regras[k]) return regras[k];
    const dosConjuntos = conjuntos.map((id) => p.conjuntos.find((c) => c.id === id)?.regras?.[k]).filter(Boolean);
    if (dosConjuntos.length) return maior(dosConjuntos);
  }
  return 'oculto';
}
