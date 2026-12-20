// Solar: a casa num programa só. Instala e cuida do Home Assistant e da assistente da casa
// (contêineres neste computador ou num Raspberry), mostra o HA numa janela própria, confere a
// licença da casa e se atualiza sozinho pelos Releases do GitHub.
import { app, BrowserWindow, WebContentsView, Tray, Menu, ipcMain, dialog, shell, nativeImage, Notification, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import updater from 'electron-updater';
import { lerConfig, salvarConfig, apagarConfig, lerSegredos, salvarSegredos } from './config.mjs';
import { lerChave, verificar } from './licenca.mjs';
import { detectar, preparar } from './ambiente.mjs';
import { lerEnv, camposParaTela, GRUPOS, GERENCIADAS } from './env.mjs';
import * as pilha from './pilha.mjs';
import * as central from './central.mjs';
import { renovarCasa, scriptEntrar, acharUrl, entrarComSenha, comWebSocket } from './ha.mjs';
import { lerPermissoes, salvarPermissoes, nivel, TIPOS, PERFIS_COM_PADRAO } from './permissoes.mjs';
import { lerMoradores, moradoresParaTela, CHAVES_PESSOAIS, PERFIS } from './moradores.mjs';
import { instalarCasa, salvarMoradoresCasa, limpos } from './fluxo.mjs';
import * as integ from './integracoes.mjs';
import { lerRotinas, salvarRotina, ligarRotina } from './rotinas.mjs';

const { autoUpdater } = updater;
// Modo de desenvolvimento (npm run dev, scripts/dev.mjs): roda junto com o instalado e nunca desliga a
// casa ao sair (ele fecha e abre a cada arquivo salvo de src/main).
const DEV = process.env.SOLAR_DEV === '1';
const ICONE = DEV ? 'icone-dev.png' : 'icone.png'; // no dev, um eclipse: dá para ver qual Solar é qual
const aqui = path.dirname(fileURLToPath(import.meta.url));
// Rodando do código (npm start, scripts de teste): a versão é a do package.json, não a do Electron (com a
// do Electron, abrir o Solar de teste "atualizava" a casa para 37.x).
if (!app.isPackaged) app.setVersion(JSON.parse(fs.readFileSync(path.join(aqui, '..', '..', 'package.json'), 'utf8')).version);
const renderer = (f) => path.join(aqui, '..', 'renderer', f);
const pastaDocs = () => (app.isPackaged ? path.join(process.resourcesPath, 'docs') : path.join(aqui, '..', '..', 'docs'));

let janela = null;
let vista = null;
let vistaAtual = null;
let bandeja = null;
let ultimoEstadoLicenca = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => mostrar());

const enviar = (canal, dados) => janela?.webContents.send(canal, dados);

function mostrar() {
  if (!janela) return criarJanela();
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}

const ALTURA_BARRA = 36; // igual a --barra no estilo.css

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Solar',
    backgroundColor: '#121212',
    icon: renderer(ICONE),
    autoHideMenuBar: true,
    // Sem barra do sistema (como o Spotify): a tela vai até o topo e os botões de minimizar, maximizar e
    // fechar ficam por cima, na cor do fundo (--fundo); no Mac, as bolinhas sobre a lateral.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 11 } }
      : { titleBarOverlay: { color: '#121212', symbolColor: '#bdbdbd', height: ALTURA_BARRA } }),
    webPreferences: { preload: renderer('preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  janela.loadFile(renderer('index.html'));
  // Fechar a janela é sair do Solar: a casa (os contêineres) para junto (ver "Casa sob o Solar").
  janela.on('closed', () => { janela = null; vista = null; vistaAtual = null; });
  janela.on('resize', () => enviar('janela:redimensionou'));
  if (DEV) janela.on('page-title-updated', (e, t) => { e.preventDefault(); janela.setTitle(t + ' (dev)'); });
  if (DEV) janela.webContents.on('did-finish-load', () => janela?.webContents.executeJavaScript(`document.querySelectorAll('img.logo').forEach((i) => (i.src = 'icone-dev.png'))`).catch(() => {}));
}

function criarBandeja() {
  const icone = nativeImage.createFromPath(renderer(ICONE)).resize({ width: 18, height: 18 });
  bandeja = new Tray(icone);
  bandeja.setToolTip('Solar');
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir o Solar', click: mostrar },
      { label: 'Abrir a casa no navegador', click: () => { const c = lerConfig(); if (c?.haUrl) shell.openExternal(c.haUrl); } },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]),
  );
  bandeja.on('click', mostrar);
}

