// Comandos do bot sobre a casa: /status, /luzes, /cenas e /compras. Cada morador só vê e comanda o que as permissões
// dele deixam (regras.mjs, a mesma regra das telas do Solar), e o comando confere de novo na hora de agir.
// As listas viram botões; telegram.mjs só leva o pedido e a resposta.
import { HA_URL, ha, lerJson, quemEstaEmCasa } from './casa.mjs';
import { nivel, permissoesDe } from './regras.mjs';
import { t } from './traduzir.mjs';

const SEM_LEITURA = ['unavailable', 'unknown'];
const ACIONAVEIS = ['light', 'switch', 'fan', 'lock', 'cover', 'climate', 'media_player', 'vacuum', 'input_boolean'];
const ABERTURAS = ['door', 'window', 'opening', 'garage_door'];
const nomeDe = (e) => String(e.attributes?.friendly_name || e.entity_id).trim();
const dominio = (id) => id.split('.')[0];

// "hoje 17:32", "ontem 08:00", "amanhã 09:00" ou "10/12 08:00".
export function quando(ms, agora = Date.now()) {
  const d = new Date(ms);
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(d) - dia(new Date(agora))) / 864e5);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const qual = { 0: 'hoje', [-1]: 'ontem', 1: 'amanhã' }[dias] ?? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return `${qual} ${hora}`;
}
const lista = (nomes, max = 5) => (nomes.length <= max ? nomes.join(', ') : `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}`);

// O que o morador vê da casa: cada aparelho com o nível dele (os ocultos ficam de fora). areas: id -> id do cômodo.
export function daCasa(estados, areas, p, morador) {
  return estados
    .map((e) => {
      const d = dominio(e.entity_id);
      const pet = /^sensor\.(banheiro_.+_estado|pote_.+_refeicao)$/.test(e.entity_id) ? (e.entity_id.startsWith('sensor.pote_') ? 'pote' : 'caixa') : '';
      const item = { id: e.entity_id, dominio: pet || d, comodo: areas.get(e.entity_id) || '' };
      return { ...item, e, nome: nomeDe(e), nivel: nivel(p, morador, item) };
    })
    .filter((x) => x.nivel !== 'oculto' && !Array.isArray(x.e.attributes?.entity_id)); // grupos ficam de fora
}

// ---------- Textos e botões ----------
// Botão: [texto, ação]. A ação volta inteira quando a pessoa toca (telegram.mjs guarda).
const btn = (texto, acao) => ({ texto, acao });

export function status(itens, presenca, agora = Date.now()) {
  const linhas = [`🏠 ${quando(agora, agora).replace('hoje ', 'Agora, ')}`];
  if (presenca.length) {
    const dentro = presenca.filter((x) => x.estado === 'home').map((x) => x.morador.nome);
    const fora = presenca.filter((x) => x.estado !== 'home').map((x) => x.morador.nome);
    linhas.push([dentro.length ? t('Em casa: {nomes}.', { nomes: dentro.join(', ') }) : t('Ninguém em casa.'), fora.length ? t('Fora: {nomes}.', { nomes: fora.join(', ') }) : ''].filter(Boolean).join(' '));
  }
  const luzes = itens.filter((x) => x.dominio === 'light' && !SEM_LEITURA.includes(x.e.state));
  if (luzes.length) {
    const acesas = luzes.filter((x) => x.e.state === 'on').map((x) => x.nome);
    linhas.push(`💡 ${acesas.length ? `Luzes acesas: ${acesas.length} de ${luzes.length} (${lista(acesas)}).` : 'Todas as luzes apagadas.'}`);
  }
  for (const x of itens.filter((i) => i.dominio === 'lock')) {
    const item = { locked: 'trancada', unlocked: 'destrancada', jammed: 'travada', open: 'aberta' }[x.e.state];
    if (item) linhas.push(`${x.e.state === 'locked' ? '🔒' : '🔓'} ${x.nome}: ${item}.`);
  }
  const abertas = itens.filter((x) => x.dominio === 'binary_sensor' && ABERTURAS.includes(x.e.attributes?.device_class) && x.e.state === 'on').map((x) => x.nome);
  if (abertas.length) linhas.push(`🚪 Abertas: ${lista(abertas)}.`);
  for (const x of itens.filter((i) => i.dominio === 'caixa')) {
    const v = Date.parse(x.e.attributes?.ultima_visita);
    linhas.push(`🐈 ${x.nome.replace(/: .*$/, '')}: ${x.e.state === 'offline' ? 'sem conexão' : v ? `última visita ${quando(v, agora)}` : 'nenhuma visita registrada'}.`);
  }
  for (const x of itens.filter((i) => i.dominio === 'pote')) {
    const r = Date.parse(x.e.state);
    const prox = Date.parse(x.e.attributes?.proxima);
    const partes = [r ? t('última refeição {r}', { r: quando(r, agora) }) : t('nenhuma refeição registrada'), prox ? t('próxima {prox}', { prox: quando(prox, agora) }) : ''];
    linhas.push(`🍽️ ${x.nome.replace(/: .*$/, '')}: ${x.e.attributes?.na_rede === false ? 'sem conexão; ' : ''}${partes.filter(Boolean).join(', ')}.`);
  }
  const mudos = itens.filter((x) => ACIONAVEIS.includes(x.dominio) && x.e.state === 'unavailable').map((x) => x.nome);
  if (mudos.length) linhas.push(`⚠️ Sem resposta: ${lista(mudos)}.`);
  return linhas.join('\n');
}

