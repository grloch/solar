// Rotinas da casa: os blueprints do pacote (pasta solar/ da central) viram automações e scripts,
// configurados pela tela Rotinas do Solar, sem a interface do HA. Uma rotina de cada blueprint, com
// o id "solar_<arquivo>" (ex.: solar_saida_apagar_luzes), gravada pela API de configuração da central
// (que valida os campos e recarrega sozinha).
import { ehBanheiro, ehDoPet, ehPote } from './banheiro.mjs';
import { comWebSocket } from './ha.mjs';
import { api } from './integracoes.mjs';
import { ESPERA_MINIMA, PREFIXO, TODAS_AS_LUZES, acoesDe, estadosDe, montarRotina, usadosPor } from './minhas-rotinas.mjs';
import { t } from './traduzir.mjs';

const PASTA = 'solar/';
const DOMINIOS = ['automation', 'script'];
const idDe = (caminho) => 'solar_' + caminho.slice(PASTA.length).replace(/\.yaml$/, '').replace(/[^a-z0-9_]/gi, '_');
const nomeDe = (b) => {
  const n = String(b.metadata?.name || '').replace(/^Solar:\s*/i, '');
  return n.charAt(0).toUpperCase() + n.slice(1);
};
// Aparelhos que as telas oferecem nos campos (os internos da central ficam de fora).
const FORA = ['sun', 'zone', 'update', 'event', 'conversation', 'tts', 'stt', 'wake_word', 'todo', 'weather', 'automation', 'image', 'button', 'group'];

// Rotina que só aparece na casa que tem o aparelho dela.
const SO_COM = { solar_banheiro_sem_uso: ehBanheiro, solar_pote_sem_servir: ehPote, solar_pote_problema: ehPote };