// ---------- Vista do HA (e de outros endereços) dentro da janela ----------

async function mostrarVista(qual, limites) {
  if (!janela) return;
  if (!qual) {
    if (vista) janela.contentView.removeChildView(vista);
    vistaAtual = null;
    return;
  }
  const config = lerConfig();
  if (!vista) {
    vista = new WebContentsView({ webPreferences: { partition: 'persist:casa', contextIsolation: true } });
    vista.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    vista.webContents.on('did-finish-load', () => entrarSozinho());
  }
  janela.contentView.addChildView(vista);
  vista.setBounds(limites);
  if (vistaAtual !== qual) {
    vistaAtual = qual;
    if (qual === 'ha' && config?.haUrl) vista.webContents.loadURL(config.haUrl);
  }
}

// A janela da casa entra sozinha: o acesso guardado na instalação vai para o "hassTokens" do HA. A tela
// de login do HA nunca aparece: sem acesso que sirva, o Solar pede o usuário e a senha (os da
// instalação) e entra por baixo dos panos (casa:entrar).
async function entrarSozinho() {
  const config = lerConfig();
  if (!vista || !config?.haUrl) return;
  const endereco = vista.webContents.getURL();
  if (!endereco.startsWith(config.haUrl)) return;
  const naTelaDeLogin = endereco.includes('/auth/authorize');
  const { refresh_token } = lerSegredos();
  try {
    const guardado = await vista.webContents.executeJavaScript(
      "(JSON.parse(localStorage.getItem('hassTokens') || 'null') || {}).refresh_token || ''",
    );
    if (!naTelaDeLogin && refresh_token && guardado === refresh_token) return; // já é o nosso acesso
    if (refresh_token) {
      let foraDoAr = false;
      const r = await renovarCasa(config, refresh_token).catch((e) => ((foraDoAr = !!e.foraDoAr), null));
      if (foraDoAr) return; // central ainda ligando: tenta de novo na próxima vez que a página carregar
      if (r) {
        if (r.clientId !== config.haClientId) salvarConfig({ haClientId: r.clientId });
        await vista.webContents.executeJavaScript(scriptEntrar(config.haUrl, { ...r.tokens, refresh_token }, r.clientId));
        vista.webContents.loadURL(config.haUrl);
        return;
      }
    }
    if (naTelaDeLogin || !guardado) pedirEntrada();
  } catch {
    pedirEntrada();
  }
}

function pedirEntrada() {
  if (vista && janela) janela.contentView.removeChildView(vista);
  vistaAtual = null;
  enviar('casa:entrar', { usuario: lerConfig()?.haUsuario || '' });
}

// ---------- Licença ----------

async function conferirLicenca() {
  const config = lerConfig();
  if (!config?.instalado) return null;
  const r = await verificar(config);
  if (r.guardar) salvarConfig({ ultimaLista: r.guardar });
  const parado = r.estado === 'cortada' || r.estado === 'vencida';
  if (parado && ultimoEstadoLicenca !== r.estado) {
    await pilha.cortar(config.destino);
    if (Notification.isSupported()) new Notification({ title: 'Solar', body: `${r.mensagem} A assistente parou; o Home Assistant segue funcionando.` }).show();
  }
  if (!parado && (ultimoEstadoLicenca === 'cortada' || ultimoEstadoLicenca === 'vencida')) await pilha.retomar(config.destino);
  ultimoEstadoLicenca = r.estado;
  salvarConfig({ licencaEstado: { estado: r.estado, mensagem: r.mensagem, em: new Date().toISOString() } });
  enviar('licenca:estado', { estado: r.estado, mensagem: r.mensagem });
  return r;
}

// ---------- Atualização ----------

function iniciarAtualizacao() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.on('update-available', (i) => enviar('atualizacao', { estado: 'baixando', versao: i.version }));
  autoUpdater.on('update-downloaded', (i) => enviar('atualizacao', { estado: 'pronta', versao: i.version }));
  autoUpdater.on('error', (e) => enviar('atualizacao', { estado: 'erro', mensagem: String(e?.message || e) }));
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600e3);
}

