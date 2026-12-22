// Conexão viva com a central da casa (o Home Assistant, por baixo dos panos) pela API WebSocket:
// cômodos, aparelhos, estados ao vivo e comandos. As telas do Solar falam só com este módulo; a
// interface do HA fica em "Avançado".
import { lerConfig, lerSegredos, salvarConfig } from './config.mjs';
import { renovarCasa } from './ha.mjs';
import { ehDoPet, sensorDo, sensorDoPote } from './banheiro.mjs';
import { SENSOR_DADOS, ehRede, lerDados } from './rede.mjs';
import { dadosDaLuz, luzDe } from './luzes.mjs';
import { resumoDaImpressora, vigiasDe } from './impressora.mjs';
import { quaisMostrarDaXiaomi } from './integracoes.mjs';
import { t, localAgora } from './traduzir.mjs';

// O que aparece na tela Casa, por tipo (domínio do HA).
const LIGA_DESLIGA = ['light', 'switch', 'fan', 'input_boolean'];
const MOSTRAR = [...LIGA_DESLIGA, 'cover', 'lock', 'scene', 'script', 'sensor', 'binary_sensor', 'climate', 'media_player', 'vacuum'];

// Integrações da própria central (backup, sol, atualizações): não são aparelhos da casa.
const INTERNAS = ['backup', 'sun', 'hassio', 'update', 'hacs', 'cloud', 'mobile_app'];

let ws = null;
let conectando = null;
let id = 0;
const pendentes = new Map();
const assinaturas = new Map(); // id do pedido -> quem recebe os eventos dele (câmera)
const estados = new Map();
const comodoDe = new Map(); // entity_id -> área (para as permissões por cômodo)
let avisos = { mudou: () => {}, precisaEntrar: () => {}, reconectou: () => {}, dados: () => {} };
export const EVENTOS_DOS_AVISOS = ['solar_aviso', 'solar_pergunta', 'solar_resposta', 'solar_pergunta_fim'];
let jaConectou = false; // a primeira conexão não é "reconexão"
let recusado = false; // a central pediu a senha: o vigia espera o morador entrar de novo
let vigia = null;
let conferindo = false;

// Vigia da conexão. Os estados chegam na hora pelos eventos da central; o vigia é a rede de segurança:
// a cada 15 s pede todos os estados (local, leve) e repassa à tela o que mudou sem evento. Se a
// central não responde em 10 s, a conexão está meio morta (notebook dormiu, central reiniciou): fecha
// e abre outra, que assina os eventos de novo.
const VIGIA_MS = 15000;

// Aparelho de nuvem que cai por segundos: a Xiaomi marca todos os aparelhos como indisponíveis a cada queda da conexão
// dela com a nuvem, que volta em uns 10 s (e cai de novo minutos depois). A tela segue com o último estado por 60 s e
// só então mostra "Sem resposta".
const TOLERANCIA_MS = 60000;
const queda = new Map(); // id -> { antes, timer }
function guardar(novo) {
  const id = novo.entity_id;
  const antes = estados.get(id);
  estados.set(id, novo);
  if (novo.state === 'unavailable') {
    if (queda.has(id) || !antes || antes.state === 'unavailable') return;
    const timer = setTimeout(() => {
      queda.delete(id);
      const e = estados.get(id);
      if (e?.state === 'unavailable') repassar(e);
    }, TOLERANCIA_MS);
    timer.unref?.();
    queda.set(id, { antes, timer });
  } else if (queda.has(id)) {
    clearTimeout(queda.get(id).timer);
    queda.delete(id);
  }
}
// O estado para a tela: durante a tolerância, o de antes da queda.
const visto = (id) => queda.get(id)?.antes || estados.get(id);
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
      guardar(e);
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
// Impressoras 3D (Bambu): cada entidade -> o sensor de status (o aparelho em Dispositivos) e o nome do aparelho.
let vigiaDe = new Map();
const nomeDaImpressora = new Map();
const progressoDa = new Map(); // vigia -> o sensor de progresso
// O bloco da impressora: o sensor de status com o nome do aparelho, "impressora" como tipo e a porcentagem.
function itemDaImpressora(vigia) {
  const e = estados.get(vigia);
  if (!e) return null;
  const r = resumoDaImpressora(e.state, estados.get(progressoDa.get(vigia))?.state);
  return { ...resumo(e), dominio: 'impressora', nome: nomeDaImpressora.get(vigia) || 'Impressora 3D', estado: e.state, info: r.pct != null ? [`${r.pct}%`] : [], comodo: comodoDe.get(vigia) || '' };
}
function repassar(e) {
  if (queda.has(e.entity_id)) return; // caiu agora: espera a tolerância (guardar)
  if (e.entity_id === SENSOR_DADOS) return avisos.dados();
  if (vigiaDe.has(e.entity_id)) {
    const item = itemDaImpressora(vigiaDe.get(e.entity_id));
    if (item) avisos.mudou(item);
    return;
  }
  const dono = donoDe.get(e.entity_id);
  if (dono && estados.get(dono)) repassar(estados.get(dono)); // bateria mudou: atualiza o cartão da porta
  if (ocultos.has(e.entity_id)) return;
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
  for (const p of pendentes.values()) p.erro(new Error(t('A conexão com a central caiu.')));
  pendentes.clear();
  setTimeout(conferir, 3000);
}

