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
let avisos = { mudou: () => {}, precisaEntrar: () => {}, reconectou: () => {} };
let jaConectou = false; // a primeira conexão não é "reconexão"
let recusado = false; // a central pediu a senha: o vigia espera o morador entrar de novo
let vigia = null;
let conferindo = false;

// Vigia da conexão. Os estados chegam na hora pelos eventos da central; o vigia é a rede de segurança:
// a cada 15 s pede todos os estados (local, leve) e repassa à tela o que mudou sem evento. Se a
// central não responde em 10 s, a conexão está meio morta (notebook dormiu, central reiniciou): fecha
// e abre outra, que assina os eventos de novo.
const VIGIA_MS = 15000;
function vigiar() {
  if (!vigia) vigia = setInterval(conferir, VIGIA_MS);
}
async function conferir() {
  if (conferindo || recusado) return;
  conferindo = true;
  try {
    await conectar();
    const lista = await chamar({ type: 'get_states' }, 10000);
    for (const e of lista) {
      const antes = estados.get(e.entity_id);
      estados.set(e.entity_id, e);
      if (antes && antes.state === e.state && antes.last_updated === e.last_updated) continue;
      repassar(e);
    }
  } catch {
    ws?.close(); // a próxima rodada reconecta
    ws = null;
  } finally {
    conferindo = false;
  }
}
function repassar(e) {
  const dono = donoDe.get(e.entity_id);
  if (dono && estados.get(dono)) repassar(estados.get(dono)); // bateria mudou: atualiza o cartão da porta
  if (MOSTRAR.includes(dominio(e.entity_id)) || dominio(e.entity_id) === 'person') avisos.mudou({ ...resumo(e), comodo: comodoDe.get(e.entity_id) || '' });
}

export function iniciarCentral(callbacks) {
  avisos = { ...avisos, ...callbacks };
}

// Fecha a conexão (as integrações mudaram); o vigia abre outra logo em seguida.
export function desconectar() {
  const s = ws;
  ws = null;
  conectando = null;
  s?.close();
  for (const p of pendentes.values()) p.erro(new Error('A conexão com a central caiu.'));
  pendentes.clear();
  setTimeout(conferir, 3000);
}

function chamar(msg, prazo = 30000) {
  return new Promise((ok, erro) => {
    if (!ws) return erro(new Error('Sem conexão com a central da casa.'));
    const i = ++id;
    const t = setTimeout(() => {
      pendentes.delete(i);
      erro(new Error('A central da casa não respondeu.'));
    }, prazo);
    pendentes.set(i, { ok: (r) => (clearTimeout(t), ok(r)), erro: (e) => (clearTimeout(t), erro(e)) });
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
      recusado = true;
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
      if (ws !== s) return;
      ws = null;
      for (const p of pendentes.values()) p.erro(new Error('A conexão com a central caiu.'));
      pendentes.clear();
      setTimeout(conferir, 3000); // reconecta logo, sem esperar a rodada do vigia
    };
    s.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') return s.send(JSON.stringify({ type: 'auth', access_token: token }));
      if (m.type === 'auth_invalid') {
        clearTimeout(timer);
        s.close();
        recusado = true;
      avisos.precisaEntrar();
        return reject(new Error('A central recusou o acesso.'));
      }
      if (m.type === 'auth_ok') {
        clearTimeout(timer);
        ws = s;
        recusado = false;
        // Sem a assinatura, a tela não fica sabendo de nada: se falhar, fecha e o vigia tenta de novo.
        chamar({ type: 'subscribe_events', event_type: 'state_changed' }, 10000).catch(() => s.close());
        vigiar();
        if (jaConectou) avisos.reconectou(); // a tela recarrega: nomes e cômodos podem ter mudado
        jaConectou = true;
        return resolve();
      }
      if (m.type === 'event' && m.event?.event_type === 'state_changed') {
        const novo = m.event.data.new_state;
        if (!novo) return;
        estados.set(novo.entity_id, novo);
        repassar(novo);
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

// Fechaduras que não obedecem à distância: algumas só abrem pela nuvem quando alguém pede na própria
// porta. O Solar descobre na primeira tentativa (a central manda, o estado não muda) e guarda aqui;
// o cartão passa a ser só para ver.
const soNaPorta = () => new Set(lerConfig()?.soNaPorta || []);
// Nesse caso o cartão mostra só as informações do aparelho (bateria e outros sensores).
const sensoresDe = new Map(); // lock -> [{ id, prefixo }] (sensores do mesmo aparelho)
const donoDe = new Map(); // sensor -> lock
function infoDe(lockId) {
  return (sensoresDe.get(lockId) || []).flatMap(({ id, prefixo }) => {
    const s = estados.get(id);
    if (!s || ['unavailable', 'unknown'].includes(s.state)) return [];
    const nome = String(s.attributes?.friendly_name || id);
    const rotulo = nome.startsWith(prefixo + ' ') ? nome.slice(prefixo.length + 1) : nome;
    const n = Number(s.state);
    const u = s.attributes?.unit_of_measurement || '';
    const valor = (Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : s.state) + (u === '%' ? '%' : u ? ' ' + u : '');
    return [`${rotulo} ${valor}`];
  });
}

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
    naPorta: dominio(e.entity_id) === 'lock' && soNaPorta().has(e.entity_id),
    info: dominio(e.entity_id) === 'lock' ? infoDe(e.entity_id) : [],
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
  const nomeDoAparelho = new Map(aparelhos.map((d) => [d.id, d.name_by_user || d.name || '']));
  sensoresDe.clear();
  donoDe.clear();
  for (const r of registro) {
    if (dominio(r.entity_id) !== 'lock' || !r.device_id) continue;
    const prefixo = nomeDoAparelho.get(r.device_id);
    const sensores = registro.filter((s) => s.device_id === r.device_id && dominio(s.entity_id) === 'sensor' && !s.disabled_by).map((s) => s.entity_id);
    sensoresDe.set(r.entity_id, sensores.map((id) => ({ id, prefixo })));
    for (const s of sensores) donoDe.set(s, r.entity_id);
  }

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
    const item = { ...resumo(e, r), comodo: comodos.has(area) ? area : '' };
    // Fechadura: o nome do aparelho ("Porta"), não o da função ("Porta Operate lock").
    if (dom === 'lock' && !r?.name && nomeDoAparelho.get(r?.device_id)) item.nome = nomeDoAparelho.get(r.device_id);
    (comodos.get(area) || outros).itens.push(item);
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
  if (dom === 'lock' && soNaPorta().has(entityId)) throw new Error('Esta fechadura só abre na própria porta.');
  await chamar({ type: 'call_service', domain: dom, service: servico, target: { entity_id: entityId } });
  if (dom !== 'lock') return;
  // A fechadura confirma mudando de estado; sem isso em 20 s, ela não obedece à distância.
  for (let t = 0; t < 40; t++) {
    await new Promise((r) => setTimeout(r, 500));
    if (estados.get(entityId)?.state !== estado) return;
  }
  salvarConfig({ soNaPorta: [...soNaPorta(), entityId] });
  repassar(estados.get(entityId));
  throw new Error('A fechadura recebeu o pedido, mas não respondeu. Algumas fechaduras só abrem à distância quando alguém pede na própria porta; o Solar passa a mostrar esta só para ver.');
}