// Programa novo, casa com o pacote antigo: atualiza a casa sozinho (contêineres e configuração).
async function atualizarCasaSePreciso() {
  const config = lerConfig();
  if (!config?.instalado) return;
  const instalada = await pilha.versaoInstalada(config.destino);
  if (instalada === app.getVersion()) return;
  try {
    enviar('casa:atualizando', { de: instalada, para: app.getVersion() });
    await pilha.instalar(config.destino, {}, (t) => enviar('instalar:log', t));
    enviar('casa:atualizada', { versao: app.getVersion() });
  } catch (e) {
    enviar('casa:atualizada', { erro: e.message });
  }
}

// ---------- Sessão: quem está usando o Solar ----------
// Cada morador entra com o login dele (o mesmo da central). O que ele vê e comanda segue as
// permissões (permissoes.mjs); o que é de administrador é barrado aqui, não só escondido na tela.
let moradoresCache = null;
let permissoesCache = null;
async function contexto() {
  const c = lerConfig();
  if (!moradoresCache) moradoresCache = await lerMoradores(c.destino);
  if (!permissoesCache) permissoesCache = await lerPermissoes(c.destino);
  const s = c?.sessao;
  const m = s && moradoresCache.find((x) => x.id === s.moradorId);
  const eu = m || (s ? { id: s.moradorId, nome: s.nome, perfil: s.perfil } : null);
  return { p: permissoesCache, eu };
}
async function souAdmin() {
  if (!lerConfig()?.instalado) return true; // instalação: quem instala é o administrador
  return (await contexto()).eu?.perfil === 'admin';
}
// Canal só de administrador.
function soAdmin(canal, fn) {
  ipcMain.handle(canal, async (...a) => {
    if (!(await souAdmin())) throw new Error('Só um administrador pode fazer isso.');
    return fn(...a);
  });
}
// Os aparelhos com o nível de quem está usando; os ocultos saem (o administrador vê todos).
function comNivel(comodos, p, eu, { todos = false } = {}) {
  return comodos
    .map((c) => ({ ...c, itens: c.itens.map((i) => ({ ...i, nivel: nivel(p, eu, i) })).filter((i) => todos || i.nivel !== 'oculto') }))
    .filter((c) => c.itens.length);
}

// ---------- IPC ----------

const semSegredos = (c) => {
  if (!c) return null;
  const { ultimaLista, ...resto } = c;
  return resto;
};

ipcMain.handle('estado', () => ({
  config: semSegredos(lerConfig()),
  versao: app.getVersion(),
  plataforma: process.platform,
}));

ipcMain.handle('licenca:ler', (_e, chave) => {
  const d = lerChave(chave);
  return { casa: d.casa, nome: d.nome, validade: d.validade || null };
});
ipcMain.handle('licenca:conferir', () => conferirLicenca());

ipcMain.handle('ambiente:detectar', (_e, destino) => detectar(destino));
ipcMain.handle('ambiente:preparar', (_e, destino, falta) => preparar(destino, falta));

soAdmin('env:campos', async () => {
  const c = lerConfig();
  return camposParaTela(c?.instalado ? await pilha.lerEnvDaCasa(c.destino) : {});
});
// Junta o .env colado e os campos digitados ao .env da casa e reaplica os contêineres.
soAdmin('env:salvar', async (_e, { colado, valores }) => {
  const c = lerConfig();
  // O pessoal (e-mail, agenda, chat...) é de cada morador: fica fora do .env da casa.
  const daCasa = Object.fromEntries(Object.entries(lerEnv(colado)).filter(([k]) => !CHAVES_PESSOAIS.includes(k)));
  const env = { ...(await pilha.lerEnvDaCasa(c.destino)), ...daCasa, ...limpos(valores) };
  await pilha.salvarEnvDaCasa(c.destino, env);
  const r = await pilha.acao(c.destino, 'subir');
  return { ok: r.codigo === 0, mensagem: r.codigo === 0 ? 'Chaves salvas e serviços reaplicados.' : r.erro };
});
// Lê um .env colado para a tela preencher os campos: o que é da casa, o que é pessoal (vai para o morador)
// e o que o Solar não conhece (fica guardado como está).
ipcMain.handle('env:ler', (_e, texto) => {
  const valores = lerEnv(texto);
  const daTela = new Set(GRUPOS.flatMap((g) => g.campos.map((c) => c.chave)));
  const chaves = Object.keys(valores);
  return {
    valores,
    pessoais: chaves.filter((k) => CHAVES_PESSOAIS.includes(k)),
    extras: chaves.filter((k) => !daTela.has(k) && !CHAVES_PESSOAIS.includes(k) && !GERENCIADAS.includes(k)),
  };
});

