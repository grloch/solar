// Outras integrações: qualquer uma da central que tenha assistente de configuração (config flow), feita pelo Solar.
// A central diz o passo (um formulário, um menu, um login no site da marca, uma espera); o Solar traduz para a tela
// com os textos da própria central em português (frontend/get_translations) e manda as respostas de volta.
// Tuya e Bambu Lab têm caminho próprio (integracoes.mjs) e ficam fora daqui.
import { api } from './integracoes.mjs';
import { t, nt, idiomaAgora } from './traduzir.mjs';

// As que o Solar cuida por conta própria, e a Tuya oficial (briga com a Xtend Tuya pelos mesmos aparelhos).
export const PROPRIAS = new Set(['xtend_tuya', 'bambu_lab', 'tuya', 'xiaomi_home']);
// De onde vieram as conexões que não são da pessoa: do sistema, da instalação, de importação, ignoradas.
const DA_CENTRAL = new Set(['system', 'onboarding', 'import', 'ignore']);
// De onde vêm as achadas na rede (a central abre o assistente sozinha e espera alguém confirmar).
const ACHADAS = new Set(['zeroconf', 'dhcp', 'ssdp', 'homekit', 'bluetooth', 'usb', 'mqtt', 'discovery', 'hassio', 'integration_discovery']);

