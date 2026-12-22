// Integrações: o Solar liga os aparelhos de cada marca à central sem a pessoa abrir o Home Assistant.
// Instala o componente extra da marca (quando o HA não traz) e conduz o fluxo de configuração dele pela
// API REST da central (/api/config/config_entries/flow), mostrando na tela do Solar só o que a pessoa
// precisa fazer (ex.: ler um QR code com o app). As chaves da casa (Chaves) entram sozinhas.
import QRCode from 'qrcode';
import { rodar, aspas } from './executor.mjs';
import { comWebSocket } from './ha.mjs';
import { t, nt } from './traduzir.mjs';

// Componentes de fora do HA, com versão fixa (testada). Vão para homeassistant/custom_components.
const COMPONENTES = {
  xtend_tuya: { versao: 'v4.5.5', url: 'https://github.com/azerty9971/xtend_tuya/archive/refs/tags/v4.5.5.tar.gz' },
  bambu_lab: { versao: 'v3.0.1', url: 'https://github.com/greghesp/ha-bambulab/archive/refs/tags/v3.0.1.tar.gz' },
  xiaomi_home: { versao: 'v0.5.0', url: 'https://github.com/XiaoMi/ha_xiaomi_home/archive/refs/tags/v0.5.0.tar.gz' },
};

// Instala (ou atualiza) o componente na pasta da casa. Devolve true quando mudou algo (a central
// precisa reiniciar para carregar). Os arquivos do HA são do root: quem grava é um contêiner.
export async function garantirComponente(destino, nome, log) {
  const c = COMPONENTES[nome];
  const marca = `$HOME/solar/homeassistant/custom_components/${nome}/.solar-versao`;
  const atual = await rodar(destino, `cat "${marca}" 2>/dev/null`);
  if (atual.saida.trim() === c.versao) return false;
  log?.(`Instalando o componente ${nome} ${c.versao}...\n`);
  const script = [
    'set -e',
    'cd /tmp',
    `wget -qO c.tgz ${aspas(c.url)}`,
    'tar xzf c.tgz',
    `rm -rf /c/custom_components/${nome}`,
    'mkdir -p /c/custom_components',
    `cp -r */custom_components/${nome} /c/custom_components/`,
    `echo ${c.versao} > /c/custom_components/${nome}/.solar-versao`,
  ].join(' && ');
  const r = await rodar(destino, `docker run --rm -v "$HOME/solar/homeassistant":/c alpine sh -c ${aspas(script)}`, { tempo: 300000 });
  if (r.codigo !== 0) throw new Error(t('Não consegui baixar o componente {nome}: {slice}', { nome, slice: (r.erro || r.saida).slice(-300) }));
  return true;
}