ipcMain.handle('instalar', async (_e, dados) => {
  const log = (t) => enviar('instalar:log', t);
  try {
    const { lic } = await instalarCasa(dados, log, (id, estado, extra) => enviar('instalar:etapa', { id, estado, ...extra }));
    ultimoEstadoLicenca = lic.estado;
    return { ok: true };
  } catch (e) {
    log(`\nErro: ${e.message}\n`);
    return { ok: false, mensagem: e.message };
  }
});

soAdmin('pilha:status', () => { const c = lerConfig(); return c?.instalado ? pilha.status(c.destino) : { servicos: [] }; });
soAdmin('pilha:acao', async (_e, qual, servico) => {
  const c = lerConfig();
  const r = await pilha.acao(c.destino, qual, servico);
  return { ok: r.codigo === 0, saida: [r.saida, r.erro].filter(Boolean).join('\n') };
});
soAdmin('pilha:atualizar', async () => {
  const c = lerConfig();
  try {
    await pilha.instalar(c.destino, {}, (t) => enviar('instalar:log', t));
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

soAdmin('moradores:ler', async () => {
  const c = lerConfig();
  return moradoresParaTela(c?.instalado ? await lerMoradores(c.destino) : [], c?.haDonoId);
});
soAdmin('moradores:salvar', async (_e, daTela) => {
  const r = await salvarMoradoresCasa(daTela);
  moradoresCache = null;
  return r;
});

// Tela Casa do Solar: a central (HA) pela API, sem a interface dela.
ipcMain.handle('casa:painel', async () => {
  try {
    const painel = await central.painel();
    const { p, eu } = await contexto();
    return { ok: true, moradores: painel.moradores, comodos: comNivel(painel.comodos, p, eu) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('casa:comando', async (_e, entityId) => {
  try {
    const { p, eu } = await contexto();
    if (nivel(p, eu, { id: entityId, comodo: central.comodoDoAparelho(entityId) }) !== 'controlar')
      return { ok: false, mensagem: 'Você não tem permissão para comandar este aparelho.' };
    await central.comando(entityId);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Página Dispositivos: o morador vê os dele com o nível; o administrador vê todos e as permissões.
ipcMain.handle('dispositivos:ler', async () => {
  try {
    const painel = await central.painel();
    const { p, eu } = await contexto();
    const admin = eu?.perfil === 'admin';
    const comodos = comNivel(painel.comodos, p, eu, { todos: admin });
    if (!admin) return { ok: true, admin: false, comodos, tipos: TIPOS };
    // "proprio": as regras só dele; null = segue o padrão do perfil.
    const moradores = moradoresCache
      .filter((m) => m.perfil !== 'admin')
      .map((m) => ({ id: m.id, nome: m.nome, perfil: m.perfil, proprio: p.moradores[m.id] || null }));
    const perfis = PERFIS_COM_PADRAO.map((id) => ({ id, nome: PERFIS[id]?.rotulo || id, descricao: PERFIS[id]?.descricao || '', ...p.perfis[id] }));
    return { ok: true, admin: true, comodos, moradores, perfis, conjuntos: p.conjuntos, tipos: TIPOS };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// ---------- Integrações: ligar os aparelhos de cada marca à central, pelo Solar ----------
async function acessoAdmin() {
  const c = lerConfig();
  const r = await renovarCasa(c, lerSegredos().refresh_token);
  return { c, url: c.haUrl, token: r.tokens.access_token };
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const comErro = (fn) => async (...a) => {
  try {
    return await fn(...a);
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
};
// ---------- Rotinas (blueprints do pacote, configurados pela tela) ----------
soAdmin('rotinas:ler', comErro(async () => {
  const { url, token } = await acessoAdmin();
  // As visitas entram nas rotinas pelo "Contar as visitas" (o grupo delas), não uma a uma.
  const visitas = (await lerMoradores(lerConfig().destino)).filter((m) => m.perfil === 'visita').map((m) => `person.${m.pessoa}`);
  return { ok: true, ...(await lerRotinas(url, token, visitas)) };
}));
soAdmin('rotinas:salvar', comErro(async (_e, dados) => {
  const { url, token } = await acessoAdmin();
  await salvarRotina(url, token, dados);
  return { ok: true, mensagem: dados.ligada === false ? 'Rotina salva, desligada.' : 'Rotina salva e ligada.' };
}));
soAdmin('rotinas:ligar', comErro(async (_e, entidade, ligada) => {
  const { url, token } = await acessoAdmin();
  await ligarRotina(url, token, entidade, ligada);
  return { ok: true };
}));

soAdmin('integracoes:ler', comErro(async () => {
  const { url, token } = await acessoAdmin();
  const tuya = await integ.entradas(url, token, 'xtend_tuya').catch(() => []);
  if (tuya.length) integ.renomearPeloAparelho(url, token).catch(() => {});
  return { ok: true, tuya: { contas: tuya.map((e) => ({ id: e.entry_id, nome: e.title, estado: e.state })) } };
}));
// Começar a Tuya: instala o componente (a central reinicia na primeira vez) e abre o fluxo.
soAdmin('integracoes:tuya:comecar', comErro(async () => {
  const { c } = await acessoAdmin();
  const mudou = await integ.garantirComponente(c.destino, 'xtend_tuya', (t) => enviar('integracao:andamento', t.trim()));
  if (mudou) {
    enviar('integracao:andamento', 'Reiniciando a central para carregar a Tuya (cerca de 1 minuto)...');
    central.desconectar();
    await pilha.acao(c.destino, 'reiniciar', 'homeassistant');
  }
  // Até a central voltar e conhecer a integração nova.
  let ultimo = null;
  for (let i = 0; i < 60; i++) {
    try {
      const { url, token } = await acessoAdmin();
      const fluxo = await integ.tuyaComecar(url, token);
      // Código guardado nas Chaves: já pede o QR code.
      const codigo = (await pilha.lerEnvDaCasa(c.destino)).TUYA_CODIGO_USUARIO;
      if (codigo) {
        const r = await integ.tuyaCodigo(url, token, fluxo.fluxo, codigo);
        if (r.ok) return { ok: true, ...fluxo, qr: r.qr };
        // O guardado não serviu (trocou de conta?): fluxo novo, a pessoa digita.
        await integ.cancelarFluxo(url, token, fluxo.fluxo);
        return { ok: true, ...(await integ.tuyaComecar(url, token)), aviso: 'O código de usuário guardado não funcionou; cole o código do app.' };
      }
      return { ok: true, ...fluxo };
    } catch (e) {
      ultimo = e;
      if (/já está conectada/.test(e.message)) throw e;
      await espera(5000);
    }
  }
  throw ultimo || new Error('A central não respondeu.');
}));
soAdmin('integracoes:tuya:codigo', comErro(async (_e, fluxo, codigo) => {
  const { c, url, token } = await acessoAdmin();
  const r = await integ.tuyaCodigo(url, token, fluxo, codigo);
  // Funcionou: guarda nas Chaves, para a próxima vez ir direto ao QR code.
  if (r.ok) await pilha.salvarEnvDaCasa(c.destino, { ...(await pilha.lerEnvDaCasa(c.destino)), TUYA_CODIGO_USUARIO: String(codigo).trim() });
  return r;
}));
soAdmin('integracoes:tuya:confirmar', comErro(async (_e, fluxo) => {
  const { c, url, token } = await acessoAdmin();
  const env = await pilha.lerEnvDaCasa(c.destino);
  const r = await integ.tuyaConfirmar(url, token, fluxo, env, env.TZ);
  if (r.ok) {
    // A central cadastra os aparelhos logo depois de conectar; recarregar traz os nomes que faltaram.
    await espera(5000);
    await integ.recarregarEntradas(url, token, 'xtend_tuya').catch(() => {});
    await espera(20000);
    await integ.renomearPeloAparelho(url, token).catch(() => {});
    central.desconectar(); // a tela Casa relê os aparelhos novos
  }
  return r;
}));
soAdmin('integracoes:tuya:lido', comErro(async (_e, fluxo) => ({ ok: true, lido: await integ.tuyaLido(fluxo) })));
soAdmin('integracoes:desconectar', comErro(async (_e, id) => {
  const { url, token } = await acessoAdmin();
  // Só entradas das integrações que o Solar cuida.
  const minhas = await integ.entradas(url, token, 'xtend_tuya');
  if (!minhas.some((e) => e.entry_id === id)) throw new Error('Essa conexão não é do Solar.');
  await integ.removerEntrada(url, token, id);
  central.desconectar(); // a tela Casa relê sem os aparelhos
  return { ok: true };
}));
soAdmin('integracoes:cancelar', comErro(async (_e, fluxo) => {
  const { url, token } = await acessoAdmin();
  await integ.cancelarFluxo(url, token, fluxo);
  return { ok: true };
}));

soAdmin('permissoes:salvar', async (_e, novas) => {
  try {
    permissoesCache = await salvarPermissoes(lerConfig().destino, novas);
    return { ok: true, mensagem: 'Permissões salvas.' };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

// Entrar no Solar com o login da central: confere a senha na central (sem a tela dela) e descobre
// de qual morador é. Administrador: o acesso dele passa a ser o acesso da casa.
ipcMain.handle('sessao:entrar', async (_e, { usuario, senha }) => {
  const c = lerConfig();
  try {
    const login = String(usuario || '').trim().toLowerCase();
    const tokens = await entrarComSenha(c.haUrl, login, senha || '');
    const quem = await comWebSocket(c.haUrl, tokens.access_token, (ws) => ws({ type: 'auth/current_user' }));
    moradoresCache = await lerMoradores(c.destino);
    const m = moradoresCache.find((x) => x.ha_user_id === quem.id) || moradoresCache.find((x) => (x.usuario_ha || '').toLowerCase() === login);
    if (!m && !quem.is_admin) throw new Error('Este login não é de nenhum morador da casa.');
    const perfil = m?.perfil || 'admin';
    if (perfil === 'admin') {
      salvarSegredos({ refresh_token: tokens.refresh_token });
      salvarConfig({ haUsuario: login, haClientId: tokens.clientId });
      central.desconectar();
    }
    const sessao = { moradorId: m?.id || '', nome: m?.nome || quem.name, perfil };
    salvarConfig({ sessao });
    return { ok: true, sessao };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('sessao:sair', () => {
  salvarConfig({ sessao: null });
  mostrarVista(null);
  return true;
});
ipcMain.handle('vista:mostrar', async (_e, qual, limites) => mostrarVista(qual && (await souAdmin()) ? qual : null, limites));
ipcMain.handle('docs:url', () => pathToFileURL(path.join(pastaDocs(), 'index.html')).href);
ipcMain.handle('abrir:externo', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
ipcMain.handle('atualizacao:instalar', async () => {
  await desligarCasa();
  autoUpdater.quitAndInstall();
});

// Esquecer a casa neste computador (os contêineres e os dados no destino ficam).
soAdmin('casa:esquecer', async () => {
  const { response } = await dialog.showMessageBox(janela, {
    type: 'warning',
    buttons: ['Cancelar', 'Esquecer'],
    defaultId: 0,
    message: 'Esquecer esta casa neste computador?',
    detail: 'O Solar volta ao começo da instalação. A casa (contêineres e dados) continua no destino.',
  });
  if (response !== 1) return false;
  apagarConfig();
  return true;
});

// ---------- Início ----------

// ---------- Casa sob o Solar ----------
// A casa (Home Assistant e assistente, em contêineres) existe só enquanto o Solar está aberto: ele liga
// tudo ao abrir e para tudo ao sair. Os contêineres não têm "restart": nada sobe sozinho com o Docker.

async function ligarCasa() {
  const config = lerConfig();
  if (!config?.instalado) return;
  enviar('casa:ligando', {});
  const r = await pilha.acao(config.destino, 'subir');
  if (r.codigo !== 0) return enviar('casa:ligada', { erro: r.erro || r.saida || 'O Docker não respondeu.' });
  const url = await acharUrl(config.destino, { minutos: 3 });
  if (url && url !== config.haUrl) salvarConfig({ haUrl: url });
  if (vista && vistaAtual === 'ha' && url) vista.webContents.loadURL(url);
  enviar('casa:ligada', url ? {} : { erro: 'O Home Assistant não respondeu em 3 minutos (aba Status > Registro).' });
  // Aparelhos que ganharam nome desde a última vez (ligados no interruptor): identificador pelo nome.
  if (url) setTimeout(() => acessoAdmin().then(({ url: u, token }) => integ.renomearPeloAparelho(u, token)).catch(() => {}), 60000);
}

let desligada = false;
async function desligarCasa() {
  if (desligada) return;
  desligada = true;
  central.desconectar();
  const config = lerConfig();
  if (!config?.instalado) return;
  if (janela) {
    janela.show();
    enviar('casa:desligando', {});
  }
  try {
    await pilha.acao(config.destino, 'parar');
  } catch {
    // Sem Docker para responder, não há o que parar.
  }
}

// Pedido do instalador do Windows (build/instalador.nsh): "reparar" reaplica a casa; "zero" apaga a
// casa e os dados deste computador e volta ao começo da instalação.
async function atenderInstalador() {
  const arq = path.join(app.getPath('userData'), 'pedido-do-instalador.txt');
  let pedido = '';
  try {
    pedido = fs.readFileSync(arq, 'utf8').trim();
    fs.rmSync(arq, { force: true });
  } catch {
    return;
  }
  const config = lerConfig();
  if (!config?.instalado) return;
  const log = (t) => enviar('instalar:log', t);
  if (pedido === 'reparar') {
    enviar('casa:atualizando', { para: app.getVersion(), texto: 'Reparando a casa...' });
    await pilha.instalar(config.destino, {}, log);
    enviar('casa:atualizada', {});
  } else if (pedido === 'zero') {
    enviar('casa:atualizando', { para: app.getVersion(), texto: 'Apagando a casa para instalar do zero...' });
    await pilha.apagarCasa(config.destino, log);
    apagarConfig();
    await session.fromPartition('persist:casa').clearStorageData();
    janela?.webContents.reload();
  }
}

// Desinstalar tudo (o instalador chama Solar.exe --apagar-casa): derruba e apaga a casa onde ela roda
// e esquece a configuração, sem abrir janela.
const APAGAR_CASA = process.argv.includes('--apagar-casa');
if (APAGAR_CASA) {
  app.whenReady().then(async () => {
    try {
      const c = lerConfig();
      if (c?.instalado) await pilha.apagarCasa(c.destino);
    } catch {
      // Sem Docker ou sem destino: não há casa para apagar.
    }
    apagarConfig();
    app.exit(0);
  });
}

app.whenReady().then(async () => {
  if (APAGAR_CASA) return;
  central.iniciarCentral({
    mudou: async (item) => {
      const { p, eu } = await contexto();
      const n = item.dominio === 'person' ? 'ver' : nivel(p, eu, item);
      if (n !== 'oculto') enviar('casa:item', { ...item, nivel: n });
    },
    precisaEntrar: () => pedirEntrada(),
    reconectou: () => enviar('casa:recarregar'),
  });
  criarBandeja();
  criarJanela();
  iniciarAtualizacao();
  await new Promise((r) => janela.webContents.once('did-finish-load', r));
  try {
    await atenderInstalador();
  } catch (e) {
    enviar('casa:atualizada', { erro: e.message });
  }
  // Atualiza a casa se preciso (já sobe os contêineres), liga e então confere a licença (que corta a
  // assistente se for o caso).
  try {
    await atualizarCasaSePreciso();
    await ligarCasa();
  } catch (e) {
    enviar('casa:ligada', { erro: e.message });
  }
  conferirLicenca().catch(() => {});
  setInterval(() => conferirLicenca().catch(() => {}), 6 * 3600e3);
});

// Sair (pela janela, pela bandeja ou pelo sistema): para a casa antes de fechar.
app.on('before-quit', (e) => {
  if (DEV) return central.desconectar(); // a casa continua ligada
  if (desligada) return;
  e.preventDefault();
  desligarCasa().finally(() => app.exit(0));
});
app.on('window-all-closed', () => app.quit());
app.on('activate', () => mostrar());