function caiu() {
  for (const f of assinaturas.values()) f({ type: 'error', message: t('A conexão com a central caiu.') });
  assinaturas.clear();
}

function chamar(msg, prazo = 30000, i = ++id) {
  return new Promise((ok, erro) => {
    if (!ws) return erro(new Error(t('Sem conexão com a central da casa.')));
    const relogio = setTimeout(() => {
      pendentes.delete(i);
      erro(new Error(t('A central da casa não respondeu.')));
    }, prazo);
    pendentes.set(i, { ok: (r) => (clearTimeout(relogio), ok(r)), erro: (e) => (clearTimeout(relogio), erro(e)) });
    ws.send(JSON.stringify({ id: i, ...msg }));
  });
}

async function conectar() {
  if (ws) return;
  if (conectando) return conectando;
  conectando = (async () => {
    const c = lerConfig();
    if (!c?.instalado || !c.haUrl) throw new Error(t('A casa ainda não foi instalada.'));
    const { refresh_token } = lerSegredos();
    if (ehRede(c) && !c.sessao) throw new Error(t('Entre com o seu usuário.')); // o acesso aqui é o de quem entrou
    let acesso = null;
    if (refresh_token) {
      acesso = await renovarCasa(c, refresh_token).catch((e) => {
        if (e.foraDoAr) throw new Error(t('A casa ainda está ligando.')); // não é caso de pedir a senha
        return null;
      });
    }
    if (!acesso) {
      recusado = true;
      avisos.precisaEntrar();
      throw new Error(t('Sem acesso à central da casa.'));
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
    const timer = setTimeout(() => { s.close(); reject(new Error(t('A central da casa não respondeu.'))); }, 20000);
    s.onerror = () => { clearTimeout(timer); reject(new Error(t('Sem conexão com a central da casa.'))); };
    s.onclose = () => {
      if (ws !== s) return;
      ws = null;
      for (const p of pendentes.values()) p.erro(new Error(t('A conexão com a central caiu.')));
      pendentes.clear();
      caiu();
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
        return reject(new Error(t('A central recusou o acesso.')));
      }
      if (m.type === 'auth_ok') {
        clearTimeout(timer);
        ws = s;
        recusado = false;
        // Sem a assinatura, a tela não fica sabendo de nada: se falhar, fecha e o vigia tenta de novo.
        chamar({ type: 'subscribe_events', event_type: 'state_changed' }, 10000).catch(() => s.close());
        chamar({ type: 'subscribe_events', event_type: 'solar_telegram' }, 10000).catch(() => {}); // só admin assina: quem não é fica sem
        chamar({ type: 'subscribe_events', event_type: 'solar_morador_novo' }, 10000).catch(() => {});
        // Os avisos e as perguntas da casa (script.solar_avisar e solar_perguntar), para os celulares.
        for (const tipo of EVENTOS_DOS_AVISOS) chamar({ type: 'subscribe_events', event_type: tipo }, 10000).catch(() => {});
        // Aparelho que entrou ou saiu (integração nova, impressora conectada): a tela relê a casa.
        chamar({ type: 'subscribe_events', event_type: 'entity_registry_updated' }, 10000).catch(() => {});
        vigiar();
        if (jaConectou) avisos.reconectou(); // a tela recarrega: nomes e cômodos podem ter mudado
        jaConectou = true;
        return resolve();
      }
      if (m.type === 'event' && assinaturas.has(m.id)) return assinaturas.get(m.id)(m.event);
      if (m.type === 'event' && m.event?.event_type === 'solar_telegram') return avisos.telegram?.(m.event.data || {});
      if (m.type === 'event' && m.event?.event_type === 'solar_morador_novo') return avisos.moradorNovo?.(m.event.data || {});
      if (m.type === 'event' && EVENTOS_DOS_AVISOS.includes(m.event?.event_type)) return avisos.daCasa?.(m.event.event_type, m.event.data || {});
      if (m.type === 'event' && m.event?.event_type === 'entity_registry_updated') {
        if (['create', 'remove'].includes(m.event.data?.action)) registroMudou();
        return;
      }
      if (m.type === 'event' && m.event?.event_type === 'state_changed') {
        const novo = m.event.data.new_state;
        if (!novo) return;
        guardar(novo);
        repassar(novo);
        return;
      }
      const p = pendentes.get(m.id);
      if (p) {
        pendentes.delete(m.id);
        m.success ? p.ok(m.result) : p.erro(new Error(m.error?.message || t('A central recusou o pedido.')));
      }
    };
  });
}