export function luzes(itens) {
  const l = itens.filter((x) => x.dominio === 'light').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!l.length) return { texto: t('Você não tem luzes para ver.') };
  const mandaveis = l.filter((x) => x.nivel === 'controlar' && !SEM_LEITURA.includes(x.e.state));
  const marca = (x) => (x.e.state === 'on' ? '💡' : SEM_LEITURA.includes(x.e.state) ? '⚠️' : '⚫');
  const texto = [t('Luzes (toque para acender ou apagar):'), ...l.filter((x) => !mandaveis.includes(x)).map((x) => `${marca(x)} ${x.nome}${SEM_LEITURA.includes(x.e.state) ? t(' (sem resposta)') : x.nivel === 'ver' ? t(' (só ver)') : ''}`)].join('\n');
  const botoes = mandaveis.map((x) => [btn(`${marca(x)} ${x.nome}`, { tipo: 'alternar', id: x.id, volta: 'luzes' })]);
  if (mandaveis.some((x) => x.e.state === 'on')) botoes.push([btn('Apagar todas', { tipo: 'apagar-luzes', volta: 'luzes' })]);
  return { texto: mandaveis.length ? texto : texto.replace(' (toque para acender ou apagar)', ''), botoes };
}

export function cenas(itens) {
  const l = itens.filter((x) => ['scene', 'script'].includes(x.dominio) && x.nivel === 'controlar' && !x.id.startsWith('script.solar_')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!l.length) return { texto: t('Não há cenas nem rotinas que você possa usar.') };
  return { texto: t('Cenas e rotinas (toque para usar):'), botoes: l.map((x) => [btn(x.nome, { tipo: 'cena', id: x.id })]) };
}

// Compras: as listas todo.* que o morador vê (a Lista de compras do HA primeiro). O estado é quantos itens faltam.
export const listasDe = (itens) =>
  itens
    .filter((x) => x.dominio === 'todo' && x.e.state !== 'unavailable')
    .sort((a, b) => (a.id === 'todo.shopping_list' ? -1 : b.id === 'todo.shopping_list' ? 1 : a.nome.localeCompare(b.nome, 'pt-BR')));
// Os itens que faltam de uma lista viram texto e botões (quem só vê, só lê). Outras listas: um botão para cada.
export function compras(itens, lista, abertos) {
  const listas = listasDe(itens);
  if (!lista) return { texto: t('Você não tem lista de compras para ver.') };
  const pode = lista.nivel === 'controlar';
  const nomes = abertos.map((i) => String(i.summary || '').trim()).filter(Boolean);
  const linhas = [`🛒 ${lista.nome}${nomes.length ? ` (${nomes.length})` : ''}`];
  if (!nomes.length) linhas.push(t('Nada na lista.'));
  else if (!pode) linhas.push(...nomes.map((n) => `• ${n}`));
  else linhas.push(t('Toque no que já comprou.'));
  if (pode) linhas.push(t('Para anotar: /compras leite, pão, café'));
  const botoes = pode ? abertos.filter((i) => String(i.summary || '').trim()).slice(0, 40).map((i) => [btn(`✅ ${String(i.summary).trim()}`, { tipo: 'comprado', lista: lista.id, uid: i.uid, nome: String(i.summary).trim() })]) : [];
  for (const outra of listas.filter((x) => x.id !== lista.id)) botoes.push([btn(`Ver ${outra.nome}`, { tipo: 'ver-lista', lista: outra.id })]);
  return { texto: linhas.join('\n'), botoes };
}
// "leite, pão; café" -> ["leite", "pão", "café"] (vírgula, ponto e vírgula ou linha separa; até 20 itens).
export const itensDoTexto = (item) =>
  String(item || '')
    .split(/[,;\n]+/)
    .map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 20);

// Os comandos que fazem sentido para o morador: sem luz para comandar, nada de /luzes; sem cena, nada de /cenas;
// sem lista à vista, nada de /compras.
export function oQuePode(itens) {
  return {
    luzes: itens.some((x) => x.dominio === 'light' && x.nivel === 'controlar'),
    cenas: cenas(itens).botoes?.length > 0,
    compras: listasDe(itens).length > 0,
  };
}

