// Os avisos e as perguntas da casa nos celulares. A central manda (script.solar_avisar e solar_perguntar, em
// pacote/homeassistant/solar/casa.yaml) os eventos solar_aviso e solar_pergunta, e o Solar mostra a quem é: o celular
// de cada morador vê os dele; o painel da casa (o celular na parede, sem morador) vê os de quem está em casa, e fala.
// A pergunta fecha em todos os lugares com a primeira resposta (solar_resposta, que a assistente conta depois de
// decidir quem respondeu primeiro, inclusive pelo Telegram) ou quando a central desiste de esperar (solar_pergunta_fim).
// Sem nada de disco: o que está aberto vive aqui, e some com o tempo de cada um.
import { grupoDoPerfil } from './moradores.mjs';

// Para quem vai: "admins", "todos", o id ou a Pessoa de um morador, o grupo de um perfil, sozinho, numa lista ou num
// texto com vírgulas (como a central manda um campo de texto). O mesmo que a assistente entende (casa.mjs).
export function destinatarios(para, lista) {
  const saida = new Map();
  const partes = [].concat(para ?? 'admins').flatMap((x) => String(x).replace(/[[\]'"]/g, '').split(',')).map((x) => x.trim()).filter(Boolean);
  for (const x of partes.length ? partes : ['admins']) {
    const achados =
      x === 'todos' || x === 'group.solar_todos' ? lista
      : x === 'admins' ? lista.filter((m) => m.perfil === 'admin')
      : x.startsWith('group.') ? lista.filter((m) => m.perfil && `group.${grupoDoPerfil(m.perfil)}` === x)
      : lista.filter((m) => m.id === x || (m.pessoa && (m.pessoa === x || `person.${m.pessoa}` === x)));
    for (const m of achados) saida.set(m.id, m);
  }
  return [...saida.values()];
}

// O morador está em casa? true, false ou null (sem saber: a Pessoa dele não está na central).
export function emCasaDe(m, pessoas) {
  const p = pessoas.find((x) => (m.pessoa && (x.id === m.pessoa || x.entidade === `person.${m.pessoa}`)));
  return !p || !['home', 'not_home'].includes(p.estado) ? null : p.estado === 'home';
}

// Quem vê um aviso: o morador a quem ele é; o painel da casa, se alguém a quem ele é está em casa (ou sem saber).
export function quemVe(item, sessao, moradores, pessoas) {
  if (!sessao) return false;
  const dest = destinatarios(item.para, moradores);
  if (sessao.painelId) return !item.privado && dest.some((m) => emCasaDe(m, pessoas) !== false); // o privado (o resumo do dia) é só do celular dele
  return dest.some((m) => m.id === sessao.moradorId);
}

const limpo = (item, n) => String(item ?? '').replace(/\s+$/g, '').slice(0, n);
const minutosDe = (v, padrao, max) => Math.min(max, Math.max(1, Number(v) || padrao));

// O quadro do que está aberto. Cada item: { chave, id, tipo ('aviso' ou 'pergunta'), titulo, texto, opcoes, para, em, ate }.
// privado: só o celular do morador vê, e não o painel da casa (o Solar põe no resumo do dia; a central não manda).
export function criarQuadro({ agora = () => Date.now() } = {}) {
  const itens = new Map();
  let seq = 0;
  const vencer = () => {
    for (const [k, i] of itens) if (i.ate <= agora()) itens.delete(k);
  };
  return {
    // Um aviso novo (o mesmo id troca o anterior). Devolve o item.
    aviso(d = {}) {
      const id = limpo(d.id, 40).replace(/[^a-z0-9_-]/gi, '') || `a${++seq}`;
      // modelo e valores: o mesmo texto para cada tela traduzir (as rotinas da casa).
      const modelo = limpo(d.modelo, 1000);
      const valores = modelo && d.valores && typeof d.valores === 'object' && !Array.isArray(d.valores) ? Object.fromEntries(Object.entries(d.valores).slice(0, 10).map(([k, v]) => [limpo(k, 20), limpo(v, 200)])) : undefined;
      const i = { chave: `aviso:${id}`, id, tipo: 'aviso', titulo: limpo(d.titulo, 120), texto: limpo(d.texto, 1000), ...(modelo && { modelo, valores }), opcoes: [], para: d.para ?? 'admins', ...(d.privado === true && { privado: true }), em: agora(), ate: agora() + minutosDe(d.minutos, 30, 720) * 60e3 };
      if (!i.texto) return null;
      itens.set(i.chave, i);
      return i;
    },
    pergunta(d = {}) {
      const id = limpo(d.id, 40).replace(/[^a-z0-9_]/gi, '');
      const opcoes = (Array.isArray(d.opcoes) ? d.opcoes : []).filter((o) => o && o.rotulo != null && o.valor != null).slice(0, 9).map((o) => ({ rotulo: limpo(o.rotulo, 40), valor: limpo(o.valor, 20) }));
      if (!id || !opcoes.length || !limpo(d.texto, 1)) return null;
      const i = { chave: `pergunta:${id}`, id, tipo: 'pergunta', titulo: limpo(d.titulo, 120), texto: limpo(d.texto, 1000), opcoes, para: d.para ?? 'admins', em: agora(), ate: agora() + minutosDe(d.minutos, 60, 900) * 60e3 };
      itens.set(i.chave, i);
      return i;
    },
    // A pergunta fechou (respondida ou sem resposta): devolve o item, se estava aberta.
    fechar(id) {
      const k = `pergunta:${id}`;
      const i = itens.get(k);
      itens.delete(k);
      return i || null;
    },
    tirar(chave) {
      itens.delete(chave);
    },
    pegar(chave) {
      vencer();
      return itens.get(chave) || null;
    },
    abertos() {
      vencer();
      return [...itens.values()].sort((a, b) => a.em - b.em);
    },
  };
}

// O que vai ao celular (sem o "para", que diz quem mais recebe).
export const paraTela = (i) => ({ chave: i.chave, id: i.id, tipo: i.tipo, titulo: i.titulo, texto: i.texto, opcoes: i.opcoes, em: i.em, ate: i.ate });