// Uma integração cria dezenas de entidades de uma vez: espera a leva acabar (3 s sem novidade) e avisa uma vez só.
let registroTimer = null;
function registroMudou() {
  clearTimeout(registroTimer);
  registroTimer = setTimeout(() => {
    registroGuardado = null;
    avisos.reconectou();
  }, 3000);
}

const dominio = (entityId) => entityId.split('.')[0];

// Fechaduras que não obedecem à distância: algumas só abrem pela nuvem quando alguém pede na própria
// porta. O Solar descobre na primeira tentativa (a central manda, o estado não muda) e guarda aqui;
// o cartão passa a ser só para ver.
const soNaPorta = () => new Set(lerConfig()?.soNaPorta || []);
// Nesse caso o cartão mostra só as informações do aparelho (bateria e outros sensores).
const sensoresDe = new Map(); // lock -> [{ id, prefixo }] (sensores do mesmo aparelho)
const donoDe = new Map(); // sensor -> lock (ou o robô, da bateria dele)
const bateriaDe = new Map(); // robô -> sensor de bateria do mesmo aparelho
const ocultos = new Set(); // entidades que não viram bloco (os ajustes da Xiaomi)

// A bateria do robô vai como número: cada tela escreve o texto no idioma dela (os itens servem a todas as telas).
function bateriaDoRobo(id) {
  const s = visto(bateriaDe.get(id));
  const n = Number(s?.state);
  return s && Number.isFinite(n) ? Math.round(n) : null;
}
function infoDe(lockId) {
  return (sensoresDe.get(lockId) || []).flatMap(({ id, prefixo }) => {
    const s = visto(id);
    if (!s || ['unavailable', 'unknown'].includes(s.state)) return [];
    const nome = String(s.attributes?.friendly_name || id);
    const rotulo = nome.startsWith(prefixo + ' ') ? nome.slice(prefixo.length + 1) : nome;
    const n = Number(s.state);
    const u = s.attributes?.unit_of_measurement || '';
    const valor = (Number.isFinite(n) ? n.toLocaleString(localAgora(), { maximumFractionDigits: 1 }) : s.state) + (u === '%' ? '%' : u ? ' ' + u : '');
    return [`${rotulo} ${valor}`];
  });
}