// Chamada à API da central com o acesso do administrador.
export async function api(url, token, caminho, corpo, metodo) {
  const r = await fetch(`${url}/api/${caminho}`, {
    method: metodo || (corpo ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const texto = await r.text();
  let j = null;
  try {
    j = JSON.parse(texto);
  } catch {}
  if (!r.ok) throw Object.assign(new Error(j?.message || t('A central respondeu {status}.', { status: r.status })), { status: r.status });
  return j;
}

export const entradas = (url, token, dominio) => api(url, token, `config/config_entries/entry?domain=${dominio}`);
// Recarrega as contas da marca: a Tuya só manda o nome de alguns aparelhos (fechadura, câmeras) na
// segunda carga, e o identificador pelo nome depende disso.
export async function recarregarEntradas(url, token, dominio) {
  for (const e of await entradas(url, token, dominio)) await api(url, token, `config/config_entries/entry/${e.entry_id}/reload`, {});
}
// A central ligou antes da internet (o computador acabou de ligar, a rede do WSL ainda subindo): a conta que falhou
// ao carregar (setup_error) não tenta de novo sozinha, e os aparelhos dela somem. Recarrega as que falharam;
// devolve quantas ainda estão com erro (para tentar de novo mais tarde).
export async function reanimarEntradas(url, token) {
  const todas = await api(url, token, 'config/config_entries/entry');
  const caidas = (Array.isArray(todas) ? todas : []).filter((e) => e.state === 'setup_error' && !e.disabled_by);
  for (const e of caidas) await api(url, token, `config/config_entries/entry/${e.entry_id}/reload`, {}).catch(() => {});
  return caidas.length;
}
// Desconectar: tira a integração da central (os aparelhos dela somem; nada muda no app da marca).
export const removerEntrada = (url, token, id) => api(url, token, `config/config_entries/entry/${encodeURIComponent(id)}`, null, 'DELETE');

// ---------- Procurar mudanças: o que entrou, mudou de nome ou saiu ----------
// Foto do que cada conta traz: { conta: { aparelho: { nome, cena } } }. A chave é o id do aparelho na marca
// (o da central muda quando ela recria o registro).
export function montarFoto(contas, entidades, aparelhos, estados, dominio) {
  const estadoDe = new Map(estados.map((e) => [e.entity_id, e]));
  const foto = {};
  for (const conta of contas) {
    const daConta = (foto[conta.entry_id] = {});
    for (const a of aparelhos) {
      const suas = entidades.filter((e) => e.config_entry_id === conta.entry_id && e.device_id === a.id);
      if (!suas.length) continue;
      // "restored": a central lembra da entidade, mas a marca não a manda mais. Aparelho só desligado não é isso.
      const ativas = suas.filter((e) => !e.disabled_by);
      if (ativas.length && ativas.every((e) => !estadoDe.has(e.entity_id) || estadoDe.get(e.entity_id).attributes?.restored)) continue;
      const chave = (a.identifiers || []).find((i) => i[0] === dominio)?.[1] || a.id;
      daConta[chave] = { nome: a.name || 'Sem nome', cena: suas.every((e) => e.entity_id.startsWith('scene.')) };
    }
  }
  return foto;
}
export function compararFotos(antes, agora) {
  const r = { novos: [], mudados: [], sairam: [] };
  for (const [conta, itens] of Object.entries(agora)) {
    const velhos = antes[conta] || {};
    for (const [k, i] of Object.entries(itens)) {
      if (!velhos[k]) r.novos.push(i);
      else if (velhos[k].nome !== i.nome) r.mudados.push({ ...i, antes: velhos[k].nome });
    }
    for (const [k, i] of Object.entries(velhos)) if (!itens[k]) r.sairam.push(i);
  }
  for (const l of Object.values(r)) l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return r;
}
export const fotografar = (url, token, dominio) =>
  comWebSocket(url, token, async (ws) => {
    const [contas, entidades, aparelhos, estados] = await Promise.all([
      ws({ type: 'config_entries/get', domain: dominio }),
      ws({ type: 'config/entity_registry/list' }),
      ws({ type: 'config/device_registry/list' }),
      ws({ type: 'get_states' }),
    ]);
    return montarFoto(contas, entidades, aparelhos, estados, dominio);
  });

// Relê as contas na marca e compara com a última busca (vista) ou, conta ainda sem busca, com agora há pouco.
export async function procurarMudancas(url, token, dominio, vista = {}) {
  const antes = { ...(await fotografar(url, token, dominio)), ...vista };
  await recarregarEntradas(url, token, dominio);
  // Os aparelhos entram aos poucos depois da carga: espera a lista parar de mudar.
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  await espera(5000);
  let foto = await fotografar(url, token, dominio);
  for (let i = 0; i < 8; i++) {
    await espera(4000);
    const nova = await fotografar(url, token, dominio);
    const parou = JSON.stringify(nova) === JSON.stringify(foto);
    foto = nova;
    if (parou) break;
  }
  // Conta que não carregou pareceria vazia, como se tudo tivesse saído.
  if ((await entradas(url, token, dominio)).some((e) => e.state !== 'loaded')) throw new Error(t('A Tuya não respondeu agora. Tente de novo em alguns minutos.'));
  return { foto, ...compararFotos(antes, foto) };
}

// ---------- Tuya (Xtend Tuya) ----------
// Passos: código de usuário (do app Smart Life) -> QR code lido pelo app -> chaves da nuvem (Chaves).
// Sem as chaves da nuvem, conecta só com o app (no_openapi); com elas, libera os recursos extras.

const PAISES = { 'America/Sao_Paulo': 'Brazil', 'America/Bahia': 'Brazil', 'America/Fortaleza': 'Brazil', 'America/Recife': 'Brazil', 'America/Manaus': 'Brazil', 'America/Belem': 'Brazil', 'America/Cuiaba': 'Brazil', 'America/Campo_Grande': 'Brazil', 'America/Porto_Velho': 'Brazil', 'America/Boa_Vista': 'Brazil', 'America/Rio_Branco': 'Brazil', 'America/Maceio': 'Brazil', 'America/Araguaina': 'Brazil', 'America/Santarem': 'Brazil', 'America/Noronha': 'Brazil', 'Europe/Lisbon': 'Portugal' };

const mensagemTuya = (r) => r?.description_placeholders?.msg || r?.description_placeholders?.message || '';

// O QR code do passo "scan" e o token dentro dele (tuyaSmart--qrLogin?token=...), que serve para perguntar
// à Tuya se o app já leu.
const tokens = new Map(); // fluxo -> { token, codigo }
async function qrDoPasso(r, fluxo, codigo) {
  const campo = (r.data_schema || []).find((c) => c.name === 'QR');
  const dados = campo?.selector?.qr_code?.data;
  if (!dados) throw new Error(t('A central não mandou o QR code.'));
  const token = new URLSearchParams(dados.split('?')[1] || '').get('token');
  if (token) tokens.set(fluxo, { token, codigo: codigo ?? tokens.get(fluxo)?.codigo });
  return QRCode.toDataURL(dados, { width: 320, margin: 2, errorCorrectionLevel: 'Q' });
}

// O app já leu o QR code e confirmou? Pergunta direto à Tuya (a mesma consulta que a central faz ao
// concluir), sem mexer no fluxo: apertar o passo da central sem o app ter lido troca o QR code.
const TUYA_LOGIN = 'https://apigw.iotbing.com/v1.0/m/life/home-assistant/qrcode/tokens';
const TUYA_CLIENTE = 'HA_3y9q4ak7g4ephrvke'; // o cadastro da integração na Tuya (o app mostra "Home Assistant")
export async function tuyaLido(fluxo) {
  const item = tokens.get(fluxo);
  if (!item?.token || !item.codigo) return false;
  const r = await fetch(`${TUYA_LOGIN}/${encodeURIComponent(item.token)}?clientid=${TUYA_CLIENTE}&usercode=${encodeURIComponent(item.codigo)}`, {
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  const j = await r?.json().catch(() => null);
  return !!j?.success;
}

export async function tuyaComecar(url, token) {
  const r = await api(url, token, 'config/config_entries/flow', { handler: 'xtend_tuya', show_advanced_options: false });
  if (r.type === 'abort') throw Object.assign(new Error(r.reason === 'already_configured' ? t('A Tuya já está conectada.') : t('A central não começou a conexão ({reason}).', { reason: r.reason })), { jaConectada: r.reason === 'already_configured' });
  if (r.step_id !== 'user') throw new Error(t('Passo inesperado da central: {v}.', { v: r.step_id || r.type }));
  return { fluxo: r.flow_id };
}

export async function tuyaCodigo(url, token, fluxo, codigo) {
  const r = await api(url, token, `config/config_entries/flow/${fluxo}`, { user_code: String(codigo || '').trim() });
  if (r.step_id === 'scan') return { ok: true, qr: await qrDoPasso(r, fluxo, String(codigo || '').trim()) };
  return { ok: false, mensagem: mensagemTuya(r) ? t('A Tuya não aceitou o código ({motivo}). Confira o código de usuário no app.', { motivo: mensagemTuya(r) }) : t('A Tuya não aceitou o código. Confira o código de usuário no app.') };
}

// Depois de ler o QR code no app. env: as chaves da casa (TUYA_*), tz: o fuso da casa.
export async function tuyaConfirmar(url, token, fluxo, env, tz) {
  let r = await api(url, token, `config/config_entries/flow/${fluxo}`, {});
  if (r.step_id === 'scan') return { ok: false, qr: await qrDoPasso(r, fluxo), mensagem: t('O app ainda não confirmou. Leia o QR code novo e toque em Confirmar no app.') };
  if (r.step_id !== 'configure_api') return fim(r);
  const comChaves = !!(env.TUYA_ACCESS_ID && env.TUYA_ACCESS_SECRET);
  const passo = (semNuvem) => ({
    no_openapi: semNuvem,
    country_code: PAISES[tz] || 'United States',
    endpoint: env.TUYA_ENDPOINT || 'https://openapi.tuyaus.com',
    access_id: semNuvem ? '' : env.TUYA_ACCESS_ID,
    access_secret: semNuvem ? '' : env.TUYA_ACCESS_SECRET,
    username: semNuvem ? '' : env.TUYA_USUARIO || '',
    password: semNuvem ? '' : env.TUYA_SENHA || '',
  });
  r = await api(url, token, `config/config_entries/flow/${fluxo}`, passo(!comChaves));
  // As chaves da nuvem não serviram: conecta só com o app e avisa.
  if (comChaves && r.type === 'form') {
    r = await api(url, token, `config/config_entries/flow/${fluxo}`, passo(true));
    if (r.type === 'create_entry') return { ok: true, aviso: t('Conectado pelo app. As chaves da nuvem (Chaves › Tuya) não funcionaram; confira o Access ID, o Secret e o e-mail e a senha do app.') };
  }
  return fim(r);
}

function fim(r) {
  if (r.type === 'create_entry') return { ok: true };
  if (r.type === 'abort') return { ok: false, mensagem: r.reason === 'already_configured' ? t('Esta conta da Tuya já está conectada.') : t('A central parou a conexão ({reason}).', { reason: r.reason }) };
  return { ok: false, mensagem: mensagemTuya(r) ? t('A central não terminou a conexão ({motivo}).', { motivo: mensagemTuya(r) }) : t('A central não terminou a conexão.') };
}

export async function cancelarFluxo(url, token, fluxo) {
  tokens.delete(fluxo);
  await api(url, token, `config/config_entries/flow/${fluxo}`, null, 'DELETE').catch(() => {});
}

// ---------- Bambu Lab (impressoras 3D, em modo LAN) ----------
// Uma conexão por impressora: o IP, o número de série e o código de acesso, que a própria impressora mostra
// (no visor: Configurações › Rede, "LAN only" e "Access code"). O código vai só para a central; o Solar não guarda.
const ERROS_BAMBU = {
  cannot_connect_local_timeout: nt('a impressora não respondeu nesse endereço. Confira o IP e se ela está ligada e na mesma rede'),
  cannot_connect_local_access_denied: nt('a impressora recusou o código de acesso. Confira o código no visor (ele muda quando a impressora reinicia a rede)'),
  cannot_connect_local_incorrect_serial: nt('o número de série não é desta impressora'),
  cannot_connect_local_incorrect_address: nt('a impressora recusou a conexão nesse endereço. Confira o IP'),
  cannot_connect_local_address_unreachable: nt('não deu para chegar nesse endereço. Confira o IP'),
  cannot_connect_local_unknown: nt('a impressora não aceitou a conexão'),
};
export function dadosDaBambu({ ip, serie, codigo } = {}) {
  const host = String(ip || '').trim();
  const serial = String(serie || '').trim().toUpperCase().replace(/\s+/g, '');
  const access = String(codigo || '').trim();
  if (!/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i.test(host)) throw new Error(t('Escreva o endereço (IP) da impressora, como aparece no visor dela.'));
  if (!/^[A-Z0-9]{8,20}$/.test(serial)) throw new Error(t('O número de série tem só letras e números (no visor ou na etiqueta da impressora).'));
  if (!/^[A-Za-z0-9]{4,16}$/.test(access)) throw new Error(t('O código de acesso tem só letras e números (no visor da impressora).'));
  return { host, serial, access_code: access };
}
// Liga uma impressora: abre o fluxo, escolhe "na rede local" e manda os dados. Erro no passo: fecha o fluxo.
export async function bambuConectar(url, token, pedido) {
  const d = dadosDaBambu(pedido);
  let r = await api(url, token, 'config/config_entries/flow', { handler: 'bambu_lab', show_advanced_options: false });
  const fluxo = r.flow_id;
  try {
    // `final`: não adianta tentar de novo (a central já está de pé e respondeu).
    if (r.type === 'abort') throw Object.assign(new Error(t('A central não começou a conexão ({reason}).', { reason: r.reason })), { final: true });
    if (r.step_id === 'user') r = await api(url, token, `config/config_entries/flow/${fluxo}`, { printer_mode: 'lan' });
    if (r.step_id !== 'Lan') throw Object.assign(new Error(t('Passo inesperado da central: {v}.', { v: r.step_id || r.type })), { final: true });
    r = await api(url, token, `config/config_entries/flow/${fluxo}`, {
      ...d,
      print_cache_count: '100',
      print_cache_max_mb: '500',
      timelapse_cache_count: '1',
      usage_hours: '0',
      advanced: { disable_ssl_verify: false, enable_firmware_update: false, register_cards: false },
    });
    if (r.type === 'create_entry') return { ok: true, nova: true };
    if (r.type === 'abort' && r.reason === 'already_configured_updated') return { ok: true, nova: false };
    if (r.type === 'abort') return { ok: false, mensagem: t('A central parou a conexão ({reason}).', { reason: r.reason }) };
    const erro = r.errors?.base;
    await cancelarFluxo(url, token, fluxo);
    return { ok: false, mensagem: t('Não conectou: {motivo}.', { motivo: ERROS_BAMBU[erro] ? t(ERROS_BAMBU[erro]) : erro || t('a central não terminou a conexão') }) };
  } catch (e) {
    if (fluxo) await cancelarFluxo(url, token, fluxo);
    throw e;
  }
}
// As conexões de impressora (a integração também cria contas do MakerWorld e do estoque de filamento: ficam fora).
export const bambuImpressoras = async (url, token) => (await entradas(url, token, 'bambu_lab')).filter((e) => !/^(makerworld|filament_inventory)/i.test(String(e.unique_id || '')));

// ---------- Identificadores pelo nome do aparelho ----------
// A central cria o identificador a partir do nome da conta (light.fulano_gmail_com_2) quando o aparelho
// chega sem nome (lâmpada desligada no interruptor). O Solar troca pelo nome do aparelho (light.pia), o
// que aparece nas rotinas, e não leva o e-mail junto. Só mexe no que ainda tem o nome da conta: um
// identificador que alguém já trocou fica como está. Aparelho ainda sem nome espera a próxima vez.
const slug = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

export async function renomearPeloAparelho(url, token, dominio = 'xtend_tuya') {
  return comWebSocket(url, token, async (ws) => {
    const contas = (await ws({ type: 'config_entries/get', domain: dominio })).filter((e) => e.title);
    if (!contas.length) return [];
    const [entidades, aparelhos] = await Promise.all([ws({ type: 'config/entity_registry/list' }), ws({ type: 'config/device_registry/list' })]);
    const usados = new Set(entidades.map((e) => e.entity_id));
    const trocados = [];
    for (const conta of contas) {
      const daConta = slug(conta.title);
      for (const e of entidades.filter((x) => x.config_entry_id === conta.entry_id)) {
        const [tipo, objeto] = e.entity_id.split('.');
        if (!objeto.includes(daConta)) continue; // já tem outro nome: não mexe
        const aparelho = aparelhos.find((a) => a.id === e.device_id);
        const nomeAparelho = aparelho?.name_by_user || aparelho?.name;
        let base;
        if (!e.device_id) base = objeto.split(daConta).join(dominio.includes('tuya') ? 'tuya' : dominio); // da conta, sem aparelho
        else if (!objeto.startsWith(daConta) || !nomeAparelho || slug(nomeAparelho) === daConta) continue; // ainda sem nome
        else base = slug([nomeAparelho, e.original_name].filter(Boolean).join(' '));
        base = slug(base);
        if (!base) continue;
        let novo = `${tipo}.${base}`;
        for (let n = 2; usados.has(novo); n++) novo = `${tipo}.${base}_${n}`;
        await ws({ type: 'config/entity_registry/update', entity_id: e.entity_id, new_entity_id: novo });
        usados.delete(e.entity_id);
        usados.add(novo);
        trocados.push([e.entity_id, novo]);
      }
    }
    return trocados;
  });
}

// ---------- Xiaomi (Xiaomi Home, só pela nuvem) ----------
// A integração cria identificadores com a região e o número do aparelho na nuvem (light.xiaomi_us_123456789_lamp2_...).
// O Solar troca pelo nome do aparelho no app e o nome da função (light.luminaria, sensor.aspirador_bateria), como na
// Tuya. Só mexe no que ainda tem esse formato; aparelho sem nome espera a próxima vez.
export const ehNomeDaXiaomi = (objeto) => /(^|_)(cn|de|i2|ru|sg|us)_\d{4,}(_|$)/.test(objeto);
export function nomeXiaomi(tipo, nomeAparelho, nomeFuncao) {
  const base = slug([nomeAparelho, nomeFuncao].filter(Boolean).join(' '));
  return base ? `${tipo}.${base}` : '';
}
export const xiaomiContas = (url, token) => entradas(url, token, 'xiaomi_home');
export async function renomearXiaomi(url, token) {
  return comWebSocket(url, token, async (ws) => {
    const contas = await ws({ type: 'config_entries/get', domain: 'xiaomi_home' });
    if (!contas.length) return [];
    const ids = new Set(contas.map((c) => c.entry_id));
    const [entidades, aparelhos] = await Promise.all([ws({ type: 'config/entity_registry/list' }), ws({ type: 'config/device_registry/list' })]);
    const usados = new Set(entidades.map((e) => e.entity_id));
    const trocados = [];
    for (const e of entidades.filter((x) => ids.has(x.config_entry_id) && x.device_id)) {
      const [tipo, objeto] = e.entity_id.split('.');
      if (!ehNomeDaXiaomi(objeto)) continue;
      const aparelho = aparelhos.find((a) => a.id === e.device_id);
      const base = nomeXiaomi(tipo, aparelho?.name_by_user || aparelho?.name, e.original_name);
      if (!base) continue;
      let novo = base;
      for (let n = 2; usados.has(novo); n++) novo = `${base}_${n}`;
      await ws({ type: 'config/entity_registry/update', entity_id: e.entity_id, new_entity_id: novo });
      usados.delete(e.entity_id);
      usados.add(novo);
      trocados.push([e.entity_id, novo]);
    }
    return trocados;
  });
}

// Xiaomi: a integração cria uma entidade para cada função do aparelho (um robô aspirador passa de 250, nenhuma
// marcada como configuração). Em Dispositivos fica o aparelho em si; o resto é ajuste do app da Xiaomi.
const PRINCIPAIS = ['vacuum', 'light', 'fan', 'climate', 'cover', 'lock', 'media_player'];
const MEDIDAS = ['temperature', 'humidity', 'battery', 'illuminance', 'pm25', 'pm10', 'carbon_dioxide', 'power', 'energy'];
const dom = (id) => id.split('.')[0];
export function quaisMostrarDaXiaomi(registro, classeDe = () => '') {
  const doAparelho = new Map();
  for (const r of registro) {
    if (r.platform !== 'xiaomi_home' || r.disabled_by || !r.device_id) continue;
    if (!doAparelho.has(r.device_id)) doAparelho.set(r.device_id, []);
    doAparelho.get(r.device_id).push(r);
  }
  const mostrar = new Set();
  const bateria = new Map();
  for (const lista of doAparelho.values()) {
    const principais = lista.filter((r) => PRINCIPAIS.includes(dom(r.entity_id)));
    const bat = lista.find((r) => dom(r.entity_id) === 'sensor' && classeDe(r.entity_id) === 'battery');
    if (principais.length) {
      for (const r of principais) {
        mostrar.add(r.entity_id);
        if (bat && dom(r.entity_id) === 'vacuum') bateria.set(r.entity_id, bat.entity_id);
      }
      continue;
    }
    // Sem aparelho principal (tomada, sensor): as medidas e uma chave só.
    for (const r of lista) {
      const classe = classeDe(r.entity_id);
      if ((dom(r.entity_id) === 'sensor' && MEDIDAS.includes(classe)) || (dom(r.entity_id) === 'binary_sensor' && classe)) mostrar.add(r.entity_id);
    }
    const chave = lista.find((r) => dom(r.entity_id) === 'switch');
    if (chave) mostrar.add(chave.entity_id);
  }
  const ocultar = registro.filter((r) => r.platform === 'xiaomi_home' && !mostrar.has(r.entity_id)).map((r) => r.entity_id);
  return { ocultar: new Set(ocultar), bateria };
}
