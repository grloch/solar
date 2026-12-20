// Conexão viva com a central da casa (o Home Assistant, por baixo dos panos) pela API WebSocket:
// cômodos, aparelhos, estados ao vivo e comandos. As telas do Solar falam só com este módulo; a
// interface do HA fica em "Avançado".
import { lerConfig, lerSegredos, salvarConfig } from './config.mjs';
import { renovarCasa } from './ha.mjs';

// O que aparece na tela Casa, por tipo (domínio do HA).
const LIGA_DESLIGA = ['light', 'switch', 'fan', 'input_boolean'];
const MOSTRAR = [...LIGA_DESLIGA, 'cover', 'lock', 'scene', 'script', 'sensor', 'binary_sensor', 'climate', 'media_player', 'vacuum'];

// Integrações da própria central (backup, sol, atualizações): não são aparelhos da casa.
const INTERNAS = ['backup', 'sun', 'hassio', 'update', 'hacs', 'cloud', 'mobile_app'];

let ws = null;
let conectando = null;
let id = 0;
const pendentes = new Map();
const estados = new Map();
const comodoDe = new Map(); // entity_id -> área (para as permissões por cômodo)
let avisos = { mudou: () => {}, precisaEntrar: () => {} };

export function iniciarCentral(callbacks) {
  avisos = { ...avisos, ...callbacks };
}

export function desconectar() {
  ws?.close();
  ws = null;
  conectando = null;
}

function chamar(msg) {
  return new Promise((ok, erro) => {
    const i = ++id;
    pendentes.set(i, { ok, erro });
    ws.send(JSON.stringify({ id: i, ...msg }));
  });
}

async function conectar() {
  if (ws) return;
  if (conectando) return conectando;
  conectando = (async () => {
    const c = lerConfig();
    if (!c?.instalado || !c.haUrl) throw new Error('A casa ainda não foi instalada.');
    const { refresh_token } = lerSegredos();
    let acesso = null;
    if (refresh_token) {
      acesso = await renovarCasa(c, refresh_token).catch((e) => {
        if (e.foraDoAr) throw new Error('A casa ainda está ligando.'); // não é caso de pedir a senha
        return null;
      });
    }
    if (!acesso) {
      avisos.precisaEntrar();
      throw new Error('Sem acesso à central da casa.');
    }
    if (acesso.clientId !== c.haClientId) salvarConfig({ haClientId: acesso.clientId });
    await abrir(c.haUrl, acesso.tokens.access_token);
  })();
  try {
    await conectando;
  } finally {
    conectando = null;
  }
}

function abrir(url, token) {
  return new Promise((resolve, reject) => {
    const s = new WebSocket(url.replace(/^http/, 'ws') + '/api/websocket');
    const timer = setTimeout(() => { s.close(); reject(new Error('A central da casa não respondeu.')); }, 20000);
    s.onerror = () => { clearTimeout(timer); reject(new Error('Sem conexão com a central da casa.')); };
    s.onclose = () => {
      if (ws === s) ws = null;
      for (const p of pendentes.values()) p.erro(new Error('A conexão com a central caiu.'));
      pendentes.clear();
    };
    s.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') return s.send(JSON.stringify({ type: 'auth', access_token: token }));
      if (m.type === 'auth_invalid') {
        clearTimeout(timer);
        s.close();
        avisos.precisaEntrar();
        return reject(new Error('A central recusou o acesso.'));
      }
      if (m.type === 'auth_ok') {
        clearTimeout(timer);
        ws = s;
        chamar({ type: 'subscribe_events', event_type: 'state_changed' }).catch(() => {});
        return resolve();
      }
      if (m.type === 'event' && m.event?.event_type === 'state_changed') {
        const novo = m.event.data.new_state;
        if (!novo) return;
        estados.set(novo.entity_id, novo);
        if (MOSTRAR.includes(dominio(novo.entity_id)) || dominio(novo.entity_id) === 'person') avisos.mudou({ ...resumo(novo), comodo: comodoDe.get(novo.entity_id) || '' });
        return;
      }
      const p = pendentes.get(m.id);
      if (p) {
        pendentes.delete(m.id);
        m.success ? p.ok(m.result) : p.erro(new Error(m.error?.message || 'A central recusou o pedido.'));
      }
    };
  });
}