// O que dá para regular numa luz (brilho, tom de branco, cor) e como está agora.
function resumo(e, registro) {
  const a = e.attributes || {};
  return {
    id: e.entity_id,
    dominio: dominio(e.entity_id),
    nome: registro?.name || a.friendly_name || e.entity_id,
    estado: e.state,
    unidade: a.unit_of_measurement || '',
    classe: a.device_class || '',
    // Cena que ninguém acionou ainda fica "unknown" na central, mas funciona.
    disponivel: e.state !== 'unavailable' && (e.state !== 'unknown' || dominio(e.entity_id) === 'scene'),
    luz: dominio(e.entity_id) === 'light' ? luzDe(a) : null,
    naPorta: dominio(e.entity_id) === 'lock' && soNaPorta().has(e.entity_id),
    info: dominio(e.entity_id) === 'lock' ? infoDe(e.entity_id) : [],
    bateria: bateriaDe.has(e.entity_id) ? bateriaDoRobo(e.entity_id) : null,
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
  const xiaomi = quaisMostrarDaXiaomi(registro, (id) => estados.get(id)?.attributes?.device_class || '');
  ocultos.clear();
  for (const id of xiaomi.ocultar) ocultos.add(id);
  bateriaDe.clear();
  for (const [robo, bat] of xiaomi.bateria) {
    bateriaDe.set(robo, bat);
    donoDe.set(bat, robo);
  }
  vigiaDe = vigiasDe(registro);
  nomeDaImpressora.clear();
  progressoDa.clear();
  for (const r of registro) {
    const v = vigiaDe.get(r.entity_id);
    if (v === r.entity_id) nomeDaImpressora.set(v, nomeDoAparelho.get(r.device_id) || 'Impressora 3D');
    if (v && String(r.unique_id).endsWith('_print_progress')) progressoDa.set(v, r.entity_id);
  }
  for (const r of registro) {
    if (dominio(r.entity_id) !== 'lock' || !r.device_id) continue;
    const prefixo = nomeDoAparelho.get(r.device_id);
    const sensores = registro.filter((s) => s.device_id === r.device_id && dominio(s.entity_id) === 'sensor' && !s.disabled_by).map((s) => s.entity_id);
    sensoresDe.set(r.entity_id, sensores.map((id) => ({ id, prefixo })));
    for (const s of sensores) donoDe.set(s, r.entity_id);
  }

  const escondidos = []; // o que o administrador escondeu (hidden_by: user na central)
  const comodos = new Map(areas.map((a) => [a.area_id, { id: a.area_id, nome: a.name, itens: [] }]));
  const outros = { id: '', nome: 'Outros', itens: [] };
  const moradores = [];
  for (const e of lista.map((x) => visto(x.entity_id) || x)) {
    const dom = dominio(e.entity_id);
    if (dom === 'person') {
      moradores.push({ id: e.entity_id, nome: e.attributes?.friendly_name || e.entity_id, emCasa: e.state === 'home' });
      continue;
    }
    // Impressora 3D: um aparelho só (o sensor de status); o resto dela fica na página da impressora.
    if (vigiaDe.has(e.entity_id)) {
      if (vigiaDe.get(e.entity_id) !== e.entity_id) continue;
      const r = porEntidade.get(e.entity_id);
      if (r?.hidden_by) {
        if (r.hidden_by === 'user') escondidos.push({ id: e.entity_id, nome: nomeDaImpressora.get(e.entity_id), dominio: 'impressora' });
        continue;
      }
      const area = r?.area_id || (r?.device_id && areaDoAparelho.get(r.device_id)) || '';
      comodoDe.set(e.entity_id, comodos.has(area) ? area : '');
      const item = itemDaImpressora(e.entity_id);
      if (item) (comodos.get(area) || outros).itens.push(item);
      continue;
    }
    if (!MOSTRAR.includes(dom) || ocultos.has(e.entity_id)) continue;
    const r = porEntidade.get(e.entity_id);
    if (r && (r.disabled_by || r.entity_category)) continue; // configuração e diagnóstico ficam de fora
    if (r && (INTERNAS.includes(r.platform) || ['solar_casa_vazia', 'solar_casa_dados'].includes(r.unique_id) || ehDoPet(r.unique_id))) continue; // coisas da própria central
    if (r?.hidden_by) {
      if (r.hidden_by === 'user') escondidos.push({ id: e.entity_id, nome: resumo(e, r).nome, dominio: dom });
      continue;
    }
    const area = r?.area_id || (r?.device_id && areaDoAparelho.get(r.device_id)) || '';
    comodoDe.set(e.entity_id, comodos.has(area) ? area : '');
    const item = { ...resumo(e, r), comodo: comodos.has(area) ? area : '' };
    // Fechadura: o nome do aparelho ("Porta"), não o da função ("Porta Operate lock").
    // Xiaomi também: o nome dela junta aparelho e função ("Robô Robô", "Luminária  Light").
    const doAparelho = dom === 'lock' || (r?.platform === 'xiaomi_home' && !['sensor', 'binary_sensor'].includes(dom));
    if (doAparelho && !r?.name && nomeDoAparelho.get(r?.device_id)) item.nome = nomeDoAparelho.get(r.device_id);
    (comodos.get(area) || outros).itens.push(item);
  }
  const ordenar = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  const lista2 = [...comodos.values(), outros].filter((c) => c.itens.length).sort((a, b) => (a.id === '') - (b.id === '') || ordenar(a, b));
  for (const c of lista2) c.itens.sort((a, b) => ordem(a) - ordem(b) || ordenar(a, b));
  // Aparelhos da Tuya, para os que a central não traz inteiros (pets.mjs).
  const daTuya = aparelhos.flatMap((d) => {
    const ref = (d.identifiers || []).find(([marca]) => marca === 'xtend_tuya')?.[1];
    const c = comodos.get(d.area_id);
    const camera = registro.find((r) => r.device_id === d.id && dominio(r.entity_id) === 'camera' && !r.disabled_by)?.entity_id || ''; // a do pote
    return ref && !d.disabled_by && d.entry_type !== 'service' ? [{ ref: String(ref), nome: nomeDoAparelho.get(d.id).trim(), comodo: c?.id || '', comodoNome: c?.nome || '', camera }] : [];
  });
  return { moradores: moradores.sort(ordenar), comodos: lista2, escondidos: escondidos.sort(ordenar), daTuya };
}

// Os moradores e as permissões que a casa publica para os outros Solar (rede.mjs).
export async function dadosDaCasa() {
  await conectar();
  return lerDados((await chamar({ type: 'get_states' })).find((e) => e.entity_id === SENSOR_DADOS));
}

// Esconde (ou mostra de novo) um item em Dispositivos. Fica na central: vale em todo Solar da casa e
// continua valendo se o identificador mudar. As rotinas que usam o item pelo nome seguem funcionando.
export async function esconder(entityId, sim) {
  if (!MOSTRAR.includes(dominio(String(entityId)))) throw new Error(t('Este item não pode ser escondido.'));
  await conectar();
  await chamar({ type: 'config/entity_registry/update', entity_id: entityId, hidden_by: sim ? 'user' : null });
}

// Na tela, primeiro o que se aciona, depois o que só se lê.
const ordem = (i) => (['scene', 'script'].includes(i.dominio) ? 0 : ['sensor', 'binary_sensor'].includes(i.dominio) ? 2 : 1);

export async function ajustarLuz(entityId, ajuste = {}) {
  if (dominio(entityId) !== 'light') throw new Error(t('Só luzes têm brilho e cor.'));
  await conectar();
  const dados = dadosDaLuz(estados.get(entityId), ajuste);
  if (!dados) throw new Error(t('Esta luz não faz este ajuste.'));
  await chamar({ type: 'call_service', domain: 'light', service: 'turn_on', service_data: dados, target: { entity_id: entityId } });
}

// Todas as luzes de uma vez (as que a pessoa comanda, escolhidas em main.mjs): ligar ou apagar todas, ou o mesmo
// ajuste nas acesas, cada uma mantendo o que o ajuste não muda. Uma que não faz o ajuste fica como está.
// Grupos de luzes ficam de fora (as luzes deles já estão na lista).
export const luzesDaCasa = () => [...estados.values()].filter((e) => dominio(e.entity_id) === 'light' && !Array.isArray(e.attributes?.entity_id) && !['unavailable', 'unknown'].includes(e.state)).map((e) => ({ id: e.entity_id, acesa: e.state === 'on' }));
export async function ajustarLuzes(ids, ajuste = {}) {
  await conectar();
  if (typeof ajuste.ligar === 'boolean') {
    if (ids.length) await chamar({ type: 'call_service', domain: 'light', service: ajuste.ligar ? 'turn_on' : 'turn_off', target: { entity_id: ids } });
    return ids.length;
  }
  let n = 0;
  const falhas = [];
  await Promise.all(
    ids.map(async (id) => {
      const e = estados.get(id);
      if (e?.state !== 'on') return;
      const dados = dadosDaLuz(e, ajuste);
      if (!dados) return;
      try {
        await chamar({ type: 'call_service', domain: 'light', service: 'turn_on', service_data: dados, target: { entity_id: id } });
        n++;
      } catch (x) {
        falhas.push(x.message);
      }
    }),
  );
  if (falhas.length && !n) throw new Error(falhas[0]);
  return n;
}

// A central relê os sensores gerados pelo Solar (pets.yaml) sem reiniciar.
export async function relerSensores() {
  await conectar();
  await chamar({ type: 'call_service', domain: 'template', service: 'reload' });
}

// O uso do banheiro dos pets: o que aconteceu nos últimos dias (a central guarda 10) e as somas por dia
// (ficam para sempre; a tela junta em semanas e meses). registrando: falso enquanto a central não tem os sensores dele.
const USO_DIAS = 5 * 366; // os 2 anos do gráfico, os 2 anteriores para comparar e uma folga
export async function usoDoBanheiro(ref) {
  await conectar();
  const [estado, alarme, visitas, limpezas] = ['estado', 'alarme', 'visitas', 'limpezas'].map((q) => sensorDo(ref, q));
  const agora = (await chamar({ type: 'get_states' })).find((e) => e.entity_id === estado);
  if (!agora || agora.state === 'unknown') return { registrando: false, estados: [], alarmes: [], visitas: [], limpezas: [], ultimaVisita: 0 };
  const atras = (dias) => new Date(Date.now() - dias * 864e5).toISOString();
  const [h, s] = await Promise.all([
    chamar({ type: 'history/history_during_period', start_time: atras(10), entity_ids: [estado, alarme], minimal_response: true, no_attributes: true, significant_changes_only: false }),
    chamar({ type: 'recorder/statistics_during_period', start_time: atras(USO_DIAS), statistic_ids: [visitas, limpezas], period: 'day', types: ['change', 'sum'] }),
  ]);
  const mudancas = (id) => (h[id] || []).map((x) => ({ em: Math.round((x.lc ?? x.lu) * 1000), estado: x.s }));
  // O primeiro dia de todos não tem com o que comparar e vem zerado: vale a soma dele.
  const somas = (id) => (s[id] || []).map((x, i) => ({ em: x.start, n: Math.max(0, x.change || 0, i ? 0 : x.sum || 0) }));
  return { registrando: true, estados: mudancas(estado), alarmes: mudancas(alarme), visitas: somas(visitas), limpezas: somas(limpezas), ultimaVisita: Date.parse(agora.attributes?.ultima_visita) || 0 };
}

// O uso do pote: as refeições (com as porções) e os problemas na entrega dos últimos dias, e as somas por dia.
export async function usoDoPote(ref) {
  await conectar();
  const [refeicao, refeicoes, porcoes, problemas] = ['refeicao', 'refeicoes', 'porcoes', 'problemas'].map((q) => sensorDoPote(ref, q));
  const todos = await chamar({ type: 'get_states' });
  const agora = todos.find((e) => e.entity_id === refeicao);
  const vazio = { registrando: false, refeicoes: [], problemas: [], somas: { refeicoes: [], porcoes: [], problemas: [] }, guardado: 0, ultima: null, proxima: null, naRede: true, bateria: -1 };
  if (!agora || !agora.attributes?.lido_em) return vazio;
  const atras = (dias) => new Date(Date.now() - dias * 864e5).toISOString();
  const [h, s] = await Promise.all([
    chamar({ type: 'history/history_during_period', start_time: atras(10), entity_ids: [refeicao, problemas], minimal_response: false, no_attributes: false, significant_changes_only: false }),
    chamar({ type: 'recorder/statistics_during_period', start_time: atras(USO_DIAS), statistic_ids: [refeicoes, porcoes, problemas], period: 'day', types: ['change', 'sum'] }),
  ]);
  const quando = (x) => Date.parse(x) || 0;
  // Cada refeição uma vez (o estado é o horário dela), com as porções e se foi na mão.
  const vistas = new Map();
  const mudou = (x) => Math.round((x.lc ?? x.lu) * 1000); // a central manda resumido: s, a, lc, lu
  for (const x of h[refeicao] || []) {
    const em = quando(x.s);
    if (em && !vistas.has(em)) vistas.set(em, { em, porcoes: Number(x.a?.porcoes) || 0, naMao: x.a?.na_mao === true });
  }
  const lista = h[problemas] || [];
  const falhas = lista.filter((x, i) => i && Number(x.s) > Number(lista[i - 1].s)).map((x) => ({ em: Number(x.a?.ultima) || mudou(x), motivo: String(x.a?.motivo || '') }));
  const somas = (id) => (s[id] || []).map((x, i) => ({ em: x.start, n: Math.max(0, x.change || 0, i ? 0 : x.sum || 0) }));
  const a = agora.attributes;
  return {
    registrando: true,
    refeicoes: [...vistas.values()],
    problemas: falhas,
    somas: { refeicoes: somas(refeicoes), porcoes: somas(porcoes), problemas: somas(problemas) },
    guardado: (h[refeicao] || [])[0] ? mudou(h[refeicao][0]) : Date.now(),
    ultima: quando(agora.state) ? { em: quando(agora.state), porcoes: Number(a.porcoes) || 0, naMao: a.na_mao === true } : null,
    proxima: quando(a.proxima) ? { em: quando(a.proxima), porcoes: Number(a.proxima_porcoes) || 0 } : null,
    naRede: a.na_rede !== false,
    bateria: Number(a.bateria ?? -1),
  };
}

// Câmera ao vivo (WebRTC): a tela manda a oferta, a central responde por eventos (session, answer, candidate,
// error) até fecharCamera. O vídeo vai direto da central para a tela; aqui passa só a conversa.
export async function abrirCamera(entidade, oferta, aoEvento) {
  await conectar();
  const i = ++id;
  assinaturas.set(i, aoEvento);
  try {
    await chamar({ type: 'camera/webrtc/offer', entity_id: entidade, offer: oferta }, 30000, i);
  } catch (e) {
    assinaturas.delete(i);
    throw e;
  }
  return i;
}
export const candidatoDaCamera = (entidade, sessao, candidato) =>
  chamar({ type: 'camera/webrtc/candidate', entity_id: entidade, session_id: sessao, candidate: candidato });
export function fecharCamera(i) {
  if (!assinaturas.delete(i)) return;
  chamar({ type: 'unsubscribe_events', subscription: i }).catch(() => {});
}

// O tempo lá fora, se a central tiver uma previsão (weather.*): agora (com umidade, vento, UV e o sol), as
// Compras: as listas (entidades todo.*), os itens de uma e as mudanças pelos serviços do domínio todo. O estado da
// lista é quantos itens faltam.
export async function listasDeCompras() {
  await conectar();
  const todos = estados.size ? [...estados.values()] : await chamar({ type: 'get_states' });
  return todos
    .filter((e) => dominio(e.entity_id) === 'todo' && e.state !== 'unavailable')
    .map((e) => ({ id: e.entity_id, nome: e.attributes?.friendly_name || e.entity_id, faltam: Number(e.state) || 0 }))
    .sort((a, b) => (a.id === 'todo.shopping_list' ? -1 : b.id === 'todo.shopping_list' ? 1 : a.nome.localeCompare(b.nome, 'pt-BR')));
}
export async function itensDaLista(id) {
  await conectar();
  return (await chamar({ type: 'todo/item/list', entity_id: id }))?.items || [];
}
export async function mudarLista(id, servico, dados) {
  await conectar();
  await chamar({ type: 'call_service', domain: 'todo', service: servico, service_data: dados, target: { entity_id: id } });
}

// próximas horas (até 72) e os próximos dias. A previsão se renova a cada 10 min; falhando, fica a última.
let previsao = { id: '', em: 0, horas: [], dias: [] };
const pedirPrevisao = (id, tipo) =>
  chamar({ type: 'call_service', domain: 'weather', service: 'get_forecasts', service_data: { type: tipo }, target: { entity_id: id }, return_response: true })
    .then((r) => r?.response?.[id]?.forecast || [])
    .catch(() => null);
export async function tempo() {
  await conectar();
  const todos = estados.size ? [...estados.values()] : await chamar({ type: 'get_states' });
  const e = todos.find((x) => dominio(x.entity_id) === 'weather' && !['unavailable', 'unknown'].includes(x.state));
  if (!e) return null;
  if (previsao.id !== e.entity_id || Date.now() - previsao.em > 10 * 60e3) {
    const [horas, dias] = await Promise.all([pedirPrevisao(e.entity_id, 'hourly'), pedirPrevisao(e.entity_id, 'daily')]);
    const mudou = previsao.id !== e.entity_id;
    previsao = {
      id: e.entity_id,
      em: horas || dias ? Date.now() : mudou ? 0 : previsao.em,
      horas: horas ? horas.slice(0, 72).map((h) => ({ quando: h.datetime, condicao: h.condition, temperatura: h.temperature, chuva: h.precipitation || 0, vento: h.wind_speed ?? 0 })) : mudou ? [] : previsao.horas,
      dias: dias ? dias.map((d) => ({ quando: d.datetime, condicao: d.condition, max: d.temperature, min: d.templow ?? d.temperature, chuva: d.precipitation || 0, vento: d.wind_speed ?? 0 })) : mudou ? [] : previsao.dias,
    };
  }
  const a = e.attributes || {};
  const sol = todos.find((x) => x.entity_id === 'sun.sun');
  return {
    condicao: e.state,
    temperatura: a.temperature,
    umidade: a.humidity ?? null,
    vento: a.wind_speed ?? null,
    unidadeVento: a.wind_speed_unit || 'km/h',
    uv: a.uv_index ?? null,
    nasce: sol?.attributes?.next_rising || null,
    poe: sol?.attributes?.next_setting || null,
    noite: sol ? sol.state === 'below_horizon' : null,
    horas: previsao.horas,
    dias: previsao.dias,
    em: previsao.em || null,
  };
}

// As impressoras 3D (página Impressora 3D): o registro e os aparelhos da central, guardados por 1 minuto (a tela
// pergunta a cada poucos segundos); os valores vêm dos estados, que chegam sozinhos.
let registroGuardado = null; // { em, registro, aparelhos }
export async function impressoras(montar) {
  await conectar();
  if (!registroGuardado || Date.now() - registroGuardado.em > 60e3) {
    const [registro, aparelhos] = await Promise.all([chamar({ type: 'config/entity_registry/list' }), chamar({ type: 'config/device_registry/list' })]);
    registroGuardado = { em: Date.now(), registro, aparelhos: new Map(aparelhos.map((d) => [d.id, d])) };
  }
  return montar(registroGuardado.registro, (id) => (id ? visto(id) : null), (id) => registroGuardado.aparelhos.get(id));
}
// O mesmo, para os robôs aspiradores (robo.mjs).
export const robos = impressoras;
// Um serviço da central num alvo (os pedidos do robô, já conferidos em robo.mjs).
export async function servico(dom, nome, alvo, dados) {
  await conectar();
  await chamar({ type: 'call_service', domain: dom, service: nome, target: { entity_id: alvo }, ...(dados ? { service_data: dados } : {}) });
}
// Uma foto da câmera (a da Bambu A1 manda só fotos): a central assina o caminho por 30 s e a foto vem por ele, sem
// passar o acesso adiante. Devolve "data:image/jpeg;base64,...".
export async function fotoDaCamera(entityId) {
  await conectar();
  if (!/^camera\.[a-z0-9_]+$/.test(String(entityId))) throw new Error(t('Câmera desconhecida.'));
  const { path: caminho } = await chamar({ type: 'auth/sign_path', path: `/api/camera_proxy/${entityId}`, expires: 30 });
  const r = await fetch(lerConfig().haUrl + caminho, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(t('a câmera respondeu {status}', { status: r.status }));
  const tipo = r.headers.get('content-type') || 'image/jpeg';
  return `data:${tipo.split(';')[0]};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
}

// O logbook da central (página Histórico): as entradas dos últimos `dias` e, para escrever as frases, o nome e a
// device_class de cada entidade (o logbook pelo WebSocket não manda o nome das mudanças de estado).
export async function logbook(dias) {
  await conectar();
  const fim = new Date();
  const entradas = await chamar({ type: 'logbook/get_events', start_time: new Date(fim.getTime() - dias * 864e5).toISOString(), end_time: fim.toISOString() }, 120000);
  const info = (id) => {
    const s = estados.get(id);
    return { nome: s?.attributes?.friendly_name, classe: s?.attributes?.device_class };
  };
  return { entradas: Array.isArray(entradas) ? entradas : [], info };
}

// Onde a casa fica (para a previsão de 30 dias): a localização e o fuso que a central conhece.
export async function lugarDaCasa() {
  await conectar();
  const c = await chamar({ type: 'get_config' });
  return { latitude: c.latitude, longitude: c.longitude, fuso: c.time_zone };
}

// Toque num aparelho: o comando certo para cada tipo.
export const comodoDoAparelho = (entityId) => comodoDe.get(entityId) || '';
// A entidade de uma impressora responde pela permissão do aparelho (o sensor de status); as outras, por si.
export const aparelhoDaEntidade = (entityId) => vigiaDe.get(entityId) || entityId;

// quer: true liga, false desliga (o que a tela pediu); sem ele, inverte.
// Um pedido qualquer pelo WebSocket da central (catálogo e textos das integrações: fluxos.mjs).
export async function naCentral(msg, prazo = 30000) {
  await conectar();
  return chamar(msg, prazo);
}

// Um evento na central (a presença do Mac manda o solar_presenca, como a assistente).
// Onde está a Pessoa de cada morador (person.*): o id dela no cadastro e o entity_id levam ao estado ('home', ...).
export function pessoas() {
  return [...estados.values()].filter((e) => e.entity_id.startsWith('person.')).map((e) => ({ entidade: e.entity_id, id: e.attributes?.id || '', estado: e.state }));
}
// Um pedido qualquer à central pela conexão viva (person/list, por exemplo).
export async function pedir(msg) {
  await conectar();
  return chamar(msg);
}
// Um script da central que devolve resposta (script.solar_responder): { ok, ... }.
export async function chamarScript(nome, variaveis) {
  await conectar();
  const r = await chamar({ type: 'call_service', domain: 'script', service: nome, service_data: variaveis, return_response: true }, 30000);
  return r?.response || {};
}
export async function dispararEvento(tipo, dados) {
  await conectar();
  await chamar({ type: 'fire_event', event_type: tipo, event_data: dados });
}

export async function comando(entityId, quer) {
  await conectar();
  const dom = dominio(entityId);
  const estado = estados.get(entityId)?.state;
  const servico =
    LIGA_DESLIGA.includes(dom) ? (quer === true ? 'turn_on' : quer === false ? 'turn_off' : 'toggle')
    : ['scene', 'script'].includes(dom) ? 'turn_on'
    : dom === 'cover' ? 'toggle'
    : dom === 'lock' ? (estado === 'locked' ? 'unlock' : 'lock')
    : dom === 'media_player' ? 'media_play_pause'
    : dom === 'vacuum' ? (estado === 'cleaning' ? 'return_to_base' : 'start')
    : dom === 'climate' ? (estado === 'off' ? 'turn_on' : 'turn_off')
    : dom === 'button' ? 'press'
    : null;
  if (!servico) throw new Error(t('Este aparelho só mostra informação.'));
  if (dom === 'lock' && soNaPorta().has(entityId)) throw new Error(t('Esta fechadura só abre na própria porta.'));
  await chamar({ type: 'call_service', domain: dom, service: servico, target: { entity_id: entityId } });
  if (dom !== 'lock') return;
  // A fechadura confirma mudando de estado; sem isso em 20 s, ela não obedece à distância.
  for (let instante = 0; instante < 40; instante++) {
    await new Promise((r) => setTimeout(r, 500));
    if (estados.get(entityId)?.state !== estado) return;
  }
  salvarConfig({ soNaPorta: [...soNaPorta(), entityId] });
  repassar(estados.get(entityId));
  throw new Error(t('A fechadura recebeu o pedido, mas não respondeu. Algumas fechaduras só abrem à distância quando alguém pede na própria porta; o Solar passa a mostrar esta só para ver.'));
}
