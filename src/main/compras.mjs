// Compras: as listas `todo.*` da central (a "Lista de compras" do próprio HA, o Bring ou outra que alguém conectar),
// iguais para todos da casa. Aqui só o que não fala com a central: arrumar os itens e conferir o texto.

// Os itens como a central manda (todo/item/list) viram os abertos e os comprados, na ordem da lista.
export function arrumarItens(itens) {
  const abertos = [];
  const comprados = [];
  for (const i of itens || []) {
    if (!i?.uid) continue;
    const item = { uid: String(i.uid), texto: String(i.summary || '').trim(), descricao: String(i.description || '').trim() };
    if (!item.texto) continue;
    (i.status === 'completed' ? comprados : abertos).push(item);
  }
  return { abertos, comprados };
}

// O texto de um item: sem espaços sobrando, até 200 letras. Vazio não vale.
export function textoDoItem(t) {
  const texto = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!texto) throw new Error('Escreva o que comprar.');
  return texto;
}

// O pedido da tela vira o serviço da central (domínio todo) e os dados dele.
export function servicoDaAcao(acao, dados = {}) {
  switch (acao) {
    case 'adicionar':
      return ['add_item', { item: textoDoItem(dados.texto) }];
    case 'marcar':
      return ['update_item', { item: uidDe(dados), status: dados.feito ? 'completed' : 'needs_action' }];
    case 'renomear':
      return ['update_item', { item: uidDe(dados), rename: textoDoItem(dados.texto) }];
    case 'apagar':
      return ['remove_item', { item: [uidDe(dados)] }];
    case 'limpar':
      return ['remove_completed_items', {}];
    default:
      throw new Error('Pedido desconhecido.');
  }
}
function uidDe(dados) {
  const uid = String(dados?.uid ?? '').trim();
  if (!uid) throw new Error('Item desconhecido.');
  return uid;
}