// ---------- Ler a casa e agir ----------
// Cômodo de cada aparelho (a API REST não traz: um modelo da central monta a lista).
async function areasDaCasa() {
  const r = await fetch(`${HA_URL}/api/template`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.HA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ template: "{% for s in states %}{% set a = area_id(s.entity_id) %}{% if a %}{{ s.entity_id }}={{ a }}\n{% endif %}{% endfor %}" }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) return new Map();
  return new Map((await r.text()).split('\n').filter(Boolean).map((l) => l.split('=')));
}

export async function casaDo(morador) {
  const [estados, areas] = await Promise.all([ha('states'), areasDaCasa().catch(() => new Map())]);
  return daCasa(estados, areas, permissoesDe(lerJson('permissoes.json', null)), morador);
}

// Os itens que faltam de uma lista (o serviço todo.get_items, com a resposta).
async function itensQueFaltam(lista) {
  const r = await ha('services/todo/get_items?return_response', { metodo: 'POST', corpo: { entity_id: lista, status: 'needs_action' } });
  return r?.service_response?.[lista]?.items || [];
}

// O que mostrar para cada comando ou para a volta depois de um botão (compras: qual lista; sem, a primeira).
export async function mostrar(qual, morador, extra) {
  const itens = await casaDo(morador);
  if (qual === 'status') return { texto: status(itens, await quemEstaEmCasa().catch(() => [])) };
  if (qual === 'compras') {
    const listas = listasDe(itens);
    const lista = listas.find((x) => x.id === extra) || listas[0];
    return compras(itens, lista, lista ? await itensQueFaltam(lista.id) : []);
  }
  return { luzes, cenas }[qual](itens);
}

// /compras leite, pão: anota na primeira lista que o morador pode mudar.
export async function anotar(texto, morador) {
  const novos = itensDoTexto(texto);
  if (!novos.length) return { texto: t('Escreva o que anotar depois do comando, separado por vírgula: /compras leite, pão') };
  const lista = listasDe(await casaDo(morador)).find((x) => x.nivel === 'controlar');
  if (!lista) return { texto: t('Você pode ver a lista, mas não anotar nela.') };
  for (const item of novos) await ha('services/todo/add_item', { metodo: 'POST', corpo: { entity_id: lista.id, item } });
  const depois = await mostrar('compras', morador, lista.id);
  return { ...depois, texto: `${t('Anotei na {lista}: {itens}.', { lista: lista.nome, itens: novos.join(', ') })}\n\n${depois.texto}` };
}

const servico = (dom, s, id) => ha(`services/${dom}/${s}`, { metodo: 'POST', corpo: { entity_id: id } });

// Um botão tocado. Confere a permissão de novo (as regras podem ter mudado desde a lista) e devolve o texto da
// resposta curta e o que mostrar depois (nada: a lista não muda). A porta fica de fora: o bot não tranca nem destranca.
export async function agir(acao, morador) {
  const itens = await casaDo(morador);
  const alvo = acao.id ? itens.find((x) => x.id === acao.id) : null;
  if (acao.id && alvo?.nivel !== 'controlar') return { aviso: t('Você não pode comandar este aparelho.') };
  const lista = acao.lista ? listasDe(itens).find((x) => x.id === acao.lista) : null;
  if (acao.lista && !lista) return { aviso: t('Você não vê mais esta lista.') };
  switch (acao.tipo) {
    case 'comprado':
      if (lista.nivel !== 'controlar') return { aviso: t('Você só pode ver esta lista.') };
      await ha('services/todo/update_item', { metodo: 'POST', corpo: { entity_id: lista.id, item: acao.uid, status: 'completed' } });
      return { aviso: t('{nome}: comprado.', { nome: acao.nome }), depois: { qual: 'compras', lista: lista.id } };
    case 'ver-lista':
      return { depois: { qual: 'compras', lista: lista.id } };
    case 'alternar':
      await servico(dominio(alvo.id), 'toggle', alvo.id);
      return { aviso: `${alvo.nome}: ${alvo.e.state === 'on' ? 'apagando' : 'acendendo'}.`, depois: acao.volta };
    case 'apagar-luzes': {
      const ids = itens.filter((x) => x.dominio === 'light' && x.nivel === 'controlar' && x.e.state === 'on').map((x) => x.id);
      if (ids.length) await servico('light', 'turn_off', ids);
      return { aviso: ids.length ? t('Apagando as luzes.') : t('Nenhuma luz acesa.'), depois: acao.volta };
    }
    case 'cena':
      await servico(dominio(alvo.id), 'turn_on', alvo.id);
      return { aviso: t('{nome}: pronto.', { nome: alvo.nome }) };
    default:
      return { aviso: t('Não entendi este botão.') };
  }
}