// O que os campos oferecem: os aparelhos desta casa, com o cômodo. Os que saem das listas (configuração,
// escondidos) vêm marcados com "fora": só aparecem se a rotina já os usa.
function opcoesDaCasa({ estados, registro, aparelhos, areas }, perfis) {
  const reg = new Map(registro.map((r) => [r.entity_id, r]));
  const apa = new Map(aparelhos.map((d) => [d.id, d]));
  const area = new Map(areas.map((a) => [a.area_id, a.name]));
  return estados
    .filter((e) => !FORA.includes(e.entity_id.split('.')[0]) && e.entity_id !== 'script.solar_avisar')
    .map((e) => {
      const r = reg.get(e.entity_id);
      const d = apa.get(r?.device_id);
      const deFechadura = e.entity_id.startsWith('lock.') && !r?.name && (d?.name_by_user || d?.name); // "Porta", não "Porta Operate lock"
      return {
        id: e.entity_id,
        nome: String(r?.name || deFechadura || e.attributes?.friendly_name || e.entity_id).trim(),
        comodo: area.get(r?.area_id || d?.area_id) || '',
        unidade: e.attributes?.unit_of_measurement || '',
        fora: Boolean(r?.hidden_by || r?.entity_category) || ['backup', 'sun'].includes(r?.platform) || r?.unique_id === 'solar_casa_dados' || (ehDoPet(r?.unique_id) && !ehBanheiro(r.unique_id) && !ehPote(r.unique_id)),
        banheiro: ehBanheiro(r?.unique_id),
        pote: ehPote(r?.unique_id),
        acoes: Object.entries(acoesDe(e.entity_id, e.attributes?.device_class)).map(([id, [nome]]) => ({ id, nome })),
        estados: Object.entries(estadosDe(e)).map(([id, nome]) => ({ id, nome })),
      };
    })
    .concat(perfis.filter((p) => estados.some((e) => e.entity_id === p.id)).map((p) => ({ id: p.id, nome: p.nome, perfil: true, comodo: '', unidade: '', fora: p.vazio, acoes: [], estados: [] })))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
// A Visita é um perfil como os outros: escolhe-se na lista de moradores. Os blueprints ainda têm a opção
// "visitas" (rotinas já gravadas usam): a tela não mostra, e a que estava ligada vira o perfil na lista.
const VISITAS = 'group.solar_visitas';
export function semOpcaoVisitas(campos, valores) {
  let tem = false;
  let lista = '';
  const limpar = (c) =>
    Object.fromEntries(
      Object.entries(c || {}).flatMap(([k, d]) => {
        if (k === 'visitas' && d.selector?.boolean !== undefined) return (tem = true), [];
        if (d.input) return [[k, { ...d, input: limpar(d.input) }]];
        if (!lista && d.selector?.entity?.multiple && [].concat(d.selector.entity.filter || []).some((f) => [].concat(f.domain || []).includes('person'))) lista = k;
        return [[k, d]];
      }),
    );
  const novos = limpar(campos);
  if (!tem || !lista || !valores || valores.visitas === false) return { campos: novos, valores };
  return { campos: novos, valores: { ...valores, visitas: false, [lista]: [...new Set([...[].concat(valores[lista] || []), VISITAS])] } };
}
const temOpcaoVisitas = (campos) => Object.entries(campos || {}).some(([k, d]) => (d.input ? temOpcaoVisitas(d.input) : k === 'visitas'));
// Aparelhos escolhidos num blueprint (campos de entidade, também dentro das seções).
const escolhidos = (campos, valores) =>
  Object.entries(campos || {}).flatMap(([k, d]) => (d.input ? escolhidos(d.input, valores) : d.selector?.entity !== undefined ? [].concat(valores?.[k] || []) : []));

async function configDe(url, token, dominio, id) {
  try {
    return await api(url, token, `config/${dominio}/config/${id}`);
  } catch (e) {
    if (e.status === 404 || e.status === 400) return null; // ainda não configurada
    throw e;
  }
}

export async function lerRotinas(url, token, perfis = [], grupoTodos = '') {
  const { blueprints, ...casa } = await comWebSocket(url, token, async (ws) => ({
    estados: await ws({ type: 'get_states' }),
    registro: await ws({ type: 'config/entity_registry/list' }),
    aparelhos: await ws({ type: 'config/device_registry/list' }),
    areas: await ws({ type: 'config/area_registry/list' }),
    blueprints: Object.fromEntries(await Promise.all(DOMINIOS.map(async (d) => [d, await ws({ type: 'blueprint/list', domain: d })]))),
  }));
  const { estados, registro } = casa;
  const existe = new Set(estados.map((e) => e.entity_id));
  const sumiram = (ids) => [...new Set(ids)].filter((x) => !existe.has(x));
  const rotinas = [];
  for (const dominio of DOMINIOS) {
    for (const [caminho, b] of Object.entries(blueprints[dominio] || {})) {
      if (!caminho.startsWith(PASTA) || b.error) continue;
      const id = idDe(caminho);
      const config = await configDe(url, token, dominio, id);
      if (!config && SO_COM[id] && !registro.some((r) => SO_COM[id](r.unique_id) && existe.has(r.entity_id))) continue;
      const entidade =
        dominio === 'automation'
          ? estados.find((e) => e.entity_id.startsWith('automation.') && e.attributes?.id === id)
          : estados.find((e) => e.entity_id === `script.${id}`);
      rotinas.push({
        id,
        dominio,
        caminho,
        nome: nomeDe(b),
        descricao: b.metadata?.description || '',
        ...semOpcaoVisitas(b.metadata?.input || {}, config?.use_blueprint?.input || null),
        configurada: !!config,
        faltam: sumiram(escolhidos(b.metadata?.input, config?.use_blueprint?.input)),
        entidade: entidade?.entity_id || '',
        ligada: dominio === 'automation' ? entidade?.state === 'on' : !!config && !registro.find((r) => r.entity_id === `script.${id}`)?.hidden_by,
      });
    }
  }
  rotinas.sort((a, b) => (a.dominio === b.dominio ? a.nome.localeCompare(b.nome, 'pt-BR') : a.dominio === 'script' ? 1 : -1));
  // As que o administrador montou, primeiro.
  const minhas = [];
  for (const e of estados) {
    const id = String(e.attributes?.id || '');
    if (!e.entity_id.startsWith('automation.') || !id.startsWith(PREFIXO)) continue;
    const definicao = (await configDe(url, token, 'automation', id))?.variables?.solar_rotina;
    if (!definicao) continue;
    minhas.push({ id, dominio: 'automation', minha: definicao, nome: definicao.nome, descricao: '', campos: {}, configurada: true, entidade: e.entity_id, ligada: e.state === 'on', faltam: sumiram(usadosPor(definicao)) });
  }
  minhas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { rotinas: [...minhas, ...rotinas], opcoes: [...opcoesDaCasa(casa, perfis), ...(existe.has(grupoTodos) ? [{ id: grupoTodos, nome: 'Todos', comodo: '', unidade: '', fora: true, acoes: [], estados: [] }] : [])], grupoTodos: existe.has(grupoTodos) ? grupoTodos : '', todasAsLuzes: TODAS_AS_LUZES, esperaMinima: ESPERA_MINIMA, semNoticia: estados.filter((e) => e.entity_id.startsWith('person.') && e.state === 'unknown').map((e) => e.entity_id) };
}

// Cria (sem id) ou altera uma rotina montada na tela.
export async function salvarMinha(url, token, { id, definicao, ligada }) {
  if (id && !ehMinha(id)) throw new Error(t('Rotina desconhecida.'));
  const { estados, registro } = await comWebSocket(url, token, async (ws) => ({ estados: await ws({ type: 'get_states' }), registro: await ws({ type: 'config/entity_registry/list' }) }));
  const corpo = montarRotina(definicao, estados, registro.find((r) => r.unique_id === 'solar_casa_vazia')?.entity_id);
  const novo = id || PREFIXO + Date.now().toString(36);
  await gravar(url, token, 'automation', novo, corpo);
  return { id: novo, entidade: await ligarQuandoCarregar(url, token, novo, ligada) };
}
const ehMinha = (id) => new RegExp(`^${PREFIXO}[a-z0-9]+$`).test(id);

export async function apagarMinha(url, token, id) {
  if (!ehMinha(id)) throw new Error(t('Só dá para apagar as rotinas que você criou.'));
  await api(url, token, `config/automation/config/${id}`, undefined, 'DELETE');
}

async function gravar(url, token, dominio, id, corpo) {
  try {
    await api(url, token, `config/${dominio}/config/${id}`, corpo);
  } catch (e) {
    throw new Error(t('A central não aceitou: {erro}', { erro: e.message }));
  }
}

// Grava a rotina na central e liga ou desliga. A central confere os campos: o que faltar volta como erro.
export function esperaSaudavel(valores) {
  const e = valores?.espera;
  if (!e) return valores || {};
  const minutos = (Number(e.hours) || 0) * 60 + (Number(e.minutes) || 0) + (Number(e.seconds) || 0) / 60;
  return minutos >= ESPERA_MINIMA ? valores : { ...valores, espera: { minutes: ESPERA_MINIMA } };
}

export async function salvarRotina(url, token, { dominio, caminho, valores, ligada }) {
  if (!DOMINIOS.includes(dominio) || typeof caminho !== 'string' || !caminho.startsWith(PASTA)) throw new Error(t('Rotina desconhecida.'));
  const lista = await comWebSocket(url, token, (ws) => ws({ type: 'blueprint/list', domain: dominio }));
  const b = lista[caminho];
  if (!b || b.error) throw new Error(t('Esta rotina não está na central (a casa precisa de atualização?).'));
  const id = idDe(caminho);
  const corpo = {
    alias: nomeDe(b),
    description: 'Configurada pelo Solar (aba Rotinas).',
    use_blueprint: { path: caminho, input: { ...esperaSaudavel(valores), ...(temOpcaoVisitas(b.metadata?.input) ? { visitas: false } : {}) } },
  };
  await gravar(url, token, dominio, id, corpo);
  return dominio === 'automation' ? { id, entidade: await ligarQuandoCarregar(url, token, id, ligada) } : { id, entidade: `script.${id}` };
}

async function ligarQuandoCarregar(url, token, id, ligada) {
  // A central recarrega as automações; espera a rotina aparecer para ligar ou desligar.
  for (let instante = 0; instante < 20; instante++) {
    const estados = await api(url, token, 'states');
    const e = estados.find((x) => x.entity_id.startsWith('automation.') && x.attributes?.id === id);
    if (e) {
      await api(url, token, `services/automation/${ligada ? 'turn_on' : 'turn_off'}`, { entity_id: e.entity_id });
      return e.entity_id;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(t('A rotina foi gravada, mas a central não a carregou. Veja em Avançado.'));
}

// Liga ou desliga sem mexer na configuração. A que a pessoa aciona (script) entra ou sai de Dispositivos.
export async function ligarRotina(url, token, entidade, ligada) {
  if (/^script\.solar_[a-z0-9_]+$/.test(entidade)) {
    await comWebSocket(url, token, (ws) => ws({ type: 'config/entity_registry/update', entity_id: entidade, hidden_by: ligada ? null : 'user' }));
    return;
  }
  if (!/^automation\.[a-z0-9_]+$/.test(entidade)) throw new Error(t('Rotina desconhecida.'));
  await api(url, token, `services/automation/${ligada ? 'turn_on' : 'turn_off'}`, { entity_id: entidade });
}