const dominio = (entityId) => entityId.split('.')[0];

function resumo(e, registro) {
  const a = e.attributes || {};
  return {
    id: e.entity_id,
    dominio: dominio(e.entity_id),
    nome: registro?.name || a.friendly_name || e.entity_id,
    estado: e.state,
    unidade: a.unit_of_measurement || '',
    classe: a.device_class || '',
    disponivel: e.state !== 'unavailable' && e.state !== 'unknown',
  };
}

// A casa para a tela: moradores (quem está em casa) e cômodos com os aparelhos.
export async function painel() {
  await conectar();
  const [lista, areas, aparelhos, registro] = await Promise.all([
    chamar({ type: 'get_states' }),
    chamar({ type: 'config/area_registry/list' }),
    chamar({ type: 'config/device_registry/list' }),
    chamar({ type: 'config/entity_registry/list' }),
  ]);
  estados.clear();
  for (const e of lista) estados.set(e.entity_id, e);
  const porEntidade = new Map(registro.map((r) => [r.entity_id, r]));
  const areaDoAparelho = new Map(aparelhos.map((d) => [d.id, d.area_id]));

  const comodos = new Map(areas.map((a) => [a.area_id, { id: a.area_id, nome: a.name, itens: [] }]));
  const outros = { id: '', nome: 'Outros', itens: [] };
  const moradores = [];
  for (const e of lista) {
    const dom = dominio(e.entity_id);
    if (dom === 'person') {
      moradores.push({ id: e.entity_id, nome: e.attributes?.friendly_name || e.entity_id, emCasa: e.state === 'home' });
      continue;
    }
    if (!MOSTRAR.includes(dom)) continue;
    const r = porEntidade.get(e.entity_id);
    if (r && (r.hidden_by || r.disabled_by || r.entity_category)) continue; // configuração e diagnóstico ficam de fora
    if (r && (INTERNAS.includes(r.platform) || r.unique_id === 'solar_casa_vazia')) continue; // coisas da própria central
    const area = r?.area_id || (r?.device_id && areaDoAparelho.get(r.device_id)) || '';
    comodoDe.set(e.entity_id, comodos.has(area) ? area : '');
    (comodos.get(area) || outros).itens.push({ ...resumo(e, r), comodo: comodos.has(area) ? area : '' });
  }
  const ordenar = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  const lista2 = [...comodos.values(), outros].filter((c) => c.itens.length).sort((a, b) => (a.id === '') - (b.id === '') || ordenar(a, b));
  for (const c of lista2) c.itens.sort((a, b) => ordem(a) - ordem(b) || ordenar(a, b));
  return { moradores: moradores.sort(ordenar), comodos: lista2 };
}

// Na tela, primeiro o que se aciona, depois o que só se lê.
const ordem = (i) => (['scene', 'script'].includes(i.dominio) ? 0 : ['sensor', 'binary_sensor'].includes(i.dominio) ? 2 : 1);

// Toque num aparelho: o comando certo para cada tipo.
export const comodoDoAparelho = (entityId) => comodoDe.get(entityId) || '';

export async function comando(entityId) {
  await conectar();
  const dom = dominio(entityId);
  const estado = estados.get(entityId)?.state;
  const servico =
    LIGA_DESLIGA.includes(dom) ? 'toggle'
    : ['scene', 'script'].includes(dom) ? 'turn_on'
    : dom === 'cover' ? 'toggle'
    : dom === 'lock' ? (estado === 'locked' ? 'unlock' : 'lock')
    : dom === 'media_player' ? 'media_play_pause'
    : dom === 'vacuum' ? (estado === 'cleaning' ? 'return_to_base' : 'start')
    : dom === 'climate' ? (estado === 'off' ? 'turn_on' : 'turn_off')
    : null;
  if (!servico) throw new Error('Este aparelho só mostra informação.');
  await chamar({ type: 'call_service', domain: dom, service: servico, target: { entity_id: entityId } });
}
