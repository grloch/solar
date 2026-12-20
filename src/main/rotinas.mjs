// Rotinas da casa: os blueprints do pacote (pasta solar/ da central) viram automações e scripts,
// configurados pela tela Rotinas do Solar, sem a interface do HA. Uma rotina de cada blueprint, com
// o id "solar_<arquivo>" (ex.: solar_saida_apagar_luzes), gravada pela API de configuração da central
// (que valida os campos e recarrega sozinha).
import { comWebSocket } from './ha.mjs';
import { api } from './integracoes.mjs';

const PASTA = 'solar/';
const DOMINIOS = ['automation', 'script'];
const idDe = (caminho) => 'solar_' + caminho.slice(PASTA.length).replace(/\.yaml$/, '').replace(/[^a-z0-9_]/gi, '_');
const nomeDe = (b) => {
  const n = String(b.metadata?.name || '').replace(/^Solar:\s*/i, '');
  return n.charAt(0).toUpperCase() + n.slice(1);
};
// Aparelhos que as telas oferecem nos campos (os internos da central ficam de fora).
const FORA = ['sun', 'zone', 'update', 'event', 'conversation', 'tts', 'stt', 'wake_word', 'todo', 'weather', 'automation', 'script', 'image', 'button', 'group'];

async function configDe(url, token, dominio, id) {
  try {
    return await api(url, token, `config/${dominio}/config/${id}`);
  } catch (e) {
    if (e.status === 404 || e.status === 400) return null; // ainda não configurada
    throw e;
  }
}

export async function lerRotinas(url, token, ocultas = []) {
  const { blueprints, estados } = await comWebSocket(url, token, async (ws) => ({
    estados: await ws({ type: 'get_states' }),
    blueprints: Object.fromEntries(await Promise.all(DOMINIOS.map(async (d) => [d, await ws({ type: 'blueprint/list', domain: d })]))),
  }));
  const rotinas = [];
  for (const dominio of DOMINIOS) {
    for (const [caminho, b] of Object.entries(blueprints[dominio] || {})) {
      if (!caminho.startsWith(PASTA) || b.error) continue;
      const id = idDe(caminho);
      const config = await configDe(url, token, dominio, id);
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
        campos: b.metadata?.input || {},
        valores: config?.use_blueprint?.input || null,
        configurada: !!config,
        entidade: entidade?.entity_id || '',
        ligada: dominio === 'automation' ? entidade?.state === 'on' : !!config,
      });
    }
  }
  rotinas.sort((a, b) => (a.dominio === b.dominio ? a.nome.localeCompare(b.nome, 'pt-BR') : a.dominio === 'script' ? 1 : -1));
  const opcoes = estados
    .filter((e) => !FORA.includes(e.entity_id.split('.')[0]) && !ocultas.includes(e.entity_id))
    .map((e) => ({ id: e.entity_id, nome: e.attributes?.friendly_name || e.entity_id }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { rotinas, opcoes };
}

// Grava a rotina na central e liga ou desliga. A central confere os campos: o que faltar volta como erro.
export async function salvarRotina(url, token, { dominio, caminho, valores, ligada }) {
  if (!DOMINIOS.includes(dominio) || typeof caminho !== 'string' || !caminho.startsWith(PASTA)) throw new Error('Rotina desconhecida.');
  const lista = await comWebSocket(url, token, (ws) => ws({ type: 'blueprint/list', domain: dominio }));
  const b = lista[caminho];
  if (!b || b.error) throw new Error('Esta rotina não está na central (a casa precisa de atualização?).');
  const id = idDe(caminho);
  const corpo = {
    alias: nomeDe(b),
    description: 'Configurada pelo Solar (aba Rotinas).',
    use_blueprint: { path: caminho, input: valores || {} },
  };
  try {
    await api(url, token, `config/${dominio}/config/${id}`, corpo);
  } catch (e) {
    throw new Error(`A central não aceitou: ${e.message}`);
  }
  if (dominio !== 'automation') return { id };
  // A central recarrega as automações; espera a rotina aparecer para ligar ou desligar.
  for (let t = 0; t < 20; t++) {
    const estados = await api(url, token, 'states');
    const e = estados.find((x) => x.entity_id.startsWith('automation.') && x.attributes?.id === id);
    if (e) {
      await api(url, token, `services/automation/${ligada ? 'turn_on' : 'turn_off'}`, { entity_id: e.entity_id });
      return { id, entidade: e.entity_id };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('A rotina foi gravada, mas a central não a carregou. Veja em Avançado.');
}

// Liga ou desliga sem mexer na configuração.
export async function ligarRotina(url, token, entidade, ligada) {
  if (!/^automation\.[a-z0-9_]+$/.test(entidade)) throw new Error('Rotina desconhecida.');
  await api(url, token, `services/automation/${ligada ? 'turn_on' : 'turn_off'}`, { entity_id: entidade });
}