// O catálogo (integration/descriptions): marcas viram as integrações delas; só as com assistente, sem as virtuais
// (apelidos de outra), as de hardware e as que o Solar cuida. [{ dominio, nome, marca }], por nome.
export function catalogo(descricoes) {
  const r = new Map();
  const juntar = (dominio, d, marca = '') => {
    if (!d?.config_flow || ['virtual', 'hardware', 'system'].includes(d.integration_type) || PROPRIAS.has(dominio) || r.has(dominio)) return;
    const nome = String(d.name || marca || dominio).trim();
    r.set(dominio, { dominio, nome, marca: marca && marca !== nome ? marca : '' });
  };
  for (const parte of [descricoes?.core?.integration, descricoes?.custom?.integration]) {
    for (const [chave, d] of Object.entries(parte || {})) {
      if (d?.integrations) for (const [dom, sub] of Object.entries(d.integrations)) juntar(dom, sub, d.name);
      else juntar(chave, d);
    }
  }
  return [...r.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
// As conexões que a pessoa fez (as da central e as do Solar ficam fora): [{ id, nome, dominio, estado }].
export const conexoes = (entradas, nomes = {}) =>
  (entradas || [])
    .filter((e) => !PROPRIAS.has(e.domain) && !DA_CENTRAL.has(e.source) && !e.disabled_by)
    .map((e) => ({ id: e.entry_id, nome: e.title || nomes[e.domain] || e.domain, dominio: e.domain, integracao: nomes[e.domain] || e.domain, estado: e.state }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
// Os assistentes que a central abriu sozinha por achar um aparelho na rede (config_entries/flow/progress).
export const achadas = (fluxos, nomes = {}) =>
  (fluxos || [])
    .filter((f) => ACHADAS.has(f.context?.source) && !PROPRIAS.has(f.handler))
    .map((f) => ({ fluxo: f.flow_id, dominio: f.handler, nome: f.context?.title_placeholders?.name || nomes[f.handler] || f.handler, integracao: nomes[f.handler] || f.handler }));

// Os motivos comuns de parada e de erro que a central às vezes não traduz.
const MOTIVOS = {
  missing_credentials: nt('essa integração entra pela conta da marca e precisa de uma credencial de aplicativo cadastrada na central; o Solar ainda não cadastra isso'),
  missing_configuration: nt('essa integração precisa de uma configuração que ainda não existe na central'),
  already_configured: nt('isso já está conectado'),
  already_in_progress: nt('já há uma conexão dessa em andamento'),
  single_instance_allowed: nt('essa integração só pode ser conectada uma vez, e já está'),
  no_devices_found: nt('nenhum aparelho foi encontrado na rede'),
  cannot_connect: nt('não deu para conectar'),
  invalid_auth: nt('a conta ou a senha não foram aceitas'),
  unknown: nt('aconteceu um erro inesperado'),
  reauth_successful: nt('a conta foi conectada de novo'),
  oauth_error: nt('o site da marca devolveu um erro no login'),
  oauth_timeout: nt('o login no site da marca demorou demais'),
  user_rejected_authorize: nt('o acesso não foi autorizado no site da marca'),
  not_supported: nt('esse aparelho não é compatível'),
};
// Troca {chave} pelo valor (description_placeholders da central) e tira o HTML que algumas mandam (links do login).
const preencher = (item, p = {}) =>
  String(item || '')
    .replace(/\{(\w+)\}/g, (m, k) => (p[k] !== undefined && p[k] !== null ? String(p[k]) : m))
    .replace(/<[^>]+>/g, '')
    .replace(/^#{1,6}\s*/gm, '') // títulos em Markdown
    .replace(/\r/g, '');
// O link de login que algumas integrações põem no texto de um passo de espera (a Xiaomi: {link_left}).
const linkNoTexto = (p = {}) => Object.values(p).map((v) => String(v ?? '').match(/href="(https:\/\/[^"]+)"/)?.[1]).find(Boolean) || '';
// Um campo do formulário da central, no jeito da tela. secao: o grupo recolhível onde ele mora (sections).
function campo(f, txt, base, secao = '') {
  const pre = secao ? `${base}sections.${secao}.` : base;
  const rot = txt(`${pre}data.${f.name}`) || f.name.replace(/_/g, ' ');
  const ajuda = txt(`${pre}data_description.${f.name}`);
  const sel = f.selector || {};
  const [tipoSel] = Object.keys(sel);
  const conf = sel[tipoSel] || {};
  const c = { nome: f.name, secao, rotulo: rot, ajuda, obrigatorio: Boolean(f.required), padrao: f.default ?? f.description?.suggested_value, tipo: 'texto' };
  const opcoesDe = (lista, prefixo) =>
    (lista || []).map((o) => {
      const valor = Array.isArray(o) ? o[0] : typeof o === 'object' ? o.value : o;
      const rotulo = Array.isArray(o) ? o[1] : typeof o === 'object' ? o.label : o;
      return { valor: String(valor), rotulo: (prefixo && txt(`${prefixo}.options.${valor}`)) || String(rotulo ?? valor) };
    });
  if (tipoSel === 'boolean' || f.type === 'boolean') c.tipo = 'booleano';
  else if (tipoSel === 'number' || f.type === 'integer' || f.type === 'float') Object.assign(c, { tipo: 'numero', min: conf.min ?? f.valueMin, max: conf.max ?? f.valueMax, passo: conf.step === 'any' ? 'any' : conf.step ?? (f.type === 'integer' ? 1 : 'any') });
  else if (tipoSel === 'select') Object.assign(c, { tipo: conf.multiple ? 'varios' : 'escolha', opcoes: opcoesDe(conf.options, conf.translation_key && `component.${base.split('.')[1]}.selector.${conf.translation_key}`) });
  else if (f.type === 'select') Object.assign(c, { tipo: 'escolha', opcoes: opcoesDe(Array.isArray(f.options) ? f.options : Object.entries(f.options || {})) });
  else if (f.type === 'multi_select') Object.assign(c, { tipo: 'varios', opcoes: opcoesDe(Array.isArray(f.options) ? f.options : Object.entries(f.options || {})) });
  else if (f.type === 'constant') Object.assign(c, { tipo: 'fixo', padrao: f.value });
  else if (tipoSel === 'text' && conf.multiline) c.tipo = 'textolongo';
  else if ((tipoSel === 'text' && conf.type === 'password') || /password|senha|token|secret|api_key/i.test(f.name)) c.tipo = 'senha';
  return c;
}
// O passo da central (resposta do fluxo) no jeito da tela. txt(chave): o texto em português (ou '').
export function passoParaTela(r, txt = () => '') {
  const dom = r.handler;
  const base = `component.${dom}.config.step.${r.step_id}.`;
  const p = r.description_placeholders || {};
  const item = (k) => preencher(txt(k), p);
  const erro = (k) => item(`component.${dom}.config.error.${k}`) || item(`component.${dom}.config.abort.${k}`) || (MOTIVOS[k] && t(MOTIVOS[k]))?.replace(/^./, (c) => c.toUpperCase()) || k.replace(/_/g, ' ');
  const comum = { fluxo: r.flow_id, dominio: dom, passo: r.step_id || '', titulo: item(`${base}title`), descricao: item(`${base}description`) };
  if (r.type === 'form') {
    const campos = [];
    for (const f of r.data_schema || []) {
      if (f.type === 'expandable') {
        const rotulo = item(`${base}sections.${f.name}.name`) || f.name.replace(/_/g, ' ');
        for (const s of f.schema || []) campos.push({ ...campo(s, item, base, f.name), secaoRotulo: rotulo });
      } else campos.push(campo(f, item, base));
    }
    const erros = Object.fromEntries(Object.entries(r.errors || {}).map(([k, v]) => [k, erro(v)]));
    const tela = { ...comum, tipo: 'formulario', campos, erros };
    return dom === 'xiaomi_home' ? ajustarXiaomi(tela) : tela;
  }
  if (r.type === 'menu') {
    const opcoes = Array.isArray(r.menu_options) ? r.menu_options.map((o) => [o, '']) : Object.entries(r.menu_options || {});
    return { ...comum, tipo: 'menu', opcoes: opcoes.map(([id, rot]) => ({ id, rotulo: item(`${base}menu_options.${id}`) || rot || id.replace(/_/g, ' ') })) };
  }
  if (r.type === 'external') return { ...comum, tipo: 'externo', url: r.url };
  if (r.type === 'external_done') return { ...comum, tipo: 'externo-feito' };
  if (r.type === 'progress') {
    const descricao = item(`component.${dom}.config.progress.${r.progress_action}`) || comum.descricao;
    const url = linkNoTexto(p);
    // Espera com link de login: é um login no site da marca (a central espera a volta do navegador).
    // voltaFixa: a marca devolve o navegador para http://homeassistant.local:8123 (a Xiaomi só aceita esse endereço).
    return url ? { ...comum, tipo: 'externo', url, voltaFixa: dom === 'xiaomi_home', descricao } : { ...comum, tipo: 'esperando', descricao };
  }
  if (r.type === 'progress_done') return { ...comum, tipo: 'esperando-feito' };
  if (r.type === 'create_entry') return { ...comum, tipo: 'pronto', nome: r.title || '' };
  if (r.type === 'abort') return { ...comum, tipo: 'parou', mensagem: `${erro(r.reason).replace(/\.$/, '')}.` };
  return { ...comum, tipo: 'parou', mensagem: t('A central respondeu algo que o Solar não conhece ({type}).', { type: r.type }) };
}
// Xiaomi (regras do mordomo): a região é a mesma do app (o Brasil não está na lista: Singapura ou EUA); o idioma, o
// português do Brasil; o endereço de volta do login é fixo (o Solar acerta na janela dele) e a "detecção de rede" fica
// desligada.
const REGIOES_XIAOMI = { cn: 'China continental', de: 'Europa', i2: 'Índia', ru: 'Rússia', sg: 'Singapura', us: 'Estados Unidos' };
function ajustarXiaomi(tela) {
  for (const c of tela.campos) {
    if (c.nome === 'cloud_server') c.opcoes = c.opcoes?.map((o) => ({ ...o, rotulo: REGIOES_XIAOMI[o.valor] || o.rotulo }));
    if (c.nome === 'cloud_server') Object.assign(c, { padrao: !c.padrao || c.padrao === 'cn' ? 'sg' : c.padrao, ajuda: t('A mesma região do app Xiaomi Home (Mi Home). Contas do Brasil costumam ficar em Singapura ou nos Estados Unidos; se a lista de aparelhos vier vazia, conecte de novo com a outra.') });
    if (c.nome === 'integration_language' && c.opcoes?.some((o) => o.valor === 'pt-BR')) c.padrao = 'pt-BR';
    if (c.nome === 'oauth_redirect_url') c.tipo = 'fixo';
    if (c.nome === 'network_detect_config') Object.assign(c, { tipo: 'fixo', padrao: false });
  }
  return tela;
}

// As respostas da tela para a central: grupos (sections) viram objetos, vazio opcional sai, número vira número.
export function respostas(campos, valores = {}) {
  const r = {};
  for (const c of campos || []) {
    let v = valores[c.secao ? `${c.secao}.${c.nome}` : c.nome];
    if (c.tipo === 'fixo') v = c.padrao;
    if (c.tipo === 'booleano') v = Boolean(v);
    else if (c.tipo === 'numero') v = v === '' || v === undefined || v === null ? undefined : Number(v);
    else if (c.tipo === 'varios') v = Array.isArray(v) ? v : [];
    else if (v === '' || v === undefined || v === null) v = undefined;
    if (v === undefined) continue;
    if (c.secao) (r[c.secao] ||= {})[c.nome] = v;
    else r[c.nome] = v;
  }
  return r;
}

// ---------- Falar com a central ----------
// central(msg): pedido pelo WebSocket da central (central.mjs). url e token: o acesso do administrador.
export async function lerCatalogo(central) {
  return catalogo(await central({ type: 'integration/descriptions' }));
}
// Os textos do assistente dessa integração, no idioma de quem pediu (as traduções da própria central).
export async function textos(central, dominio) {
  const lido = {};
  for (const categoria of ['config', 'selector']) {
    const r = await central({ type: 'frontend/get_translations', language: { pt: 'pt-BR', en: 'en', es: 'es' }[idiomaAgora()], category: categoria, integration: [dominio] }).catch(() => null);
    Object.assign(lido, r?.resources || {});
  }
  return (k) => lido[k] || '';
}
export async function comecar(url, token, dominio) {
  return api(url, token, 'config/config_entries/flow', { handler: dominio, show_advanced_options: false });
}
export const continuar = (url, token, fluxo, dados) => api(url, token, `config/config_entries/flow/${encodeURIComponent(fluxo)}`, dados || {});
export const ver = (url, token, fluxo) => api(url, token, `config/config_entries/flow/${encodeURIComponent(fluxo)}`);

// O endereço da volta do login que o navegador não abriu (http://homeassistant.local:8123/api/webhook/<id>?code=...):
// devolve só o caminho, para o Solar entregar à central; qualquer outro endereço dá null.
export function caminhoDaVolta(endereco) {
  const m = String(endereco || '').trim().match(/^https?:\/\/homeassistant(?:\.local)?(?::\d+)?(\/api\/webhook\/[\w-]+\?[^\s#]+)(#.*)?$/);
  return m ? m[1] : null;
}
