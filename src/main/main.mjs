// Solar: a casa num programa só. Instala e cuida do Home Assistant e da assistente da casa
// (contêineres neste computador ou num Raspberry), mostra o HA numa janela própria e se atualiza
// sozinho pelos Releases do GitHub.
import { app, BrowserWindow, WebContentsView, Tray, Menu, ipcMain, dialog, shell, nativeImage, Notification, session, powerMonitor } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import updater from 'electron-updater';
import { lerConfig, salvarConfig, apagarConfig, lerSegredos, salvarSegredos } from './config.mjs';
import { detectar, preparar } from './ambiente.mjs';
import { lerEnv, camposParaTela, GRUPOS, GERENCIADAS } from './env.mjs';
import * as pilha from './pilha.mjs';
import * as central from './central.mjs';
import { criarPets } from './pets.mjs';
import { garantirPets } from './banheiro.mjs';
import * as tg from './telegram.mjs';
import { agendaDe, comAgendasNovas, feriados, linksDe, listaDeAgendas, semAgenda } from './agenda.mjs';
import { criarFeriados, lerCidade } from './feriados.mjs';
import { buscarLugares, criarPrevisao, localLimpo, nomeDoPonto, solDoDia, tempoDoLugar } from './previsao.mjs';
import { criarCinema } from './cinema.mjs';
import * as historico from './historico.mjs';
import { impressorasDe } from './impressora.mjs';
import { robosDe, servicoDoRobo } from './robo.mjs';
import * as todoist from './todoist.mjs';
import * as lembretes from './lembretes.mjs';
import * as series from './series.mjs';
import { ler as lerDaCasa, escrever as escreverNaCasa } from './executor.mjs';
import QRCode from 'qrcode';
import { renovarCasa, scriptEntrar, acharUrl, responde, entrarComSenha, comWebSocket, trocarSenha } from './ha.mjs';
import { lerPermissoes, salvarPermissoes, nivel, regrasDe, acessoDoAparelho, mudarAcesso, TIPOS, perfisDaCasa } from './permissoes.mjs';
import { definirLocal, definirPreferencias, definirSegredo, lerMoradores, moradoresParaTela, naTela, CHAVES_PESSOAIS, CAMPOS_PESSOAIS, garantirGrupos, grupoDoPerfil, semCelular, GRUPO_TODOS, PRESENCA, pacoteDaPresenca, rastreadorNaPessoa, RESUMO_PADRAO, usarChave } from './moradores.mjs';
import { instalarCasa, salvarMoradoresCasa, salvarMeuPerfil, limpos } from './fluxo.mjs';
import * as rede from './rede.mjs';
import { usarIdioma, idiomaAgora, noIdioma, t, nt } from './traduzir.mjs';
import { IDIOMAS } from './idiomas.mjs';
import * as integ from './integracoes.mjs';
import { procurarBambu } from './bambu-rede.mjs';
import * as fluxos from './fluxos.mjs';
import { arrumarItens, servicoDaAcao } from './compras.mjs';
import { lerRotinas, salvarRotina, ligarRotina, salvarMinha, apagarMinha } from './rotinas.mjs';
import { criarQuadro, quemVe, paraTela } from './avisos.mjs';
import { criarPainel, enderecos, liberarNoFirewall, PORTA_PADRAO, gerarCodigo, resumoDoCodigo, MINUTOS_DO_CODIGO, HORAS_LEMBRADO } from './painel.mjs';
import { criarEventos } from './eventos.mjs';
import { criarLimite } from './limite.mjs';
import { gerarCertificado } from './certificado.mjs';
import * as spotifyApi from './spotify.mjs';
import * as gmailApi from './gmail.mjs';
import * as duolingo from './duolingo.mjs';
import { criarComputador } from './computador.mjs';
import { iniciarPresencaNoMac } from './presenca.mjs';
import { abriuAoLigar, iniciaComSistema, iniciarComSistema, podeIniciarComSistema } from './inicio.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import dns from 'node:dns/promises';

const { autoUpdater } = updater;
// Modo de desenvolvimento (npm run dev, scripts/dev.mjs): roda junto com o instalado e nunca desliga a
// casa ao sair (ele fecha e abre a cada arquivo salvo de src/main).
const DEV = process.env.SOLAR_DEV === '1';
// Os segredos dos moradores, cifrados na casa com a chave deste Solar (cofre.mjs, config.mjs).
usarChave((destino) => pilha.chaveParaGravar(destino));
// SOLAR_DEPURAR=<porta> npm run dev: as telas do Solar do código ficam abertas à depuração nessa porta (só no próprio computador).
if (DEV && /^\d+$/.test(process.env.SOLAR_DEPURAR || '')) app.commandLine.appendSwitch('remote-debugging-port', process.env.SOLAR_DEPURAR);
// Só no modo dev, para testar várias impressoras com uma: SOLAR_COPIA_IMPRESSORA=1 mostra uma cópia de cada, só
// para ver (os comandos dela nunca chegam à impressora de verdade). Nada é gravado na central.
const COPIA_IMPRESSORA = DEV && process.env.SOLAR_COPIA_IMPRESSORA === '1';
const copiaDe = (x) => ({ ...x, id: `${x.id}#copia`, nome: `${x.nome} (cópia)`, nivel: 'ver' });
const ICONE = DEV ? 'icone-dev.png' : 'icone.png'; // no dev, um eclipse: dá para ver qual Solar é qual
const aqui = path.dirname(fileURLToPath(import.meta.url));
// Rodando do código (npm start, scripts de teste): a versão é a do package.json, não a do Electron (com a
// do Electron, abrir o Solar de teste "atualizava" a casa para 37.x).
if (!app.isPackaged) app.setVersion(JSON.parse(fs.readFileSync(path.join(aqui, '..', '..', 'package.json'), 'utf8')).version);
const renderer = (f) => path.join(aqui, '..', 'renderer', f);
const pastaDocs = () => (app.isPackaged ? path.join(process.resourcesPath, 'docs') : path.join(aqui, '..', '..', 'docs'));

// Os tratadores de cada canal, guardados também aqui: o painel do celular (painel.mjs) chama os mesmos.
const TRATADORES = new Map();
{
  const original = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, fn) => {
    TRATADORES.set(canal, fn);
    return original(canal, fn);
  };
}
// Quem está usando: no pedido de um celular, a sessão dele; no resto, a de quem entrou neste computador.
const doCelular = new AsyncLocalStorage();
const sessaoAtual = () => (doCelular.getStore() ? doCelular.getStore().sessao : lerConfig().sessao);
const peloCelular = () => Boolean(doCelular.getStore());
let painel = null; // o servidor do painel no celular, quando ligado

let janela = null;
let vista = null;
let vistaAtual = null;
let bandeja = null;

if (!app.requestSingleInstanceLock()) app.quit();
else if (process.argv.includes('--sair')) app.exit(0); // --sair sem o Solar aberto: nada a fazer (nem desligar a casa)
// As notificações do Windows (o resumo do dia) precisam do mesmo id do atalho que o instalador cria.
if (process.platform === 'win32') app.setAppUserModelId('casa.solar.app');
// Abrir de novo mostra a janela; "Solar.exe --sair" (o instalador) pede para sair de verdade, desligando a casa.
app.on('second-instance', (_e, argv) => (argv.includes('--sair') ? app.quit() : mostrar()));
// Fechar a janela (o X) só a esconde: o Solar fica no ícone perto do relógio, com a casa ligada. Sair de verdade é
// pelo menu do ícone (Sair), pelo instalador ou quando o computador desliga.
let saindo = false;
const fecharEsconde = () => lerConfig()?.fecharEsconde !== false; // Meu perfil, Este computador

const enviar = (canal, dados) => {
  janela?.webContents.send(canal, dados);
  painel?.avisar(canal, dados);
};

function mostrar() {
  if (!janela) return criarJanela();
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}

const ALTURA_BARRA = 36; // igual a --barra no estilo.css
// As cores da janela e dos botões dela pelo fundo de quem entrou (perfil:fundo): no branco, o tema claro.
function coresDaJanela() {
  const c = lerConfig() || {}; // antes da primeira instalação não há configuração
  const quem = c.sessao?.moradorId || c.sessao?.nome || '';
  const fundo = (quem && c.fundos?.[quem]?.pc) || 'animado';
  if (fundo === 'branco') return { color: '#f4f4f2', symbolColor: '#444444' };
  if (fundo === 'preto') return { color: '#000000', symbolColor: '#bdbdbd' };
  return { color: '#121212', symbolColor: '#bdbdbd' };
}
function pintarJanela() {
  if (!janela) return;
  const { color, symbolColor } = coresDaJanela();
  janela.setBackgroundColor(color);
  if (process.platform !== 'darwin') janela.setTitleBarOverlay({ color, symbolColor, height: ALTURA_BARRA });
}

// Aberto porque o computador ligou: a primeira janela nasce minimizada (a casa liga do mesmo jeito).
let minimizada = abriuAoLigar();
function criarJanela() {
  const comecarMinimizada = minimizada;
  minimizada = false;
  janela = new BrowserWindow({
    show: !comecarMinimizada,
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: t('Solar'),
    backgroundColor: coresDaJanela().color,
    icon: renderer(ICONE),
    autoHideMenuBar: true,
    // Sem barra do sistema (como o Spotify): a tela vai até o topo e os botões de minimizar, maximizar e
    // fechar ficam por cima, na cor do fundo (--fundo); no Mac, as bolinhas sobre a lateral.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 11 } }
      : { titleBarOverlay: { ...coresDaJanela(), height: ALTURA_BARRA } }),
    webPreferences: { preload: renderer('preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  janela.loadFile(renderer('dist/index.html')); // gerado do React por "npm run telas"
  if (comecarMinimizada) janela.once('ready-to-show', () => janela?.minimize());
  // Fechar a janela só a esconde (o Solar fica no ícone perto do relógio); sair pelo menu do ícone para a casa junto.
  janela.on('close', (e) => {
    // Já escondida, o pedido de fechar vem de fora (o taskkill do instalador antigo): aí sai.
    if (saindo || !bandeja || !janela?.isVisible() || !fecharEsconde()) return;
    e.preventDefault();
    janela.hide();
    avisarQueFicaNaBandeja();
  });
  janela.on('session-end', () => { saindo = true; }); // o Windows desligando ou saindo da conta
  janela.on('closed', () => { janela = null; vista = null; vistaAtual = null; });
  janela.on('resize', () => enviar('janela:redimensionou'));
  if (DEV) janela.on('page-title-updated', (e, texto) => { e.preventDefault(); janela.setTitle(texto + ' (dev)'); });
}

// Na primeira vez que a janela some, um balão no ícone conta onde o Solar ficou (só uma vez).
function avisarQueFicaNaBandeja() {
  if (lerConfig()?.avisouBandeja || process.platform !== 'win32') return;
  salvarConfig({ avisouBandeja: true });
  bandeja?.displayBalloon({ title: 'Solar', content: t('O Solar continua aberto aqui, perto do relógio, e a casa segue ligada. Para sair, clique com o botão direito no ícone e em Sair.'), iconType: 'info' });
}
function criarBandeja() {
  const icone = nativeImage.createFromPath(renderer(ICONE)).resize({ width: 18, height: 18 });
  bandeja = new Tray(icone);
  bandeja.setToolTip('Solar');
  menuDaBandeja();
  bandeja.on('click', mostrar);
}
// O menu da bandeja, no idioma da tela (refeito quando ela diz outro).
function menuDaBandeja() {
  bandeja?.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('Abrir o Solar'), click: mostrar },
      { label: t('Abrir a casa no navegador'), click: () => { const c = lerConfig(); if (c?.haUrl) shell.openExternal(c.haUrl); } },
      { type: 'separator' },
      { label: t('Sair'), click: () => app.quit() },
    ]),
  );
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
    vista.setBackgroundColor('#00000000'); // até a central desenhar, aparece o giro da tela, atrás
    vista.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    vista.webContents.on('did-finish-load', () => { enviar('vista:pronta'); entrarSozinho(); });
  }
  janela.contentView.addChildView(vista);
  vista.setBounds(limites);
  if (vistaAtual === qual || vista.webContents.getURL()) enviar('vista:pronta'); // já estava aberta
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

// ---------- Atualização ----------

let versaoBaixada = ''; // a versão nova já baixada, à espera de reiniciar
// Procurar agora (Avançado, Versão), sem esperar as 6 h: 'em-dia', 'baixando' (achou e já baixa sozinho) ou 'pronta'.
ipcMain.handle('atualizacao:procurar', async () => {
  if (!app.isPackaged) return { ok: false, mensagem: t('O Solar do código não se atualiza por aqui: ele segue o que está na pasta.') };
  if (versaoBaixada) return { ok: true, estado: 'pronta', versao: versaoBaixada };
  try {
    const r = await autoUpdater.checkForUpdates();
    if (versaoBaixada) return { ok: true, estado: 'pronta', versao: versaoBaixada };
    return r?.isUpdateAvailable ? { ok: true, estado: 'baixando', versao: r.updateInfo.version } : { ok: true, estado: 'em-dia', versao: app.getVersion() };
  } catch (e) {
    console.log('atualização:', e.message);
    return { ok: false, mensagem: t('Não consegui procurar agora. Confira a internet e tente de novo.') };
  }
});
function iniciarAtualizacao() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.on('update-available', (i) => enviar('atualizacao', { estado: 'baixando', versao: i.version }));
  autoUpdater.on('update-downloaded', (i) => {
    versaoBaixada = i.version;
    enviar('atualizacao', { estado: 'pronta', versao: i.version });
  });
  autoUpdater.on('error', (e) => enviar('atualizacao', { estado: 'erro', mensagem: String(e?.message || e) }));
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600e3);
}

// Programa novo, casa com o pacote antigo: atualiza a casa sozinho (contêineres e configuração).
async function atualizarCasaSePreciso() {
  const config = lerConfig();
  if (!config?.instalado || rede.ehRede(config)) return;
  const instalada = await pilha.versaoInstalada(config.destino);
  if (instalada === app.getVersion()) return;
  try {
    enviar('casa:atualizando', { de: instalada, para: app.getVersion() });
    await pilha.instalar(config.destino, {}, (item) => enviar('instalar:log', item));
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
  if (rede.ehRede(c) && !(moradoresCache && permissoesCache)) {
    const d = await central.dadosDaCasa();
    moradoresCache = d.moradores;
    permissoesCache = d.permissoes;
  }
  if (!moradoresCache) moradoresCache = await lerMoradores(c.destino);
  if (!permissoesCache) permissoesCache = await lerPermissoes(c.destino);
  return { p: permissoesCache, eu: quemDaSessao(sessaoAtual()) };
}
// O morador de uma sessão (o cadastro de agora, se ainda está nele; um painel da casa não é morador).
function quemDaSessao(s) {
  const m = s && moradoresCache?.find((x) => x.id === s.moradorId);
  return m || (s ? { id: s.moradorId, nome: s.nome, perfil: s.perfil } : null);
}
async function souAdmin() {
  if (!lerConfig()?.instalado) return true; // instalação: quem instala é o administrador
  return (await contexto()).eu?.perfil === 'admin';
}
// Conectado a uma casa da rede, o administrador faz daqui só o que passa pela central.
const DE_LONGE = /^(rotinas:|dispositivos:acesso$|casa:esconder$|historico:ler$)/;
// Canal só de administrador.
function soAdmin(canal, fn) {
  ipcMain.handle(canal, async (...a) => {
    if (!(await souAdmin())) throw new Error(t('Só um administrador pode fazer isso.'));
    if (rede.ehRede(lerConfig()) && !DE_LONGE.test(canal)) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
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
  const { ultimaLista, licencaEstado, celulares, codigosDePainel, ...resto } = c; // celulares: o resumo das sessões dos celulares
  return resto;
};

// O idioma que quem entrou escolheu em Meu perfil: o deste Solar ou, sem ele, o do moradores.json ('' = o do aparelho).
const idiomaEscolhido = (c, sessao) => {
  const quem = sessao?.moradorId || sessao?.nome || '';
  return (quem && (c.idiomas?.[quem] || (moradoresCache || []).find((m) => m.id === sessao.moradorId)?.idioma)) || '';
};
// O idioma da tela do computador (a tela diz ao abrir): as mensagens que não vêm de um celular saem nele.
let idiomaDaTela = '';
usarIdioma(() => idiomaDaTela || app.getLocale());
ipcMain.handle('idioma:aparelho', (_e, idioma) => {
  const antes = idiomaDaTela;
  idiomaDaTela = Object.hasOwn(IDIOMAS, idioma) ? idioma : '';
  if (antes !== idiomaDaTela) menuDaBandeja();
});
ipcMain.handle('estado', () => ({
  config: { ...semSegredos(lerConfig()), idioma: idiomaEscolhido(lerConfig() || {}, lerConfig()?.sessao) },
  versao: app.getVersion(),
  plataforma: process.platform,
  dev: DEV, // a tela troca o ícone
}));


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
  return { ok: r.codigo === 0, mensagem: r.codigo === 0 ? t('Chaves salvas e serviços reaplicados.') : r.erro };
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

// ---------- Casa que já existe na rede ----------
// Antes de instalar, o Solar procura outra casa do Solar na rede. Achou: conecta nela, sem chave e sem
// instalar de novo; cada um entra com o login de morador.
const soAntesDeInstalar = () => {
  if (lerConfig()?.instalado) throw new Error(t('Este Solar já tem uma casa.'));
};
ipcMain.handle('rede:procurar', () => {
  soAntesDeInstalar();
  return rede.procurarCasas();
});
ipcMain.handle('rede:conectar', async (_e, endereco) => {
  soAntesDeInstalar();
  try {
    const a = await rede.casaEm(endereco);
    // Esta casa foi deixada há menos de 12 h: volta com quem estava dentro, sem pedir o login.
    const casasLembradas = valendo(lerSegredos().casasLembradas);
    const volta = casasLembradas[a.id];
    delete casasLembradas[a.id];
    salvarSegredos({ casasLembradas, ...(volta && { refresh_token: volta.refresh_token || '', lembrados: volta.lembrados || {} }) });
    salvarConfig({ instalado: true, casa: volta?.casa || a.casa, assistente: volta?.assistente || '', haUrl: a.urls[0], haClientId: volta?.haClientId || '', ...(volta?.haUsuario && { haUsuario: volta.haUsuario }), sessao: volta?.sessao || null, destino: { tipo: 'rede', id: a.id, url: a.urls[0] } });
    acompanharRede();
    return { ok: true, entrou: Boolean(volta) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// A casa da rede pode estar desligada (o Solar dela fechado) ou mudar de endereço: confere de tempos em tempos.
let acompanhando = null;
let noAr = null;
let conferindoRede = false;
async function conferirRede() {
  const c = lerConfig();
  if (conferindoRede || !rede.ehRede(c)) return;
  conferindoRede = true;
  try {
    let ok = await responde(c.haUrl);
    if (!ok) {
      const url = (await rede.procurarCasas()).find((x) => x.id === c.destino.id)?.urls[0];
      if (url && rede.ehRede(lerConfig())) {
        salvarConfig({ haUrl: url, destino: { ...c.destino, url } });
        central.desconectar();
        ok = true;
      }
    }
    if (ok !== noAr) enviar('casa:ligada', ok ? {} : { erro: t('ela não respondeu. O Solar que cuida da casa está aberto?') });
    noAr = ok;
  } finally {
    conferindoRede = false;
  }
}
function acompanharRede() {
  clearInterval(acompanhando);
  noAr = null;
  acompanhando = setInterval(() => conferirRede().catch(() => {}), 30000);
  return conferirRede();
}
// Os moradores e as permissões mudaram: publica para os outros Solar da casa.
async function publicarDados() {
  const c = lerConfig();
  if (!c?.instalado || rede.ehRede(c)) return;
  if (!(await rede.anunciar(c.destino, c, app.getVersion()))) return;
  const { url, token } = await acessoAdmin();
  await integ.api(url, token, 'services/template/reload', {});
}
const abrirParaRede = () => {
  const { destino } = lerConfig();
  return rede.abrirParaRede(destino, pilha.portaHa(destino)).catch(() => {});
};

ipcMain.handle('instalar', async (_e, dados) => {
  const log = (item) => enviar('instalar:log', item);
  try {
    for (const a of await rede.procurarCasas()) {
      if (!(await rede.mesmoLugar(a, dados.destino))) throw new Error(t('A rede já tem um Solar: "{casa}". Volte ao começo e conecte nele, em vez de instalar outro.', { casa: a.casa }));
    }
    await instalarCasa(dados, log, (id, estado, extra) => enviar('instalar:etapa', { id, estado, ...extra }));
    publicarDados().catch(() => {});
    abrirParaRede();
    ligarPainel().catch((e) => console.log('painel:', e.message)); // o painel já vem ligado: os celulares acham a casa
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
    await pilha.instalar(c.destino, {}, (item) => enviar('instalar:log', item));
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

soAdmin('moradores:ler', async () => {
  const c = lerConfig();
  if (!c?.instalado) return moradoresParaTela([], c?.haDonoId);
  return moradoresParaTela(await lerMoradores(c.destino), c.haDonoId, perfisDaCasa(await lerPermissoes(c.destino)));
});
soAdmin('moradores:salvar', async (_e, daTela) => {
  const r = await salvarMoradoresCasa(daTela, { eu: (await contexto()).eu?.id });
  moradoresCache = null;
  publicarDados().catch(() => {});
  return r;
});
// ---------- Meu perfil ----------
// Cada um vê e muda só o próprio: nome, chaves pessoais (os segredos só ele vê, a tela só sabe se estão
// preenchidos), a senha do login e o que as permissões deixam. Perfil e login, só o administrador muda.
async function euMorador() {
  const { p, eu } = await contexto();
  const m = eu && moradoresCache?.find((x) => x.id === eu.id);
  if (!m) throw new Error(t('Este login não é de nenhum morador da casa.'));
  return { p, m };
}
ipcMain.handle('perfil:ler', async () => {
  try {
    const { p, m } = await euMorador();
    const perfis = perfisDaCasa(p);
    const admin = m.perfil === 'admin';
    const comodos = admin ? [] : comNivel((await painelDaCasa()).comodos, p, m, { todos: true });
    const lista = (n) => comodos.map((c) => ({ comodo: c.nome, nomes: c.itens.filter((i) => i.nivel === n).map((i) => i.nome) })).filter((c) => c.nomes.length);
    const regras = regrasDe(p, m);
    return {
      ok: true,
      rede: rede.ehRede(lerConfig()),
      nome: m.nome,
      login: m.usuario_ha || '',
      telegram: Boolean(String(m.telegram_chat || '').trim()),
      local: m.local_tempo || null,
      perfil: { id: m.perfil, nome: perfis[m.perfil]?.rotulo || m.perfil, descricao: perfis[m.perfil]?.descricao || '' },
      campos: CAMPOS_PESSOAIS.filter((c) => c.chave !== 'agendas').map(({ chave, rotulo, ajuda, segredo, multilinha }) => naTela({ chave, rotulo: chave === 'assistente' ? nt('Nome do seu mordomo') : rotulo, ajuda: chave === 'assistente' ? nt('O nome com que o seu bot próprio se apresenta. Em branco, o da assistente da casa.') : ajuda, segredo, multilinha })),
      valores: Object.fromEntries(CAMPOS_PESSOAIS.filter((c) => !c.segredo).map((c) => [c.chave, m[c.chave] || ''])),
      preenchidos: CAMPOS_PESSOAIS.filter((c) => c.segredo && m[c.chave]).map((c) => c.chave),
      permissoes: {
        admin,
        proprias: Boolean(p.moradores[m.id]),
        conjuntos: (regras.conjuntos || []).map((id) => p.conjuntos.find((c) => c.id === id)?.nome).filter(Boolean),
        controla: lista('controlar'),
        ve: lista('ver'),
        ocultos: comodos.reduce((n, c) => n + c.itens.filter((i) => i.nivel === 'oculto').length, 0),
      },
    };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('perfil:salvar', async (_e, valores) => {
  try {
    if (rede.ehRede(lerConfig())) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
    const { m } = await euMorador();
    const { agendas: _fora, ...resto } = valores || {}; // as agendas têm canais próprios (uma a uma)
    const r = await salvarMeuPerfil(m, resto);
    moradoresCache = null;
    publicarDados().catch(() => {});
    if (r.ok) {
      const nome = String(valores?.nome || '').trim();
      if (nome && nome !== sessaoAtual()?.nome) {
        if (peloCelular()) painel?.mudarSessao(sessaoAtual(), (s) => ({ ...s, nome }));
        else salvarConfig({ sessao: { ...lerConfig().sessao, nome } });
        enviar('sessao:mudou', {});
      }
    }
    return r;
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// As agendas do próprio morador, uma a uma: ver (nome e site, nunca o link), juntar novas e apagar uma só.
ipcMain.handle('perfil:agendas', async () => {
  try {
    const { m } = await euMorador();
    return { ok: true, agendas: await listaDeAgendas(m) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
async function gravarAgendas(m, texto) {
  const r = await salvarMeuPerfil(m, { agendas: texto }, { limpar: texto ? [] : ['agendas'] });
  moradoresCache = null;
  publicarDados().catch(() => {});
  if (!r.ok) throw new Error(r.mensagem);
}
ipcMain.handle('perfil:agendas-juntar', async (_e, texto) => {
  try {
    if (rede.ehRede(lerConfig())) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
    const { m } = await euMorador();
    const r = await comAgendasNovas(m, texto);
    if (r.novos) await gravarAgendas(m, r.texto);
    const entrou = r.novos ? `${r.novos === 1 ? 'Agenda adicionada' : `${r.novos} agendas adicionadas`}.` : 'Nenhuma agenda adicionada.';
    return { ok: r.novos > 0, mensagem: [entrou, ...r.problemas.map((p) => p + '.')].join(' '), novos: r.novos };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('perfil:agendas-apagar', async (_e, id) => {
  try {
    if (rede.ehRede(lerConfig())) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
    const { m } = await euMorador();
    await gravarAgendas(m, semAgenda(m, String(id || '')));
    return { ok: true, mensagem: t('Agenda apagada.') };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Página Hoje: as tarefas do Todoist de quem está usando (o token é dele, em Meu perfil). Sem token, a tela convida
// a colocar; no Solar conectado pela rede os segredos não vêm, então a tela só avisa.
async function tokenDoTodoist() {
  if (rede.ehRede(lerConfig())) return { rede: true };
  const { m } = await euMorador();
  return { m, token: String(m.todoist_token || '').trim() };
}
// Os lembretes (Telegram) das tarefas de um morador: ficam na casa, onde a assistente os lê.
async function lembretesDe(m) {
  try {
    return lembretes.limpar(JSON.parse((await lerDaCasa(lerConfig().destino, lembretes.arquivoDe(m.id))) || 'null'));
  } catch {
    return lembretes.limpar(null);
  }
}
const gravarLembretes = (m, d) => escreverNaCasa(lerConfig().destino, lembretes.arquivoDe(m.id), JSON.stringify(lembretes.limpar(d)) + '\n', { privado: true });
// A tarefa com os lembretes dela (para a tela).
const comLembretes = (lista, d) => {
  const por = lembretes.porTarefa(d);
  return lista.map((item) => ({ ...item, lembretes: por[item.id] || [] }));
};
const semTokenNaSaida = (e) => String(e?.name === 'TimeoutError' ? 'o Todoist não respondeu a tempo' : e?.message || e).replace(/Bearer \S+/g, '');
ipcMain.handle('hoje:tarefas', async () => {
  try {
    const { m, token, rede: deLonge } = await tokenDoTodoist();
    if (deLonge) return { ok: true, rede: true, tarefas: [] };
    if (!token) return { ok: true, semToken: true, tarefas: [] };
    const [lista, d] = await Promise.all([todoist.tarefas(token), lembretesDe(m)]);
    return { ok: true, tarefas: comLembretes(lista, d), telegram: Boolean(String(m.telegram_chat || '').trim()) };
  } catch (e) {
    return { ok: false, mensagem: t('Não deu para ler as tarefas: {erro}.', { erro: semTokenNaSaida(e) }) };
  }
});
// Criar (com um lembrete, se veio) e editar tudo numa tarefa (os lembretes dela passam a ser os que vieram).
ipcMain.handle('hoje:criar', async (_e, pedido) => {
  try {
    const { m, token } = await tokenDoTodoist();
    if (!token) throw new Error(t('sem o token do Todoist'));
    const quandos = pedido?.lembrete ? [pedido.lembrete] : [];
    if (quandos.length) lembretes.daTarefa(null, 'conferir', '', quandos); // hora ruim avisa antes de criar
    const item = await todoist.criar(token, pedido);
    if (item && quandos.length) await gravarLembretes(m, lembretes.daTarefa(await lembretesDe(m), item.id, item.texto, quandos));
    return { ok: true, tarefa: item && { ...item, lembretes: quandos.length ? lembretes.porTarefa(await lembretesDe(m))[item.id] || [] : [] } };
  } catch (e) {
    return { ok: false, mensagem: t('Não deu para criar: {erro}.', { erro: semTokenNaSaida(e) }) };
  }
});
ipcMain.handle('hoje:editar', async (_e, pedido) => {
  try {
    const { m, token } = await tokenDoTodoist();
    if (!token) throw new Error(t('sem o token do Todoist'));
    const quandos = Array.isArray(pedido?.lembretes) ? pedido.lembretes.slice(0, 20) : [];
    const antes = await lembretesDe(m);
    lembretes.daTarefa(antes, String(pedido?.id || 'x'), '', quandos); // hora ruim avisa antes de mudar o Todoist
    const item = await todoist.editar(token, pedido?.id, pedido);
    if (!item) throw new Error(t('o Todoist não devolveu a tarefa'));
    const d = lembretes.daTarefa(antes, item.id, item.texto, quandos);
    await gravarLembretes(m, d);
    return { ok: true, tarefa: comLembretes([item], d)[0] };
  } catch (e) {
    return { ok: false, mensagem: t('Não deu para salvar: {erro}.', { erro: semTokenNaSaida(e) }) };
  }
});
for (const [canal, fazer, falhou] of [
  ['hoje:concluir', todoist.concluir, 'concluir'],
  ['hoje:reabrir', todoist.reabrir, 'desfazer'],
])
  ipcMain.handle(canal, async (_e, id) => {
    try {
      const { m, token } = await tokenDoTodoist();
      if (!token) throw new Error(t('sem o token do Todoist'));
      await fazer(token, id);
      // Concluída, os lembretes dela saem (desfazer não os traz de volta).
      if (canal === 'hoje:concluir') {
        const d = await lembretesDe(m);
        if (d.lembretes.some((l) => l.tarefa === String(id))) await gravarLembretes(m, lembretes.semTarefa(d, id));
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, mensagem: t('Não deu para {falhou}: {erro}.', { falhou, erro: semTokenNaSaida(e) }) };
    }
  });

// Lazer (séries): a lista de cada morador fica na casa (series/<id>.json), lida no TMDB com o token dele.
const seriesGuardadas = new Map(); // morador -> dados (o arquivo, para não reler a casa a cada vez)
async function seriesDe(m) {
  if (!seriesGuardadas.has(m.id)) {
    let d = null;
    try {
      d = JSON.parse((await lerDaCasa(lerConfig().destino, series.arquivoDe(m.id))) || 'null');
    } catch {}
    seriesGuardadas.set(m.id, d || {});
  }
  return seriesGuardadas.get(m.id);
}
async function gravarSeries(m, d) {
  seriesGuardadas.set(m.id, d);
  await escreverNaCasa(lerConfig().destino, series.arquivoDe(m.id), JSON.stringify(d) + '\n', { privado: true });
}
// Spotify de cada morador (spotify.mjs): a conta fica nos segredos dele, com o Client ID do app que ele criou (o da
// casa, nas chaves, é opcional). Ligar abre o
// navegador do computador (a volta é no 127.0.0.1): no celular a tela só lê, comanda e manda ligar pelo computador.
const contaDoSpotify = async (id) => {
  const m = (await contexto(), moradoresCache?.find((x) => x.id === id));
  try {
    return m?.spotify ? JSON.parse(m.spotify) : null;
  } catch {
    return null;
  }
};
async function gravarContaDoSpotify(id, conta) {
  await definirSegredo(lerConfig().destino, id, 'spotify', conta ? JSON.stringify(conta) : '');
  const m = moradoresCache?.find((x) => x.id === id);
  if (m) m.spotify = conta ? JSON.stringify(conta) : '';
  if (!conta) spotify.esquecer(id);
}
const spotify = spotifyApi.criarSpotify({
  lerConta: contaDoSpotify,
  gravarConta: gravarContaDoSpotify,
  clientId: async () => String((await pilha.lerEnvDaCasa(lerConfig().destino).catch(() => ({}))).SPOTIFY_CLIENT_ID || '').trim(),
});
async function moradorDoSpotify() {
  if (rede.ehRede(lerConfig())) return { rede: true };
  const { m } = await euMorador();
  return { m };
}
const semTokenNoErro = (e) => String(e?.message || e).replace(/Bearer \S+|code=\S+|refresh_token=\S+/g, '');
ipcMain.handle('spotify:ler', async () => {
  try {
    const { m, rede: deLonge } = await moradorDoSpotify();
    if (deLonge) return { ok: true, rede: true };
    return { ok: true, ...(await spotify.estado(m.id)) };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
ipcMain.handle('spotify:aparelhos', async () => {
  try {
    const { m } = await euMorador();
    return { ok: true, aparelhos: await spotify.aparelhos(m.id) };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
ipcMain.handle('spotify:comando', async (_e, acao, valor) => {
  try {
    const { m } = await euMorador();
    await spotify.comando(m.id, String(acao), valor);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
ipcMain.handle('spotify:letra', async (_e, { musica, artistas, album, duracaoS } = {}) => {
  if (!musica) return { ok: true, letra: null };
  return { ok: true, letra: await spotifyApi.letraDe(String(musica).slice(0, 200), String(artistas || '').slice(0, 200), String(album || '').slice(0, 200), Number(duracaoS) || 0) };
});
// Ligar: com o Client ID do app que a pessoa criou no passo a passo (fica guardado com a conta dela) ou, sem ele, o da
// casa, se houver.
ipcMain.handle('spotify:ligar', async (_e, pedido = {}) => {
  try {
    const { m, rede: deLonge } = await moradorDoSpotify();
    if (deLonge) return { ok: false, mensagem: t('O Spotify se liga no Solar que cuida da casa.') };
    // Ligar de novo (permissão nova): com o app de antes, guardado com a conta.
    const proprio = String(pedido?.renovar ? (await contaDoSpotify(m.id))?.clientId || '' : pedido?.clientId || '').trim();
    if (proprio && !/^[0-9a-f]{32}$/i.test(proprio)) return { ok: false, mensagem: t('O Client ID tem 32 letras e números (de 0 a 9 e de a a f). Confira o que foi copiado.') };
    const clientId = proprio || String((await pilha.lerEnvDaCasa(lerConfig().destino)).SPOTIFY_CLIENT_ID || '').trim();
    if (!clientId) return { ok: false, mensagem: t('Falta o Client ID do seu app do Spotify.') };
    const conta = { ...(await spotifyApi.entrar({ clientId, abrir: (u) => shell.openExternal(u) })), ...(proprio ? { clientId: proprio } : {}) };
    await gravarContaDoSpotify(m.id, conta);
    spotify.esquecer(m.id);
    return { ok: true, conta: conta.nome };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
ipcMain.handle('spotify:desligar', async () => {
  try {
    const { m } = await euMorador();
    await gravarContaDoSpotify(m.id, null);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
// Gmail de cada morador (gmail.mjs), só leitura: a conta fica nos segredos dele, com a chave do app que ele criou no
// Google Cloud pelo passo a passo de Meu perfil. Ligar abre o navegador do computador (a volta é no 127.0.0.1).
const contaDoGmail = async (id) => {
  const m = (await contexto(), moradoresCache?.find((x) => x.id === id));
  try {
    return m?.gmail ? JSON.parse(m.gmail) : null;
  } catch {
    return null;
  }
};
async function gravarContaDoGmail(id, conta) {
  await definirSegredo(lerConfig().destino, id, 'gmail', conta ? JSON.stringify(conta) : '');
  const m = moradoresCache?.find((x) => x.id === id);
  if (m) m.gmail = conta ? JSON.stringify(conta) : '';
  gmail.esquecer(id);
}
const gmail = gmailApi.criarGmail({ lerConta: contaDoGmail, gravarConta: gravarContaDoGmail });
ipcMain.handle('gmail:ler', async (_e, { forcar } = {}) => {
  try {
    if (rede.ehRede(lerConfig())) return { ok: true, rede: true };
    if (sessaoAtual()?.painelId) return { ok: true, semConta: true }; // o painel da casa não é de ninguém
    const { m } = await euMorador();
    return { ok: true, ...(await gmail.ler(m.id, { forcar: Boolean(forcar) })) };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
ipcMain.handle('gmail:ligar', async (_e, pedido = {}) => {
  try {
    if (peloCelular()) return { ok: false, mensagem: t('O Gmail se liga pelo Solar do computador.') };
    if (rede.ehRede(lerConfig())) return { ok: false, mensagem: t('O Gmail se liga no Solar que cuida da casa.') };
    const { m } = await euMorador();
    const clientId = String(pedido?.clientId || '').trim();
    const segredo = String(pedido?.segredo || '').trim();
    if (!gmailApi.ehIdDoGoogle(clientId)) return { ok: false, mensagem: t('O ID do cliente termina em .apps.googleusercontent.com. Confira o que foi copiado.') };
    if (!gmailApi.ehSegredoDoGoogle(segredo)) return { ok: false, mensagem: t('A chave secreta começa com GOCSPX-. Confira o que foi copiado.') };
    const conta = await gmailApi.entrar({ clientId, segredo, abrir: (u) => shell.openExternal(u) });
    await gravarContaDoGmail(m.id, conta);
    return { ok: true, email: conta.email };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
// O jeito fácil: o e-mail e a senha de app (gmail.mjs, lerPorSenha). Confere entrando antes de guardar.
ipcMain.handle('gmail:ligar-senha', async (_e, pedido = {}) => {
  try {
    if (rede.ehRede(lerConfig())) return { ok: false, mensagem: t('O Gmail se liga no Solar que cuida da casa.') };
    if (sessaoAtual()?.painelId) return { ok: false, mensagem: t('O painel da casa não tem Gmail.') };
    const { m } = await euMorador();
    const email = String(pedido?.email || '').trim().toLowerCase();
    const senha = gmailApi.senhaDeApp(pedido?.senha);
    if (!gmailApi.ehEmail(email)) return { ok: false, mensagem: t('Confira o e-mail: ele precisa ser como nome@gmail.com.') };
    if (!gmailApi.ehSenhaDeApp(senha)) return { ok: false, mensagem: t('A senha de app tem 16 letras (o Google mostra em 4 grupos de 4). Confira o que foi copiado.') };
    await gmailApi.lerPorSenha({ email, senha }, { soEntrar: true });
    await gravarContaDoGmail(m.id, { tipo: 'senha', email, senha });
    return { ok: true, email };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
ipcMain.handle('gmail:desligar', async () => {
  try {
    const { m } = await euMorador();
    await gravarContaDoGmail(m.id, null);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: semTokenNoErro(e) };
  }
});
// O computador da casa visto do celular (computador.mjs): as métricas e os processos são de administrador; a mídia
// do Windows e a bateria do Bluetooth, de quem está na casa.
const computador = criarComputador();
soAdmin('computador:ler', async () => {
  try {
    const [metricas, midia] = await Promise.all([computador.metricas(), computador.midia()]);
    return { ok: true, windows: computador.windows, ...metricas, midia };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// A casa vista do Computador do celular: os contêineres (a central e a assistente), com o estado de cada um, e o
// reiniciar de um deles (com a confirmação na tela). Só administrador; no Solar conectado pela rede, nada (soAdmin).
const NOME_DO_SERVICO = { homeassistant: nt('Central da casa'), assistente: nt('Assistente') };
soAdmin('computador:casa', async () => {
  try {
    const c = lerConfig();
    if (!c?.instalado) return { ok: true, servicos: [] };
    const s = await pilha.status(c.destino);
    if (s.erro) return { ok: false, mensagem: t('Sem resposta do Docker.') };
    return { ok: true, servicos: s.servicos.map((x) => ({ id: x.nome, nome: NOME_DO_SERVICO[x.nome] || x.nome, estado: x.estado, saude: x.saude, status: x.status })) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
soAdmin('computador:reiniciar-servico', async (_e, servico) => {
  try {
    const c = lerConfig();
    const s = await pilha.status(c.destino);
    if (!s.servicos.some((x) => x.nome === servico)) throw new Error(t('Esse serviço não existe na casa.'));
    const r = await pilha.acao(c.destino, 'reiniciar', String(servico));
    if (r.codigo !== 0) throw new Error(t('O Docker não reiniciou.'));
    console.log('casa:', `${servico} reiniciado pelo Computador do celular`);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Encerrar um programa da lista (com a confirmação na tela): só administrador, e nunca o que segura o sistema ou a casa.
soAdmin('computador:encerrar', async (_e, nome) => {
  try {
    await computador.encerrar(String(nome || ''));
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('computador:midia', async () => {
  try {
    return { ok: true, windows: computador.windows, midia: await computador.midia() };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('computador:acao', async (_e, acao) => {
  try {
    await computador.acaoDeMidia(String(acao));
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Os gráficos do som no Spotify do celular: o espectro do que sai nas caixas deste computador, só enquanto um
// celular pede (a cada 2 s). Os quadros vão só aos celulares, pelo canal de avisos do painel.
ipcMain.handle('computador:espectro', () => ({ ok: true, windows: computador.espectro((f) => painel?.avisar('computador:espectro', { f })) }));
// Esquecer (desparear) um aparelho Bluetooth do computador: só administrador, com a confirmação na tela.
soAdmin('computador:esquecer-bluetooth', async (_e, nome) => {
  try {
    return { ok: true, quantos: await computador.esquecerBluetooth(String(nome || '')) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('computador:bluetooth', () => ({ ok: true, windows: computador.windows, aparelhos: computador.bluetooth() }));

async function comTmdb() {
  if (rede.ehRede(lerConfig())) return { rede: true };
  const { m } = await euMorador();
  return { m, token: String(m.tmdb_token || '').trim() };
}
const erroSemSegredo = (e) => String(e?.message || e).replace(/api_key=\w+|Bearer \S+/g, '');
ipcMain.handle('series:ler', async (_e, { forcar = false } = {}) => {
  try {
    const { m, token, rede: deLonge } = await comTmdb();
    if (deLonge) return { ok: true, rede: true };
    if (!token) return { ok: true, semToken: true };
    const antes = await seriesDe(m);
    const { dados, erro } = await series.atualizar(token, antes, { forcar: Boolean(forcar) });
    if (JSON.stringify(dados) !== JSON.stringify(antes)) await gravarSeries(m, dados);
    return { ok: true, ...series.paraTela(dados, erro) };
  } catch (e) {
    return { ok: false, mensagem: erroSemSegredo(e) };
  }
});
ipcMain.handle('series:procurar', async (_e, nome) => {
  try {
    const { token } = await comTmdb();
    if (!token) throw new Error(t('sem o token do TMDB'));
    return { ok: true, achadas: await series.procurar(token, nome) };
  } catch (e) {
    return { ok: false, mensagem: t('Não deu para procurar: {erro}.', { erro: erroSemSegredo(e) }) };
  }
});
ipcMain.handle('series:seguir', async (_e, serie) => {
  try {
    const { m, token } = await comTmdb();
    if (!token) throw new Error(t('sem o token do TMDB'));
    const { dados, erro } = await series.atualizar(token, series.comSerie(await seriesDe(m), serie));
    await gravarSeries(m, dados);
    return { ok: true, mensagem: erro ? t('Acompanhando {nome}; os detalhes vêm na próxima leitura ({erro}).', { nome: serie.nome, erro }) : t('Acompanhando {nome}.', { nome: serie.nome }), ...series.paraTela(dados, erro) };
  } catch (e) {
    return { ok: false, mensagem: erroSemSegredo(e) };
  }
});
ipcMain.handle('series:largar', async (_e, id) => {
  try {
    const { m } = await comTmdb();
    if (!m) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
    const dados = series.semSerie(await seriesDe(m), id);
    await gravarSeries(m, dados);
    return { ok: true, ...series.paraTela(dados, null) };
  } catch (e) {
    return { ok: false, mensagem: erroSemSegredo(e) };
  }
});

// O local do tempo: procurar a cidade pelo nome e escolher (ou voltar ao da casa, com null).
ipcMain.handle('perfil:local-buscar', async (_e, texto) => {
  try {
    return { ok: true, lugares: await buscarLugares(texto) };
  } catch (e) {
    return { ok: false, mensagem: t('Não deu para procurar agora ({erro}).', { erro: e.message }) };
  }
});
ipcMain.handle('perfil:local-ponto', async (_e, latitude, longitude) => {
  try {
    return { ok: true, lugar: await nomeDoPonto(latitude, longitude) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('perfil:local', async (_e, lugar) => {
  try {
    if (rede.ehRede(lerConfig())) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
    const { m } = await euMorador();
    const local = localLimpo(lugar);
    await definirLocal(lerConfig().destino, m.id, local);
    moradoresCache = null;
    enviar('casa:recarregar', {});
    return { ok: true, mensagem: local ? t('Seu local agora é {nome}: o tempo e os cinemas seguem ele.', { nome: local.nome }) : t('Seu local voltou a ser o da casa.') };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// O fundo de tela de cada morador, um para o computador e outro para o celular (o painel): fica na configuração deste
// Solar, porque é jeito de ver, não dado da casa. Sem escolha, o animado.
const FUNDOS = ['animado', 'preto', 'branco'];
ipcMain.handle('perfil:fundo', (_e, { onde, fundo } = {}) => {
  const sessao = sessaoAtual();
  if (!sessao) return { ok: false, mensagem: t('Entre primeiro.') };
  if (!['pc', 'celular'].includes(onde) || !FUNDOS.includes(fundo)) return { ok: false, mensagem: t('Fundo desconhecido.') };
  const quem = sessao.moradorId || sessao.nome;
  const fundos = lerConfig().fundos || {};
  salvarConfig({ fundos: { ...fundos, [quem]: { ...fundos[quem], [onde]: fundo } } });
  pintarJanela();
  enviar('sessao:mudou', {});
  return { ok: true };
});
// O idioma de cada morador ('' = o do aparelho): neste Solar, para as telas, e no moradores.json, para a assistente falar
// nele no Telegram (no Solar conectado pela rede, só o daqui).
ipcMain.handle('perfil:idioma', async (_e, idioma) => {
  const sessao = sessaoAtual();
  if (!sessao) return { ok: false, mensagem: t('Entre primeiro.') };
  const valor = Object.hasOwn(IDIOMAS, idioma) ? idioma : '';
  const quem = sessao.moradorId || sessao.nome;
  const idiomas = { ...(lerConfig().idiomas || {}) };
  if (valor) idiomas[quem] = valor;
  else delete idiomas[quem];
  salvarConfig({ idiomas });
  if (sessao.moradorId && !rede.ehRede(lerConfig())) {
    await definirPreferencias(lerConfig().destino, sessao.moradorId, { idioma: valor }).then(() => { moradoresCache = null; }).catch(() => {});
  }
  enviar('sessao:mudou', {});
  return { ok: true };
});
ipcMain.handle('perfil:senha', async (_e, { atual, nova } = {}) => {
  try {
    const { m } = await euMorador();
    if (!m.usuario_ha) throw new Error(t('Você ainda não tem login: peça a um administrador para criar, em Moradores.'));
    if (String(nova || '').length < 8) throw new Error(t('A senha nova precisa de pelo menos 8 caracteres.'));
    if (nova === atual) throw new Error(t('A senha nova é igual à atual.'));
    await trocarSenha(lerConfig().haUrl, m.usuario_ha, String(atual || ''), String(nova));
    return { ok: true, mensagem: t('Senha trocada. Use a nova no Solar e no app da casa.') };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

// ---------- Agenda ----------
let feriadosDaCasa = null;
const feriadosLocais = () => (feriadosDaCasa ??= criarFeriados({ pasta: path.join(app.getPath('userData'), 'feriados') }));
// A busca das cidades dos feriados (Meu perfil), na lista de municípios do IBGE.
ipcMain.handle('feriados:buscar', async (_e, texto) => {
  try {
    return { ok: true, cidades: await feriadosLocais().buscar(String(texto || '').slice(0, 60)) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// A de quem está usando: os links .ics dele (Meu perfil), lidos aqui (agenda.mjs). Ninguém vê a agenda de outro.
// O painel da casa não é de ninguém: mostra as agendas de quem pediu em Meu perfil (cada uma com o nome do dono) e os
// feriados de todas as cidades dos moradores, uma vez só.
async function agendaDoPainel(inicio, fim, forcar) {
  await contexto();
  const todos = moradoresCache || [];
  const agendas = [];
  const eventos = [];
  for (const m of todos.filter((x) => x.agendaNoPainel === true)) {
    const r = await agendaDe(m, inicio, fim, { forcar }).catch(() => null);
    if (!r) continue;
    agendas.push(...r.agendas.filter((a) => a.id !== 'feriados').map((a) => ({ ...a, nome: `${a.nome} (${m.nome})` })));
    eventos.push(...r.eventos.filter((e) => e.agenda !== 'feriados'));
  }
  const nacionais = feriados(inicio, fim);
  const cidades = [...new Set(todos.flatMap((m) => m.feriadosCidades || []))].map(lerCidade);
  const juntos = await feriadosLocais().juntar(nacionais, cidades, inicio, fim).catch(() => nacionais);
  return { agendas: [...agendas, { id: 'feriados', nome: 'Feriados' }], eventos: [...eventos, ...juntos].sort((a, b) => a.inicio - b.inicio || a.fim - b.fim) };
}
ipcMain.handle('agenda:eventos', async (_e, { de, ate, forcar } = {}) => {
  try {
    if (rede.ehRede(lerConfig())) return { ok: true, agendas: [], eventos: feriados(Number(de), Number(ate)), semLinks: true, rede: true };
    const inicio = Number(de) || Date.now();
    const fim = Math.min(Number(ate) || inicio + 7 * 864e5, inicio + 400 * 864e5);
    if (sessaoAtual()?.painelId) return { ok: true, ...(await agendaDoPainel(inicio, fim, Boolean(forcar))), semLinks: false, painel: true };
    const { m } = await euMorador();
    const r = await agendaDe(m, inicio, fim, { forcar: Boolean(forcar) });
    // Os feriados das cidades da pessoa (Meu perfil) juntos aos nacionais, numa agenda só.
    const nacionais = r.eventos.filter((e) => e.agenda === 'feriados');
    const juntos = await feriadosLocais().juntar(nacionais, (m.feriadosCidades || []).map(lerCidade), inicio, fim).catch(() => nacionais);
    r.eventos = [...r.eventos.filter((e) => e.agenda !== 'feriados'), ...juntos].sort((a, b) => a.inicio - b.inicio || a.fim - b.fim);
    return { ok: true, ...r, semLinks: !linksDe(m).length };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

// Tira um morador da casa na hora (com a confirmação da tela): os outros ficam como estão no disco.
soAdmin('moradores:remover', async (_e, id) => {
  const c = lerConfig();
  const atuais = await lerMoradores(c.destino);
  const quem = atuais.find((m) => m.id === id);
  if (!quem) return { ok: false, mensagem: t('Esse morador não está mais na casa.') };
  const r = await salvarMoradoresCasa([], { eu: (await contexto()).eu?.id, remover: [id] });
  if (r.ok) painel?.esquecer((s) => s.moradorId === id); // os celulares dele saem junto
  moradoresCache = null;
  permissoesCache = null;
  publicarDados().catch(() => {});
  return r.ok ? { ...r, mensagem: t('{nome} saiu da casa: login, Pessoa, segredos e Telegram cortados{aviso}.', { nome: quem.nome, aviso: r.aviso || '' }) } : r;
});

// ---------- Telegram de cada morador ----------
// O link de uso único (telegram.mjs). Cada um liga o próprio; o administrador pode gerar o de outro morador para
// ele abrir no celular. Só no Solar que cuida da casa: é ele que grava na casa.
async function quemDoTelegram(id) {
  const c = lerConfig();
  if (rede.ehRede(c)) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
  const { eu } = await contexto();
  if (!eu) throw new Error(t('Entre no Solar primeiro.'));
  const alvo = id || eu.id;
  if (alvo !== eu.id && eu.perfil !== 'admin') throw new Error(t('Cada um liga o próprio Telegram.'));
  const m = (await lerMoradores(c.destino)).find((x) => x.id === alvo);
  if (!m) throw new Error(t('Salve o morador antes de ligar o Telegram dele.'));
  return { c, m };
}
const comErroTelegram = (fn) => async (_e, ...a) => {
  try {
    return { ok: true, ...(await fn(...a)) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
};
ipcMain.handle('telegram:estado', comErroTelegram(async (id) => {
  const { c, m } = await quemDoTelegram(id);
  const temBot = Boolean((await pilha.lerEnvDaCasa(c.destino)).TELEGRAM_TOKEN);
  return { ligado: Boolean(m.telegram_chat), temBot, nome: m.nome };
}));
ipcMain.handle('telegram:convite', comErroTelegram(async (id) => {
  const { c, m } = await quemDoTelegram(id);
  const token = (await pilha.lerEnvDaCasa(c.destino)).TELEGRAM_TOKEN;
  if (!token) throw new Error(t('A casa ainda não tem o bot do Telegram: o administrador coloca o token em Avançado, Chaves.'));
  const bot = await tg.nomeDoBot(token);
  const link = tg.linkDoConvite(bot, await tg.criarConvite(c.destino, m.id));
  return { link, bot, qr: await QRCode.toDataURL(link, { width: 260, margin: 2 }), minutos: tg.VALIDADE_MS / 60e3 };
}));
ipcMain.handle('telegram:desligar', comErroTelegram(async (id) => {
  const { c, m } = await quemDoTelegram(id);
  await tg.ligarTelegram(c.destino, m.id, '');
  moradoresCache = null;
  return {};
}));
// A assistente diz que um link foi usado: o Solar confere o convite e grava o chat no morador.
async function telegramUsado({ resumo, chat }) {
  const c = lerConfig();
  if (rede.ehRede(c) || !resumo || !/^-?\d{1,20}$/.test(String(chat || ''))) return;
  const morador = await tg.usarConvite(c.destino, String(resumo));
  if (!morador) return;
  const m = await tg.ligarTelegram(c.destino, morador, String(chat));
  moradoresCache = null;
  enviar('telegram:ligado', { id: m.id, nome: m.nome });
}

// Um administrador deixou entrar pelo bot alguém de fora: o Solar que cuida da casa cria o morador (e o login, se a
// pessoa escolheu um) e liga o Telegram dele. Recusado, a assistente fica sabendo pelo .erro e avisa todo mundo.
let criandoPeloBot = Promise.resolve();
function moradorPeloBot({ id }) {
  const c = lerConfig();
  id = tg.idDoPedido(id);
  if (!id || !c?.destino || rede.ehRede(c)) return;
  criandoPeloBot = criandoPeloBot.then(async () => {
    const pedido = await tg.lerPedido(c.destino, id);
    if (!pedido) return; // já tratado (ou o evento repetiu)
    try {
      const atuais = await lerMoradores(c.destino);
      if (atuais.some((m) => m.id === id)) return;
      const perfis = perfisDaCasa(await lerPermissoes(c.destino));
      const novo = tg.moradorDoPedido(pedido, { id, perfis, nomes: atuais.map((m) => m.nome), logins: atuais.map((m) => m.usuario_ha).filter(Boolean) });
      if (!novo) throw new Error(t('o perfil não existe mais ou o login já é de alguém'));
      const r = await salvarMoradoresCasa([...atuais.map((m) => ({ id: m.id, nome: m.nome })), novo.morador]);
      if (!r.ok) throw new Error(r.mensagem);
      await tg.ligarTelegram(c.destino, id, novo.chat);
      moradoresCache = null;
    } catch (e) {
      await tg.recusarPedido(c.destino, id, e.message).catch(() => {});
    }
  });
}

// Um aparelho mudou: avisa a tela, com o nível de quem está usando.
async function itemMudou(item) {
  const { p, eu } = await contexto();
  const de = (quem) => (item.dominio === 'person' ? 'ver' : nivel(p, quem, item));
  const n = de(eu);
  if (n !== 'oculto') janela?.webContents.send('casa:item', { ...item, nivel: n });
  // Cada celular com o nível de quem está nele (não o de quem está no computador): o oculto para ele não vai.
  painel?.avisarCada('casa:item', (sessao) => {
    const k = de(quemDaSessao(sessao));
    return k === 'oculto' ? null : { ...item, nivel: k };
  });
}
// Pote de ração e caixa de areia (pela nuvem da Tuya), junto dos aparelhos da central.
const pets = criarPets({
  chaves: () => pilha.lerEnvDaCasa(lerConfig().destino),
  tipos: () => lerConfig()?.tuyaTipos || {},
  guardarTipos: (tuyaTipos) => salvarConfig({ tuyaTipos }),
  mudou: itemMudou,
  novos: () => enviar('casa:recarregar'),
});
// A casa registra o uso de cada banheiro e pote reconhecido (gráficos e rotinas de aviso). Casa antiga: tenta de novo depois.
let petsContados = '';
let tentarPetsEm = 0;
async function contarPets(daTuya) {
  const c = lerConfig();
  if (rede.ehRede(c)) return;
  const tipos = c.tuyaTipos || {};
  const de = (tipo) => daTuya.filter((a) => tipos[a.ref] === tipo).map((a) => ({ ref: a.ref, nome: a.nome }));
  const pets = { banheiros: de('caixa'), potes: de('pote') };
  const chave = JSON.stringify(pets);
  if (chave === petsContados || Date.now() < tentarPetsEm) return;
  tentarPetsEm = Date.now() + 60e3;
  const r = await garantirPets(c.destino, pets);
  if (r === 'antiga') return;
  if (r === 'mudou') await central.relerSensores();
  petsContados = chave;
}
// Sem a nuvem da Tuya, a casa aparece do mesmo jeito, só sem o pote e a caixa.
async function painelDaCasa() {
  const painel = await central.painel();
  contarPets(painel.daTuya).catch(() => {});
  return { ...painel, comodos: await pets.juntar(painel.comodos, painel.daTuya).catch(() => painel.comodos) };
}

// Tela Casa do Solar: a central (HA) pela API, sem a interface dela.
ipcMain.handle('casa:painel', async () => {
  try {
    const painel = await painelDaCasa();
    const { p, eu } = await contexto();
    const admin = eu?.perfil === 'admin';
    let comodos = comNivel(painel.comodos, p, eu);
    if (COPIA_IMPRESSORA) comodos = comodos.map((c) => ({ ...c, itens: c.itens.flatMap((i) => (i.dominio === 'impressora' ? [i, copiaDe(i)] : [i])) }));
    const listas = await listasVisiveis().then((l) => l.length, () => 0); // o sublink Compras só aparece com alguma
    return { ok: true, admin, rede: rede.ehRede(lerConfig()), moradores: painel.moradores, comodos, escondidos: admin ? painel.escondidos : [], listas };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Comandos de aparelho: só quem controla (a tela também esconde, mas quem barra é aqui).
function comandoDeAparelho(canal, fn) {
  ipcMain.handle(canal, async (_e, entityId, ...resto) => {
    try {
      const { p, eu } = await contexto();
      // A luz e os botões de uma impressora 3D seguem a permissão da impressora (o aparelho em Dispositivos).
      const aparelho = central.aparelhoDaEntidade(entityId);
      const item = aparelho !== entityId ? { id: aparelho, comodo: central.comodoDoAparelho(aparelho), dominio: 'impressora' } : { id: entityId, comodo: pets.comodo(entityId) ?? central.comodoDoAparelho(entityId) };
      if (nivel(p, eu, item) !== 'controlar')
        return { ok: false, mensagem: t('Você não tem permissão para comandar este aparelho.') };
      await fn(entityId, ...resto);
      return { ok: true };
    } catch (e) {
      return { ok: false, mensagem: e.message };
    }
  });
}
comandoDeAparelho('casa:comando', (id, quer) => central.comando(id, quer));
comandoDeAparelho('casa:luz', (id, ajuste) => central.ajustarLuz(id, ajuste));
// Todas as luzes que a pessoa comanda: ligar ou apagar todas, ou o mesmo brilho, tom ou cor nas acesas.
ipcMain.handle('casa:luzes', async (_e, ajuste) => {
  try {
    const { p, eu } = await contexto();
    const ids = central.luzesDaCasa().filter((l) => nivel(p, eu, { id: l.id, comodo: central.comodoDoAparelho(l.id) }) === 'controlar').map((l) => l.id);
    return { ok: true, n: await central.ajustarLuzes(ids, ajuste || {}) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
comandoDeAparelho('casa:pet', (id, acao, valor) => {
  if (acao === 'alimentar') return pets.alimentar(id, valor);
  if (acao === 'limpar') return pets.limpar(id, valor);
  if (acao === 'pesar') return pets.pesar(id);
  throw new Error(t('Pedido desconhecido.'));
});
// Câmera do pote, para quem vê o aparelho. A tela dá uma chave a cada conexão; os eventos da central voltam com ela.
const cameras = new Map(); // chave -> { entidade, sub, sessao, guardados, dono }
function fecharCameraDe(chave) {
  const c = cameras.get(chave);
  if (!c) return;
  cameras.delete(chave);
  if (c.sub) central.fecharCamera(c.sub);
}
ipcMain.handle('casa:camera-abrir', async (e, id, chave, oferta) => {
  try {
    const { p, eu } = await contexto();
    if (nivel(p, eu, { id, comodo: pets.comodo(id) }) === 'oculto') return { ok: false, mensagem: t('Você não tem permissão para ver este aparelho.') };
    const entidade = pets.cameraDe(id);
    if (!entidade) return { ok: false, mensagem: t('Este aparelho não tem câmera.') };
    const tela = e.sender;
    const c = { entidade, sub: 0, sessao: '', guardados: [], tela };
    cameras.set(String(chave), c);
    if (!tela.solarCameras) {
      tela.solarCameras = true; // ao recarregar ou fechar a tela, as conexões dela fecham
      const limpar = () => { for (const [k, x] of cameras) if (x.tela === tela) fecharCameraDe(k); };
      tela.on('destroyed', limpar);
      tela.on('did-start-navigation', limpar);
    }
    c.sub = await central.abrirCamera(entidade, String(oferta), (ev) => {
      if (ev.type === 'session') {
        c.sessao = ev.session_id;
        for (const x of c.guardados.splice(0)) central.candidatoDaCamera(entidade, c.sessao, x).catch(() => {});
      }
      if (!tela.isDestroyed()) tela.send('casa:camera', { chave, tipo: ev.type, resposta: ev.answer, candidato: ev.candidate, mensagem: ev.message });
    });
    if (!cameras.has(String(chave))) central.fecharCamera(c.sub); // a tela desistiu enquanto a central respondia
    return { ok: true };
  } catch (e) {
    cameras.delete(String(chave));
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('casa:camera-candidato', async (_e, chave, candidato) => {
  const c = cameras.get(String(chave));
  if (!c) return;
  if (!c.sessao) return void c.guardados.push(candidato);
  await central.candidatoDaCamera(c.entidade, c.sessao, candidato).catch(() => {});
});
ipcMain.handle('casa:camera-fechar', (_e, chave) => fecharCameraDe(String(chave)));
// Uso do banheiro ou do pote dos pets: para quem vê o aparelho.
ipcMain.handle('casa:pet-uso', async (_e, id) => {
  try {
    const { p, eu } = await contexto();
    if (nivel(p, eu, { id, comodo: pets.comodo(id) }) === 'oculto') return { ok: false, mensagem: t('Você não tem permissão para ver este aparelho.') };
    const { ref, dominio } = pets.doPet(id);
    return { ok: true, ...(await (dominio === 'pote' ? central.usoDoPote(ref) : central.usoDoBanheiro(ref))) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// A tela pede de tempos em tempos: a nuvem da Tuya não avisa quando algo muda.
ipcMain.handle('casa:pets', () => pets.reler().catch(() => {}));
soAdmin('casa:esconder', async (_e, id, sim) => {
  try {
    await central.esconder(id, Boolean(sim));
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// O local do tempo de quem está usando (Meu perfil); sem ele, o da casa (a previsão da central).
const localDeQuemUsa = async () => (await contexto().catch(() => ({}))).eu?.local_tempo || null;
ipcMain.handle('casa:tempo', async () => {
  try {
    const local = await localDeQuemUsa();
    const tempo = local ? await tempoDoLugar(local) : await central.tempo();
    // O nascer e o pôr do sol de cada dia (a página do Tempo mostra no dia e na hora escolhida).
    const lugar = local || (tempo?.dias?.length ? await central.lugarDaCasa().catch(() => null) : null);
    if (tempo?.dias && lugar) tempo.dias = tempo.dias.map((d) => ({ ...d, ...solDoDia(lugar.latitude, lugar.longitude, diaDe(new Date(d.quando))) }));
    return { ok: true, tempo };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Os próximos 30 dias (página do Tempo), pelo Open-Meteo, no local de quem usa ou no que a central conhece.
const previsoes30 = new Map(); // "casa" ou "lat,lon" -> a função que dá os 30 dias
ipcMain.handle('tempo:30', async () => {
  try {
    const local = await localDeQuemUsa();
    const chave = local ? `${local.latitude},${local.longitude}` : 'casa';
    if (!previsoes30.has(chave)) {
      const arquivo = path.join(app.getPath('userData'), local ? `previsao30-${chave.replace(/[^0-9.-]/g, '_')}.json` : 'previsao30.json');
      previsoes30.set(chave, criarPrevisao(local ? async () => local : central.lugarDaCasa, arquivo));
    }
    const r = await previsoes30.get(chave)();
    const lugar = local || (await central.lugarDaCasa().catch(() => null));
    const dias = (r?.dias || []).map((d) => (lugar ? { ...d, ...solDoDia(lugar.latitude, lugar.longitude, d.data) } : d));
    return { ok: true, dias, em: r?.em || null };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Histórico da casa (só administrador): os últimos 7 dias do logbook da central, em frases. Guardado por 1 minuto
// (7 dias de logbook levam alguns segundos); "Atualizar" pede de novo.
let historicoGuardado = null; // { em, itens }
soAdmin('historico:ler', async (_e, { forcar = false } = {}) => {
  try {
    if (!forcar && historicoGuardado && Date.now() - historicoGuardado.em < 60e3) return { ok: true, itens: historicoGuardado.itens, dias: historico.DIAS };
    const { entradas, info } = await central.logbook(historico.DIAS);
    const itens = historico.acontecimentos(entradas, info, Date.now() - historico.DIAS * 864e5);
    historicoGuardado = { em: Date.now(), itens };
    return { ok: true, itens, dias: historico.DIAS };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Impressora 3D: as Bambu Lab da central, com o nível de quem usa (quem não vê o sensor de status não vê a
// impressora). Os comandos (luz, pausar, continuar, parar) vão por casa:comando, que confere a permissão.
const nivelDaImpressora = (p, eu, i) => nivel(p, eu, { id: i.vigia, comodo: central.comodoDoAparelho(i.vigia), dominio: 'impressora' });
ipcMain.handle('impressora:ler', async () => {
  try {
    const { p, eu } = await contexto();
    const lista = await central.impressoras(impressorasDe);
    const rotulos = lerConfig()?.rotulosAms || {};
    const impressoras = lista
      .map((i) => ({ ...i, nivel: nivelDaImpressora(p, eu, i), bandejas: i.bandejas.map((b) => ({ ...b, rotulo: rotulos[b.id] || b.posicao, editado: Boolean(rotulos[b.id]) })) }))
      .filter((i) => i.nivel !== 'oculto');
    if (COPIA_IMPRESSORA) impressoras.push(...impressoras.map((i) => ({ ...copiaDe(i), vigia: `${i.vigia}#copia`, luz: null, botoes: { pausar: null, continuar: null, parar: null } })));
    return { ok: true, impressoras };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Robô aspirador: os da central, com o nível de quem usa (o do aparelho em Dispositivos). Os pedidos vão por
// robo:comando, conferidos contra o que o robô tem (robo.mjs).
const nivelDoRobo = (p, eu, r) => nivel(p, eu, { id: r.id, comodo: central.comodoDoAparelho(r.id), dominio: 'vacuum' });
async function robosVisiveis() {
  const { p, eu } = await contexto();
  return (await central.robos(robosDe)).map((r) => ({ ...r, nivel: nivelDoRobo(p, eu, r) })).filter((r) => r.nivel !== 'oculto');
}
ipcMain.handle('robo:ler', async () => {
  try {
    return { ok: true, robos: await robosVisiveis() };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('robo:comando', async (_e, id, acao, valor) => {
  try {
    const r = (await robosVisiveis()).find((x) => x.id === id);
    if (!r || r.nivel !== 'controlar') return { ok: false, mensagem: t('Você não tem permissão para comandar este robô.') };
    const s = servicoDoRobo(r, acao, valor);
    await central.servico(s.dominio, s.servico, s.alvo, s.dados);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Compras: as listas da central que a pessoa vê (tipo "Listas de compras" nas permissões) e os itens de uma.
const nivelDaLista = (p, eu, id) => nivel(p, eu, { id, comodo: '', dominio: 'todo' });
async function listasVisiveis() {
  const { p, eu } = await contexto();
  return (await central.listasDeCompras()).map((l) => ({ ...l, nivel: nivelDaLista(p, eu, l.id) })).filter((l) => l.nivel !== 'oculto');
}
ipcMain.handle('compras:ler', async (_e, pedida) => {
  try {
    const listas = await listasVisiveis();
    const atual = listas.find((l) => l.id === pedida) || listas[0];
    if (!atual) return { ok: true, listas: [], abertos: [], comprados: [] };
    return { ok: true, listas, atual: atual.id, nivel: atual.nivel, ...arrumarItens(await central.itensDaLista(atual.id)) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('compras:mudar', async (_e, lista, acao, dados) => {
  try {
    const l = (await listasVisiveis()).find((x) => x.id === lista);
    if (!l || l.nivel !== 'controlar') return { ok: false, mensagem: t('Você só pode ver esta lista.') };
    const [servico, corpo] = servicoDaAcao(acao, dados);
    await central.mudarLista(l.id, servico, corpo);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Os números das bandejas do AMS, trocados por quem controla a impressora (vazio volta ao automático).
ipcMain.handle('impressora:rotulos', async (_e, vigia, novos) => {
  try {
    const { p, eu } = await contexto();
    const i = (await central.impressoras(impressorasDe)).find((x) => x.vigia === vigia);
    if (!i || nivelDaImpressora(p, eu, i) !== 'controlar') return { ok: false, mensagem: t('Só quem controla a impressora muda os números.') };
    const rotulos = { ...(lerConfig()?.rotulosAms || {}) };
    for (const b of i.bandejas) {
      if (!(b.id in (novos || {}))) continue;
      const texto = String(novos[b.id] ?? '').trim().slice(0, 12);
      if (texto && texto !== b.posicao) rotulos[b.id] = texto;
      else delete rotulos[b.id];
    }
    salvarConfig({ rotulosAms: rotulos });
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
ipcMain.handle('impressora:foto', async (_e, entityId) => {
  try {
    const { p, eu } = await contexto();
    const i = (await central.impressoras(impressorasDe)).find((x) => x.camera === entityId);
    if (!i || nivelDaImpressora(p, eu, i) === 'oculto') return { ok: false, mensagem: t('Câmera desconhecida.') };
    return { ok: true, foto: await central.fotoDaCamera(entityId) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Cinemas perto de quem usa (o local do tempo, ou o da casa): sessões do Ingresso.com, com o link do checkout. Não
// precisa de segredo nenhum, então funciona também no Solar conectado pela rede.
let cinema = null;
ipcMain.handle('cinema:ler', async (_e, { forcar = false } = {}) => {
  try {
    cinema ??= criarCinema(path.join(app.getPath('userData'), 'cinema.json'));
    const lugar = (await localDeQuemUsa()) || (await central.lugarDaCasa());
    return { ok: true, ...(await cinema(lugar, { forcar: Boolean(forcar) })) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Eventos na cidade de quem usa (o local do tempo, ou o da casa): Sympla, sem chave.
let eventos = null;
ipcMain.handle('eventos:ler', async (_e, { forcar = false } = {}) => {
  try {
    eventos ??= criarEventos(path.join(app.getPath('userData'), 'eventos.json'));
    const lugar = (await localDeQuemUsa()) || (await central.lugarDaCasa());
    return { ok: true, ...eventos(lugar, { forcar: Boolean(forcar) }) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Por trás, a cada hora: os eventos da cidade da casa e do local de cada morador, para a tela abrir já com eles.
async function lerEventosPorTras() {
  eventos ??= criarEventos(path.join(app.getPath('userData'), 'eventos.json'));
  const lugares = [await central.lugarDaCasa().catch(() => null), ...(moradoresCache || []).map((m) => m.local_tempo)].filter((l) => Number.isFinite(l?.latitude));
  for (const l of lugares) eventos(l);
}
// Os streamings que a pessoa assina (Lazer), a ordem do menu do celular e os gráficos do som. Ficam no moradores.json, como o
// local: no Solar conectado pela rede, só se lê.
let filaDePreferencias = Promise.resolve();
const cidadesDe = (m) => ({ feriadosCidades: (m.feriadosCidades || []).map(lerCidade), agendaNoPainel: m.agendaNoPainel === true, resumoDoDia: m.resumoDoDia || RESUMO_PADRAO });
const somDe = (m) => ({ graficosDoSom: m.graficosDoSom !== false, estiloDoSom: m.estiloDoSom || 'barras', somNoProtetor: m.somNoProtetor === true });
ipcMain.handle('perfil:preferencias', async (_e, mudar) => {
  try {
    const { m } = await euMorador();
    if (mudar === undefined) return { ok: true, streamings: m.streamings || [], menuCelular: m.menuCelular || [], ...somDe(m), ...cidadesDe(m), rede: rede.ehRede(lerConfig()) };
    if (rede.ehRede(lerConfig())) throw new Error(t('Isso se faz no Solar que cuida da casa.'));
    // Em fila: cliques seguidos gravam na ordem em que chegaram (cada um lê e regrava o moradores.json).
    const gravar = filaDePreferencias.then(() => definirPreferencias(lerConfig().destino, m.id, mudar || {}));
    filaDePreferencias = gravar.catch(() => {});
    const novo = await gravar;
    moradoresCache = null;
    return { ok: true, streamings: novo.streamings || [], menuCelular: novo.menuCelular || [], ...somDe(novo), ...cidadesDe(novo) };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// Página Dispositivos: o morador vê os dele com o nível; o administrador vê todos e as permissões.
ipcMain.handle('dispositivos:ler', async () => {
  try {
    const painel = await painelDaCasa();
    const { p, eu } = await contexto();
    const admin = eu?.perfil === 'admin';
    const comodos = comNivel(painel.comodos, p, eu, { todos: admin });
    if (!admin) return { ok: true, admin: false, comodos, tipos: TIPOS };
    // "proprio": as regras só dele; null = segue o padrão do perfil.
    const moradores = moradoresCache
      .filter((m) => m.perfil !== 'admin')
      .map((m) => ({ id: m.id, nome: m.nome, perfil: m.perfil, proprio: p.moradores[m.id] || null }));
    const perfis = Object.entries(perfisDaCasa(p))
      .filter(([id]) => id !== 'admin')
      .map(([id, x]) => ({ id, nome: x.rotulo, descricao: x.descricao, soRedeDeCasa: x.soRedeDeCasa, criado: Boolean(x.criado), conjuntos: p.perfis[id].conjuntos, regras: p.perfis[id].regras }));
    const administradores = moradoresCache.filter((m) => m.perfil === 'admin').map((m) => m.nome);
    return { ok: true, admin: true, comodos, moradores, administradores, perfis, conjuntos: p.conjuntos, tipos: TIPOS };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// A página de um aparelho: quais perfis, conjuntos e moradores têm acesso a ele.
async function acessoDe(id) {
  const { comodos } = await painelDaCasa();
  const comodo = comodos.find((c) => c.itens.some((i) => i.id === id));
  if (!comodo) return { ok: false, mensagem: t('Este aparelho não está mais na casa.') };
  const { p } = await contexto();
  return { ok: true, ...acessoDoAparelho(p, moradoresCache, comodo.itens.find((i) => i.id === id), comodo.nome) };
}
soAdmin('dispositivos:acesso', async (_e, id) => {
  try {
    return await acessoDe(id);
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
soAdmin('dispositivos:mudar-acesso', async (_e, id, dono, nivelNovo) => {
  try {
    const antes = await acessoDe(id); // só aparelho que está na casa
    if (!antes.ok) return antes;
    const { destino } = lerConfig();
    permissoesCache = await salvarPermissoes(destino, mudarAcesso(await lerPermissoes(destino), dono || {}, id, nivelNovo), await lerMoradores(destino));
    publicarDados().catch(() => {});
    return await acessoDe(id);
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
    return { ok: false, mensagem: e.message, incompleta: e.incompleta };
  }
};
// ---------- Rotinas (blueprints do pacote, configurados pela tela) ----------
soAdmin('rotinas:ler', comErro(async () => {
  const { url, token } = await acessoAdmin();
  const c = lerConfig();
  const { p } = await contexto();
  const casa = rede.ehRede(c) ? moradoresCache : await lerMoradores(c.destino);
  if (!rede.ehRede(c) && (await garantirGrupos(c.destino, casa))) await integ.api(url, token, 'services/group/reload', {}).catch(() => {});
  // Perfis com alguém dentro, para escolher "ninguém do perfil em casa".
  const perfis = Object.entries(perfisDaCasa(p)).map(([id, x]) => ({
    id: `group.${grupoDoPerfil(id)}`,
    nome: x.rotulo,
    vazio: !casa.some((m) => m.perfil === id && m.pessoa),
  }));
  const { semNoticia, ...dados } = await lerRotinas(url, token, perfis, `group.${GRUPO_TODOS}`);
  // De longe não se vê o celular de ninguém: vale quem a central não sabe onde está.
  const semPresenca = rede.ehRede(c) ? casa.filter((m) => semNoticia.includes(`person.${m.pessoa}`)).map((m) => m.nome) : semCelular(casa);
  return { ok: true, ...dados, semPresenca, podeCadastrar: !rede.ehRede(c) };
}));
soAdmin('rotinas:salvar', comErro(async (_e, dados) => {
  const { url, token } = await acessoAdmin();
  return { ok: true, ...(await salvarRotina(url, token, dados)) };
}));
soAdmin('rotinas:salvar-minha', comErro(async (_e, dados) => {
  const { url, token } = await acessoAdmin();
  return { ok: true, ...(await salvarMinha(url, token, dados)) };
}));
soAdmin('rotinas:apagar', comErro(async (_e, id) => {
  const { url, token } = await acessoAdmin();
  await apagarMinha(url, token, id);
  return { ok: true };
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
  const bambu = await integ.bambuImpressoras(url, token).catch(() => []);
  const resumo = (e) => ({ id: e.entry_id, nome: e.title, estado: e.state });
  const nomes = await nomesDasIntegracoes().catch(() => ({}));
  const todas = await integ.api(url, token, 'config/config_entries/entry').catch(() => []);
  const abertos = await central.naCentral({ type: 'config_entries/flow/progress' }).catch(() => []);
  const xiaomi = todas.filter((e) => e.domain === 'xiaomi_home');
  if (xiaomi.length) integ.renomearXiaomi(url, token).catch(() => {});
  return { ok: true, tuya: { contas: tuya.map(resumo) }, bambu: { impressoras: bambu.map(resumo) }, xiaomi: { contas: xiaomi.map(resumo) }, outras: fluxos.conexoes(todas, nomes), achadas: fluxos.achadas(abertos, nomes) };
}));
// Outras integrações (fluxos.mjs): o catálogo da central (guardado; muda só quando a central atualiza) e os assistentes.
let catalogoGuardado = null;
async function catalogoDaCentral() {
  if (!catalogoGuardado) catalogoGuardado = await fluxos.lerCatalogo(central.naCentral);
  return catalogoGuardado;
}
const nomesDasIntegracoes = async () => Object.fromEntries((await catalogoDaCentral()).map((i) => [i.dominio, i.nome]));
// O passo de agora na tela, com os textos da integração (guardados por fluxo enquanto ele dura).
const textosDoFluxo = new Map(); // fluxo -> txt
async function passoNaTela(r) {
  if (!r?.flow_id) throw new Error(t('A central não abriu o assistente.'));
  if (!textosDoFluxo.has(r.flow_id)) textosDoFluxo.set(r.flow_id, await fluxos.textos(central.naCentral, r.handler));
  const tela = fluxos.passoParaTela(r, textosDoFluxo.get(r.flow_id));
  if (tela.voltaFixa) tela.voltaDireta = await voltaChegaNaCentral();
  if (['pronto', 'parou'].includes(tela.tipo)) textosDoFluxo.delete(r.flow_id);
  if (tela.tipo === 'pronto') setTimeout(() => central.desconectar(), 5000); // Dispositivos relê com os aparelhos novos
  // Xiaomi: os aparelhos chegam com a região e o número da nuvem no identificador; o Solar troca pelo nome deles.
  if (tela.tipo === 'pronto' && r.handler === 'xiaomi_home') setTimeout(() => acessoAdmin().then(({ url, token }) => integ.renomearXiaomi(url, token)).then(() => central.desconectar()).catch(() => {}), 30000);
  return { ok: true, passo: tela };
}
soAdmin('integracoes:catalogo', comErro(async () => ({ ok: true, lista: await catalogoDaCentral() })));
soAdmin('integracoes:fluxo:comecar', comErro(async (_e, dominio) => {
  if (!(await catalogoDaCentral()).some((i) => i.dominio === dominio)) throw new Error(t('Essa integração não está na lista.'));
  const { url, token } = await acessoAdmin();
  return passoNaTela(await fluxos.comecar(url, token, dominio));
}));
// Um assistente que a central abriu sozinha (achou um aparelho na rede): continua de onde está.
soAdmin('integracoes:fluxo:ver', comErro(async (_e, fluxo) => {
  const { url, token } = await acessoAdmin();
  return passoNaTela(await fluxos.ver(url, token, fluxo));
}));
// Xiaomi: instala a Xiaomi Home (a central reinicia na primeira vez), espera a central voltar e abre o assistente dela.
soAdmin('integracoes:xiaomi:comecar', comErro(async () => {
  const { c } = await acessoAdmin();
  const mudou = await integ.garantirComponente(c.destino, 'xiaomi_home', (item) => enviar('integracao:andamento', item.trim()));
  if (mudou) {
    enviar('integracao:andamento', t('Reiniciando a central para carregar a Xiaomi (cerca de 1 minuto)...'));
    central.desconectar();
    await pilha.acao(c.destino, 'reiniciar', 'homeassistant');
  }
  let ultimo = null;
  for (let i = 0; i < 60; i++) {
    try {
      const { url, token } = await acessoAdmin();
      return await passoNaTela(await fluxos.comecar(url, token, 'xiaomi_home'));
    } catch (e) {
      ultimo = e;
      await espera(5000);
    }
  }
  throw ultimo || new Error(t('A central não respondeu.'));
}));
// A volta fixa do login (http://homeassistant.local:8123) chega à central a partir deste computador? Chega quando o nome
// aponta para a máquina da central (o arquivo hosts, ou o anúncio da própria central na rede) e ela está na 8123.
const ehLocal = (h) => ['localhost', '127.0.0.1', '::1'].includes(h) || h.startsWith('127.');
async function voltaChegaNaCentral() {
  try {
    const central = new URL(lerConfig().haUrl);
    if ((central.port || '80') !== '8123') return false;
    const ips = (await dns.lookup('homeassistant.local', { all: true })).map((a) => a.address);
    const alvo = ehLocal(central.hostname) ? null : (await dns.lookup(central.hostname, { all: true })).map((a) => a.address);
    return ips.some((ip) => (alvo ? alvo.includes(ip) : ehLocal(ip)));
  } catch {
    return false;
  }
}
// O navegador parou na volta do login sem achar homeassistant.local: a pessoa cola o endereço e o Solar entrega à central.
soAdmin('integracoes:volta-do-login', comErro(async (_e, endereco) => {
  const caminho = fluxos.caminhoDaVolta(endereco);
  if (!caminho) throw new Error(t('Esse não é o endereço da volta do login. Ele começa com http://homeassistant.local:8123/api/webhook/.'));
  const r = await fetch(lerConfig().haUrl + caminho, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(t('A central não aceitou a volta do login ({status}). Comece de novo.', { status: r.status }));
  return { ok: true };
}));
// Login no site da marca numa janela do Solar. A Xiaomi devolve o navegador para http://homeassistant.local:8123
// (o único endereço que ela aceita): a janela troca pelo endereço de verdade da central, sem mexer no arquivo hosts.
// Fecha sozinha quando a central recebe a volta do login.
let janelaDeLogin = null;
soAdmin('integracoes:entrar', comErro(async (_e, url) => {
  if (!/^https:\/\//.test(String(url || ''))) throw new Error(t('Endereço de login estranho.'));
  const centralUrl = lerConfig().haUrl;
  janelaDeLogin?.close();
  const sessao = session.fromPartition('login-de-marca');
  sessao.webRequest.onBeforeRequest({ urls: ['http://homeassistant.local:8123/*', 'http://homeassistant:8123/*'] }, (d, cb) => {
    cb({ redirectURL: d.url.replace(/^http:\/\/homeassistant(\.local)?:8123/, centralUrl) });
  });
  const j = new BrowserWindow({ width: 520, height: 760, parent: janela || undefined, title: t('Entrar'), autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { partition: 'login-de-marca', contextIsolation: true, nodeIntegration: false, sandbox: true } });
  janelaDeLogin = j;
  j.on('closed', () => {
    if (janelaDeLogin === j) janelaDeLogin = null;
  });
  // Links que abrem outra janela (termos, ajuda) vão para o navegador.
  j.webContents.setWindowOpenHandler(({ url: u }) => {
    if (/^https?:\/\//.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  j.webContents.on('did-navigate', (_ev, u) => {
    if (u.startsWith(`${centralUrl}/api/webhook/`)) setTimeout(() => !j.isDestroyed() && j.close(), 2500);
  });
  await j.loadURL(url);
  return { ok: true };
}));
soAdmin('integracoes:fluxo:continuar', comErro(async (_e, fluxo, dados) => {
  const { url, token } = await acessoAdmin();
  return passoNaTela(await fluxos.continuar(url, token, fluxo, dados && typeof dados === 'object' ? dados : {}));
}));
// Procurar mudanças: relê os aparelhos na marca e diz o que entrou, mudou de nome ou saiu desde a última busca.
let procurando = false;
soAdmin('integracoes:atualizar', comErro(async () => {
  if (procurando) return { ok: false, mensagem: t('Já estou procurando. Espere terminar.') };
  procurando = true;
  try {
    const { c, url, token } = await acessoAdmin();
    const vista = c.integracoesVistas;
    const { foto, ...mudancas } = await integ.procurarMudancas(url, token, 'xtend_tuya', vista?.contas);
    salvarConfig({ integracoesVistas: { em: new Date().toISOString(), contas: foto } });
    await integ.renomearPeloAparelho(url, token).catch(() => {});
    central.desconectar(); // a tela Casa relê os aparelhos
    return { ok: true, desde: vista?.em || '', ...mudancas };
  } finally {
    procurando = false;
  }
}));
// Começar a Tuya: instala o componente (a central reinicia na primeira vez) e abre o fluxo.
soAdmin('integracoes:tuya:comecar', comErro(async () => {
  const { c } = await acessoAdmin();
  const mudou = await integ.garantirComponente(c.destino, 'xtend_tuya', (item) => enviar('integracao:andamento', item.trim()));
  if (mudou) {
    enviar('integracao:andamento', t('Reiniciando a central para carregar a Tuya (cerca de 1 minuto)...'));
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
        return { ok: true, ...(await integ.tuyaComecar(url, token)), aviso: t('O código de usuário guardado não funcionou; cole o código do app.') };
      }
      return { ok: true, ...fluxo };
    } catch (e) {
      ultimo = e;
      if (e.jaConectada) throw e;
      await espera(5000);
    }
  }
  throw ultimo || new Error(t('A central não respondeu.'));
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
// Bambu Lab: as impressoras que se anunciam na rede (IP, número de série, modelo e nome), marcando as já conectadas.
soAdmin('integracoes:bambu:procurar', comErro(async () => {
  const { url, token } = await acessoAdmin();
  const [achadas, ligadas] = await Promise.all([procurarBambu(), integ.bambuImpressoras(url, token).catch(() => [])]);
  const ja = new Set(ligadas.flatMap((e) => [e.unique_id, e.title]).filter(Boolean).map((x) => String(x).toUpperCase()));
  return { ok: true, impressoras: achadas.map((p) => ({ ...p, conectada: ja.has(p.serie) })).sort((a, b) => a.serie.localeCompare(b.serie)) };
}));
// Bambu Lab: uma impressora por vez, pela rede local. Instala o componente (a central reinicia na primeira vez),
// espera a central voltar e manda o IP, o número de série e o código de acesso.
soAdmin('integracoes:bambu:conectar', comErro(async (_e, pedido) => {
  integ.dadosDaBambu(pedido); // confere antes de reiniciar qualquer coisa
  const { c } = await acessoAdmin();
  const mudou = await integ.garantirComponente(c.destino, 'bambu_lab', (item) => enviar('integracao:andamento', item.trim()));
  if (mudou) {
    enviar('integracao:andamento', t('Reiniciando a central para carregar as impressoras Bambu Lab (cerca de 1 minuto)...'));
    central.desconectar();
    await pilha.acao(c.destino, 'reiniciar', 'homeassistant');
  }
  enviar('integracao:andamento', t('Conectando na impressora...'));
  let ultimo = null;
  for (let i = 0; i < 60; i++) {
    try {
      const { url, token } = await acessoAdmin();
      const r = await integ.bambuConectar(url, token, pedido);
      if (r.ok) {
        await espera(5000);
        central.desconectar(); // Dispositivos relê com a impressora nova
      }
      return r;
    } catch (e) {
      if (e.final) throw e;
      ultimo = e;
      await espera(5000);
    }
  }
  throw ultimo || new Error(t('A central não respondeu.'));
}));
soAdmin('integracoes:tuya:lido', comErro(async (_e, fluxo) => ({ ok: true, lido: await integ.tuyaLido(fluxo) })));
soAdmin('integracoes:desconectar', comErro(async (_e, id) => {
  const { url, token } = await acessoAdmin();
  // Só entradas das integrações que o Solar cuida.
  const outras = fluxos.conexoes(await integ.api(url, token, 'config/config_entries/entry').catch(() => [])).map((c) => ({ entry_id: c.id }));
  const minhas = [...(await integ.entradas(url, token, 'xtend_tuya')), ...(await integ.bambuImpressoras(url, token).catch(() => [])), ...(await integ.xiaomiContas(url, token).catch(() => [])), ...outras];
  if (!minhas.some((e) => e.entry_id === id)) throw new Error(t('Essa conexão é da própria central e fica.'));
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
    const { destino } = lerConfig();
    const casa = await lerMoradores(destino);
    const antes = perfisDaCasa(await lerPermissoes(destino));
    permissoesCache = await salvarPermissoes(destino, novas, casa);
    publicarDados().catch(() => {});
    // "Só pela rede de casa" mudou num perfil em uso: os logins na central acompanham.
    const depois = perfisDaCasa(permissoesCache);
    if (casa.some((m) => antes[m.perfil]?.soRedeDeCasa !== depois[m.perfil]?.soRedeDeCasa)) {
      const r = await salvarMoradoresCasa(casa.map((m) => ({ id: m.id, nome: m.nome })));
      moradoresCache = null;
      return { ok: r.ok, mensagem: t('Permissões salvas. {mensagem}', { mensagem: r.mensagem }) };
    }
    return { ok: true, mensagem: t('Permissões salvas.') };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

// Entrar no Solar com o login da central: confere a senha na central (sem a tela dela) e descobre
// de qual morador é. Administrador: o acesso dele passa a ser o acesso da casa.
// Quem erra a senha demais neste computador espera, como no celular (painel.mjs) e na central pela rede (rede.mjs).
const tentativasAqui = criarLimite({ vezes: 8, minutos: 10 });
ipcMain.handle('sessao:entrar', async (_e, { usuario, senha }) => {
  const c = lerConfig();
  const espera = tentativasAqui.espera('computador');
  if (espera) return { ok: false, mensagem: t('Muitas tentativas. Espere {minutos} minutos.', { minutos: espera }) };
  try {
    const login = String(usuario || '').trim().toLowerCase();
    const tokens = await entrarComSenha(c.haUrl, login, senha || '');
    const daRede = rede.ehRede(c);
    const { quem, dados } = await comWebSocket(c.haUrl, tokens.access_token, async (ws) => ({
      quem: await ws({ type: 'auth/current_user' }),
      dados: daRede && rede.lerDados((await ws({ type: 'get_states' })).find((e) => e.entity_id === rede.SENSOR_DADOS)),
    }));
    moradoresCache = daRede ? dados.moradores : await lerMoradores(c.destino);
    if (daRede) {
      permissoesCache = dados.permissoes;
      salvarConfig({ casa: dados.casa, assistente: dados.assistente });
    }
    const m = moradoresCache.find((x) => x.ha_user_id === quem.id) || moradoresCache.find((x) => (x.usuario_ha || '').toLowerCase() === login);
    if (!m && !quem.is_admin) throw new Error(t('Este login não é de nenhum morador da casa.'));
    const perfil = m?.perfil || 'admin';
    const sessao = { moradorId: m?.id || '', nome: m?.nome || quem.name, perfil };
    salvarConfig({ sessao });
    pintarJanela();
    // Casa da rede: cada um usa o próprio acesso. Na casa daqui, o do administrador vale para todos.
    if (perfil === 'admin' || daRede) {
      salvarSegredos({ refresh_token: tokens.refresh_token });
      salvarConfig({ haUsuario: login, haClientId: tokens.clientId });
      central.desconectar();
    }
    tentativasAqui.acertou('computador');
    return { ok: true, sessao };
  } catch (e) {
    if (e.senhaErrada) tentativasAqui.errou('computador');
    return { ok: false, mensagem: e.message };
  }
});
// O painel no celular (painel.mjs): só no Solar que cuida da casa, ligado por um administrador em Meu perfil (ao
// ligar, o Windows pode perguntar se o Solar pode usar a rede). O celular entra com o login de um morador; a senha é
// conferida na central e o acesso que ela dá é desfeito na hora (o Solar fala com a central pelo acesso da casa).
async function entrarPeloCelular(usuario, senha) {
  const c = lerConfig();
  const login = String(usuario || '').trim().toLowerCase();
  if (!login || !senha) throw new Error(t('Preencha o usuário e a senha.'));
  const tokens = await entrarComSenha(c.haUrl, login, String(senha));
  try {
    const quem = await comWebSocket(c.haUrl, tokens.access_token, (ws) => ws({ type: 'auth/current_user' }));
    moradoresCache = await lerMoradores(c.destino);
    const m = moradoresCache.find((x) => x.ha_user_id === quem.id) || moradoresCache.find((x) => (x.usuario_ha || '').toLowerCase() === login);
    if (!m) throw new Error(t('Este login não é de nenhum morador da casa.'));
    return { moradorId: m.id, nome: m.nome, perfil: m.perfil };
  } finally {
    fetch(`${c.haUrl}/auth/revoke`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: tokens.refresh_token }) }).catch(() => {});
  }
}
// ---------- Avisos e perguntas nos celulares (avisos.mjs) ----------
// A central manda (script.solar_avisar e solar_perguntar) e o Solar entrega a quem é: o celular de cada morador e o
// painel da casa, se alguém a quem é está em casa. Responder num lugar fecha a pergunta nos outros (e no Telegram).
const quadro = criarQuadro();
async function quemVeAgora() {
  await contexto().catch(() => {});
  const lista = moradoresCache || [];
  const pessoas = central.pessoas();
  return (item, sessao) => quemVe(item, sessao, lista, pessoas);
}
async function avisoDaCasa(tipo, d) {
  if (tipo === 'solar_aviso' || tipo === 'solar_pergunta') {
    const i = tipo === 'solar_aviso' ? quadro.aviso(d) : quadro.pergunta(d);
    if (!i) return;
    const ve = await quemVeAgora();
    painel?.avisarSe('aviso:novo', paraTela(i), (s) => ve(i, s));
    return;
  }
  const i = quadro.fechar(String(tipo === 'solar_resposta' ? d.pergunta : d.id));
  if (!i) return;
  const rotulo = i.opcoes.find((o) => o.valor === String(d.resposta))?.rotulo || '';
  const resposta = tipo === 'solar_resposta';
  painel?.avisar('aviso:fim', { chave: i.chave, resposta: rotulo, quem: resposta ? String(d.quem || '') : '', origem: resposta ? String(d.origem || '') : '', semResposta: !resposta });
}
ipcMain.handle('avisos:ler', async () => {
  const ve = await quemVeAgora();
  const s = sessaoAtual();
  return { ok: true, itens: quadro.abertos().filter((i) => ve(i, s)).map(paraTela) };
});
ipcMain.handle('avisos:responder', async (_e, id, valor) => {
  const s = sessaoAtual();
  const i = quadro.pegar(`pergunta:${id}`);
  if (!i || !(await quemVeAgora())(i, s)) return { ok: false, ja: true, mensagem: t('Essa pergunta já foi respondida.') };
  if (!i.opcoes.some((o) => o.valor === valor)) return { ok: false, mensagem: t('Essa resposta não é uma das opções.') };
  try {
    const r = await central.chamarScript('solar_responder', { pergunta: i.id, resposta: valor, origem: s?.painelId ? t('no painel {nome}', { nome: s.nome }) : t('no celular'), quem: s?.painelId ? '' : s?.nome || '' });
    if (r.ok === false) return { ok: false, ja: true, mensagem: t('Essa pergunta já tinha sido respondida (pelo Telegram ou outro celular).') };
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: t('A central não respondeu: {erro}', { erro: e.message }) };
  }
});

// ---------- O resumo do dia como aviso (hoje/BomDia.tsx na tela) ----------
// Na hora que cada morador escolheu em Meu perfil (de manhã, o dia de hoje; à noite, o de amanhã), o Solar monta o resumo
// no idioma dele e manda como aviso só ao celular dele (o app mostra a notificação, mesmo fechado; o painel da casa não
// vê, porque a agenda é de cada um) e, se ele é quem está neste computador, como notificação do Windows, que abre o
// resumo na tela. Uma vez por dia cada um (resumos.json), e só nos 30 minutos depois da hora: o Solar aberto mais tarde
// fica com o resumo na tela, que abre sozinho no primeiro uso.
const RESUMO_ATRASO_MS = 30 * 60e3;
const arquivoDosResumos = () => path.join(app.getPath('userData'), 'resumos.json');
const lerResumosMandados = () => { try { return JSON.parse(fs.readFileSync(arquivoDosResumos(), 'utf8')) || {}; } catch { return {}; } };
const diaDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const horaCurta = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// semDuolingo: sem a linha da lição de hoje (o "amanhã" que o app guarda para ver fora de casa).
async function textoDoResumo(m, quando, { semDuolingo = false } = {}) {
  const noite = quando === 'noite';
  const sessao = { moradorId: m.id, nome: m.nome, perfil: m.perfil };
  const pedir = (canal, ...args) => doCelular.run({ sessao }, () => TRATADORES.get(canal)(null, ...args)).catch(() => null);
  return noIdioma(m.idioma || idiomaDaTela || app.getLocale(), async () => {
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const inicio = noite ? new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1).getTime() : hoje.getTime();
    const fim = new Date(new Date(inicio).getFullYear(), new Date(inicio).getMonth(), new Date(inicio).getDate() + 1).getTime();
    const agora = Date.now();
    const [agenda, tarefas, tempo, emails] = await Promise.all([pedir('agenda:eventos', { de: inicio, ate: fim }), pedir('hoje:tarefas'), pedir('casa:tempo'), pedir('gmail:ler', { forcar: true })]);
    const linhas = [];
    // O tempo: de manhã, o de agora; a mínima, a máxima e a hora da chuva do dia.
    const tp = tempo?.ok && tempo.tempo;
    if (tp) {
      const dia = diaDe(new Date(inicio));
      const horas = (tp.horas || []).filter((h) => { const q = Date.parse(h.quando); return q >= Math.max(agora - 3600e3, inicio) && q < fim; });
      const d = (tp.dias || []).find((x) => diaDe(new Date(x.quando)) === dia);
      const temps = horas.map((h) => h.temperatura);
      const min = d ? d.min : temps.length ? Math.min(...temps) : null;
      const max = d ? d.max : temps.length ? Math.max(...temps) : null;
      const chuva = horas.find((h) => Date.parse(h.quando) > agora && h.chuva >= 0.5);
      const partes = [];
      if (!noite && Number.isFinite(tp.temperatura)) partes.push(t('{n}° agora', { n: Math.round(tp.temperatura) }));
      if (min != null && max != null) partes.push(t('mín. {min}° / máx. {max}°', { min: Math.round(min), max: Math.round(max) }));
      const sobreChuva = chuva ? t('Chuva perto das {hora}. Leve guarda-chuva.', { hora: horaCurta(Date.parse(chuva.quando)) })
        : noite && d && d.chuva >= 0.5 ? t('Chuva prevista para amanhã. Leve guarda-chuva.')
        : noite ? t('Sem chuva prevista para amanhã.') : t('Sem chuva prevista para hoje.');
      if (partes.length || !noite || d) linhas.push(`${partes.length ? `${partes.join(', ')}. ` : ''}${sobreChuva}`);
    }
    // A agenda: o que falta do dia (de manhã) ou o dia todo (à noite).
    if (agenda?.ok) {
      const evs = (agenda.eventos || []).filter((e) => !e.recusado && !e.cancelado && e.agenda !== 'feriados' && e.fim > Math.max(agora, inicio) && e.inicio < fim)
        .sort((a, b) => Number(b.diaTodo) - Number(a.diaTodo) || a.inicio - b.inicio);
      const feriado = (agenda.eventos || []).find((e) => e.agenda === 'feriados' && e.inicio < fim && e.fim > inicio);
      if (feriado) linhas.push(t('Feriado: {nome}.', { nome: feriado.titulo }));
      if (evs.length) linhas.push(`${t('Agenda')}: ${evs.slice(0, 8).map((e) => `${e.diaTodo ? t('dia todo') : horaCurta(e.inicio)} ${e.titulo}`).join(' · ')}${evs.length > 8 ? ` ${t('e mais {n}', { n: evs.length - 8 })}` : ''}`);
      else if (!agenda.semLinks) linhas.push(noite ? t('Agenda livre amanhã.') : t('Agenda livre hoje.'));
    }
    // As tarefas do dia e as que ficaram para trás.
    if (tarefas?.ok && !tarefas.semToken && !tarefas.rede) {
      const dia = diaDe(new Date(inicio));
      const lista = (tarefas.tarefas || []).filter((x) => (x.vence && x.vence.slice(0, 10) <= dia) || (x.prazo && x.prazo <= dia));
      if (lista.length) linhas.push(`${t('Tarefas')}: ${lista.slice(0, 8).map((x) => x.texto).join(' · ')}${lista.length > 8 ? ` ${t('e mais {n}', { n: lista.length - 8 })}` : ''}`);
      else linhas.push(noite ? t('Nenhuma tarefa para amanhã.') : t('Nenhuma tarefa para hoje.'));
    }
    // Os e-mails não lidos (com o Gmail ligado): quantos e de quem são os mais novos.
    if (emails?.ok && !emails.semConta && emails.naoLidos) {
      const n = emails.mais ? `${emails.naoLidos}+` : emails.naoLidos;
      const de = [...new Set((emails.emails || []).map((e) => e.de).filter(Boolean))].slice(0, 3).join(', ');
      linhas.push(`${emails.naoLidos === 1 ? t('1 e-mail não lido') : t('{n} e-mails não lidos', { n })}${de ? `: ${de}` : ''}`);
    }
    // A lição do Duolingo de hoje, se ainda falta (com o usuário em Meu perfil).
    if (!semDuolingo && duolingo.usuarioDe(m.duolingo_usuario)) {
      const d = await lerDuolingo(m).catch(() => null);
      if (d && !d.erro && d.ultimoDia !== diaDe(new Date())) linhas.push(d.sequencia > 1 ? t('Duolingo: falta a lição de hoje ({dias} dias seguidos).', { dias: d.sequencia }) : t('Duolingo: falta a lição de hoje.'));
    }
    const titulo = noite ? t('Boa noite, {nome}', { nome: m.nome }) : t('Bom dia, {nome}', { nome: m.nome });
    return { titulo, texto: linhas.join('\n') || (noite ? t('Agenda livre amanhã.') : t('Agenda livre hoje.')) };
  });
}
// O dia de quem usa, em texto, para o app do celular guardar e mostrar fora de casa (sem conexão com o Solar): o que
// falta de hoje e o de amanhã. O painel da casa não é de ninguém: nada.
ipcMain.handle('resumo:texto', async () => {
  try {
    if (sessaoAtual()?.painelId) return { ok: true, nada: true };
    const { m } = await euMorador();
    const hoje = await textoDoResumo(m, 'manha');
    const amanha = await textoDoResumo(m, 'noite', { semDuolingo: true });
    return { ok: true, dia: diaDe(new Date()), hoje: hoje.texto, amanha: amanha.texto };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
async function mandarResumo(m, quando) {
  const { titulo, texto } = await textoDoResumo(m, quando);
  const i = quadro.aviso({ id: `resumo_${quando}_${m.id}`, titulo, texto, para: m.id, privado: true, minutos: 180 });
  if (i) {
    const ve = await quemVeAgora();
    painel?.avisarSe('aviso:novo', paraTela(i), (s) => ve(i, s));
  }
  if (lerConfig().sessao?.moradorId === m.id && Notification.isSupported()) {
    const n = new Notification({ title: titulo, body: texto, icon: nativeImage.createFromPath(renderer(ICONE)) });
    n.on('click', () => {
      mostrar();
      janela?.webContents.send('resumo:abrir', quando);
    });
    n.show();
  }
  console.log(`resumo do dia (${quando}) mandado a um morador`);
}
async function conferirResumos() {
  const c = lerConfig();
  if (!c?.instalado || rede.ehRede(c)) return;
  await contexto().catch(() => {});
  const mandados = lerResumosMandados();
  const agora = new Date();
  let mudou = false;
  for (const m of moradoresCache || []) {
    const escolha = m.resumoDoDia || RESUMO_PADRAO;
    for (const quando of ['manha', 'noite']) {
      const h = escolha[quando];
      if (!h) continue;
      const [hh, mm] = h.split(':').map(Number);
      const marcada = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), hh, mm).getTime();
      const chave = `${m.id}|${quando}`;
      if (agora.getTime() < marcada || agora.getTime() >= marcada + RESUMO_ATRASO_MS || mandados[chave] === diaDe(agora)) continue;
      mandados[chave] = diaDe(agora);
      mudou = true;
      await mandarResumo(m, quando).catch((e) => console.log('resumo do dia:', e.message));
    }
  }
  if (mudou) fs.writeFileSync(arquivoDosResumos(), JSON.stringify(mandados));
}

// ---------- O lembrete do Duolingo (duolingo.mjs) ----------
// O perfil público de cada morador que pôs o usuário em Meu perfil, lido a cada 15 min; o lembrete vai pela assistente
// (script.solar_avisar: o Telegram dele e os celulares). O dia de cada lembrete fica em duolingo.json (userData).
const duolingoLido = new Map(); // morador -> { usuario, sequencia, ultimoDia, em, erro, naoAchou }
const arquivoDoDuolingo = () => path.join(app.getPath('userData'), 'duolingo.json');
const lerDuolingoAvisado = () => { try { return JSON.parse(fs.readFileSync(arquivoDoDuolingo(), 'utf8')) || {}; } catch { return {}; } };
const DUOLINGO_TEXTO = nt('Falta a lição de hoje. A sequência é de {dias} dias: não deixe zerar.');
const DUOLINGO_TEXTO_SEM = nt('Falta a lição de hoje.');
async function lerDuolingo(m, { forcar = false } = {}) {
  const usuario = duolingo.usuarioDe(m.duolingo_usuario);
  const antes = duolingoLido.get(m.id);
  if (!forcar && antes && antes.usuario === usuario && Date.now() - antes.em < duolingo.CICLO_MS - 60e3) return antes;
  let lido;
  try {
    lido = { usuario, ...(await duolingo.lerPerfil(usuario)), em: Date.now() };
  } catch (e) {
    lido = { usuario, sequencia: antes?.usuario === usuario ? antes.sequencia : null, ultimoDia: antes?.usuario === usuario ? antes.ultimoDia : null, em: Date.now(), erro: e.message, naoAchou: Boolean(e.naoAchou) };
  }
  duolingoLido.set(m.id, lido);
  return lido;
}
async function conferirDuolingo() {
  const c = lerConfig();
  if (!c?.instalado || rede.ehRede(c)) return;
  await contexto().catch(() => {});
  const avisado = lerDuolingoAvisado();
  const agora = new Date();
  const dia = diaDe(agora);
  const hm = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  let mudou = false;
  for (const m of moradoresCache || []) {
    if (!duolingo.usuarioDe(m.duolingo_usuario)) continue;
    const lido = await lerDuolingo(m, { forcar: true });
    if (lido.erro) continue;
    const id = `duolingo_${m.id}`;
    const fazer = duolingo.decidir({ ultimoDia: lido.ultimoDia, avisadoEm: avisado[m.id], dia, hm, lembrete: duolingo.horaDoLembrete(m) });
    if (fazer === 'tirar') {
      quadro.tirar(`aviso:${id}`);
      painel?.avisar('aviso:fim', { chave: `aviso:${id}`, resposta: '', quem: '', origem: '', semResposta: true });
      avisado[m.id] = `${dia}:feita`;
      mudou = true;
    } else if (fazer === 'lembrar') {
      const modelo = lido.sequencia > 1 ? DUOLINGO_TEXTO : DUOLINGO_TEXTO_SEM;
      const valores = { dias: String(lido.sequencia) };
      try {
        await central.chamarScript('solar_avisar', { id, titulo: 'Duolingo', texto: noIdioma(m.idioma || app.getLocale(), () => t(modelo, valores)), modelo, valores, para: m.id, minutos: 180 });
        avisado[m.id] = dia;
        mudou = true;
        console.log('duolingo: lembrete mandado a um morador');
      } catch (e) {
        console.log('duolingo: o lembrete falhou:', e.message);
      }
    }
  }
  if (mudou) fs.writeFileSync(arquivoDoDuolingo(), JSON.stringify(avisado));
}
// Para a página Hoje e Meu perfil: a sequência de quem está usando e se a lição de hoje já foi.
ipcMain.handle('duolingo:ler', async (_e, { forcar } = {}) => {
  try {
    if (sessaoAtual()?.painelId) return { ok: true, semUsuario: true };
    const { m } = await euMorador();
    if (!duolingo.usuarioDe(m.duolingo_usuario)) return { ok: true, semUsuario: true, lembrete: duolingo.horaDoLembrete(m) };
    const lido = await lerDuolingo(m, { forcar: Boolean(forcar) });
    const hm = new Date().toTimeString().slice(0, 5);
    return {
      ok: true,
      usuario: lido.usuario,
      sequencia: lido.sequencia,
      feitaHoje: lido.ultimoDia === diaDe(new Date()),
      lembrete: duolingo.horaDoLembrete(m),
      passouDaHora: hm >= duolingo.horaDoLembrete(m),
      ...(lido.erro && { erro: lido.naoAchou ? t('O Duolingo não achou o usuário {usuario}. Confira o nome no seu perfil do Duolingo.', { usuario: lido.usuario }) : t('Não deu para ler o Duolingo agora.') }),
    };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

// ---------- Presença pelo app do Android ----------
// O app, no celular pessoal (o Vigia), fica ligado ao Solar pela rede de casa (a conexão dos avisos, com ?presenca=1):
// enquanto ela está aberta, o morador está em casa, e o Solar repassa um sinal a cada minuto. Quem conta é o Solar, e não
// o relógio do celular, que para quando o Android dorme (Doze); o celular que sai da rede derruba a conexão em um ou dois
// minutos (o Windows desiste dela). Vai pelo mesmo evento da varredura da rede (solar_presenca), e soma com ela: sem sinal
// por 10 minutos, a central dá "fora". Na primeira vez, o morador ganha o rastreador (presencaApp, como o do MAC). O
// canal presenca:sinal fica para o app antigo, que mandava o sinal ele mesmo.
const PRESENCA_DO_APP_S = 600;
const sinaisDoApp = new Map(); // morador -> último sinal repassado
const conexoesDoApp = new Map(); // morador -> as conexões de app abertas com a presença ligada (Set)
let relogioDoApp = null;
async function sinalDoApp(m) {
  if (Date.now() - (sinaisDoApp.get(m.id) || 0) < 45e3) return;
  sinaisDoApp.set(m.id, Date.now());
  if (!m.presencaApp) await presencaPeloApp(m, true);
  await central.dispararEvento('solar_presenca', { quem: m.pessoa, segundos: PRESENCA_DO_APP_S });
}
async function moradorDaPresenca(id) {
  if (!id || rede.ehRede(lerConfig())) return null;
  await contexto();
  const m = moradoresCache.find((x) => x.id === id);
  return m && /^[a-z0-9_]+$/.test(m.pessoa || '') ? m : null;
}
function sinaisDasConexoes() {
  for (const id of conexoesDoApp.keys()) {
    void moradorDaPresenca(id).then((m) => m && sinalDoApp(m)).catch((e) => console.log('presença pelo app:', e.message));
  }
}
// O painel avisa quando a conexão de um app abre (aberta) ou fecha.
function conexaoDoApp(sessao, conexao, aberta) {
  const id = sessao?.moradorId;
  if (!id) return;
  const lista = conexoesDoApp.get(id) || new Set();
  if (aberta) lista.add(conexao);
  else lista.delete(conexao);
  if (lista.size) conexoesDoApp.set(id, lista);
  else if (conexoesDoApp.get(id) === lista) conexoesDoApp.delete(id);
  if (aberta) void moradorDaPresenca(id).then((m) => m && sinalDoApp(m)).catch((e) => console.log('presença pelo app:', e.message));
  if (conexoesDoApp.size && !relogioDoApp) relogioDoApp = setInterval(sinaisDasConexoes, 60e3);
  if (!conexoesDoApp.size && relogioDoApp) {
    clearInterval(relogioDoApp);
    relogioDoApp = null;
  }
}
async function presencaPeloApp(m, ligar) {
  const c = lerConfig();
  if (Boolean(m.presencaApp) === ligar) return;
  await definirPreferencias(c.destino, m.id, { presencaApp: ligar });
  moradoresCache = null;
  const lista = await lerMoradores(c.destino);
  if (await lerDaCasa(c.destino, PRESENCA).catch(() => '')) await escreverNaCasa(c.destino, PRESENCA, pacoteDaPresenca(lista));
  await central.pedir({ type: 'call_service', domain: 'template', service: 'reload' }).catch(() => {});
  const novo = lista.find((x) => x.id === m.id);
  if (novo) await rastreadorNaPessoa((msg) => central.pedir(msg), novo);
}
async function moradorDoApp() {
  const s = sessaoAtual();
  return peloCelular() ? moradorDaPresenca(s?.moradorId) : null;
}
ipcMain.handle('presenca:sinal', async () => {
  try {
    const m = await moradorDoApp();
    if (!m) return { ok: false };
    await sinalDoApp(m);
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});
// A pessoa desligou "Contar que estou em casa" no app: o rastreador dela sai (o do MAC, se houver, fica).
ipcMain.handle('presenca:app', async (_e, ligar) => {
  try {
    const m = await moradorDoApp();
    if (!m) return { ok: false };
    sinaisDoApp.delete(m.id);
    if (!ligar) conexoesDoApp.delete(m.id); // a conexão aberta sem a presença: o app reconecta sem o ?presenca=1
    await presencaPeloApp(m, Boolean(ligar));
    return { ok: true };
  } catch (e) {
    return { ok: false, mensagem: e.message };
  }
});

// Painéis da casa: o celular na parede não é de um morador. Um administrador gera em Meu perfil um código com o nome
// do painel e o perfil que ele usa (o que ele vê e controla, como um morador daquele perfil; nunca o de administrador),
// e o celular entra com ele. O código vale uma vez, por alguns minutos; o Solar guarda só o resumo. Tirar o painel
// tira a sessão dele na hora.
const paineisDaCasa = () => lerConfig().paineisDaCasa || {};
const codigosValidos = () => (lerConfig().codigosDePainel || []).filter((c) => c.expira > Date.now());
async function perfisDoPainel() {
  const perfis = perfisDaCasa(await lerPermissoes(lerConfig().destino));
  return Object.entries(perfis).filter(([id]) => id !== 'admin').map(([id, p]) => ({ id, rotulo: p.rotulo || id }));
}
soAdmin('paineis:ler', async () => {
  const perfis = await perfisDoPainel();
  const rotulo = (id) => perfis.find((p) => p.id === id)?.rotulo || id;
  const sessoes = Object.values(lerConfig().celulares || {});
  return {
    ok: true,
    perfis,
    paineis: Object.entries(paineisDaCasa()).map(([id, p]) => ({ id, nome: p.nome, perfil: p.perfil, rotuloPerfil: rotulo(p.perfil), em: p.em, entrou: sessoes.some((s) => s.sessao?.painelId === id) })),
    pendentes: codigosValidos().map((c) => ({ nome: c.nome, rotuloPerfil: rotulo(c.perfil), expira: c.expira })),
  };
});
soAdmin('paineis:codigo', async (_e, { nome, perfil } = {}) => {
  if (peloCelular()) throw new Error(t('Isso se faz no computador.'));
  const limpo = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!limpo) return { ok: false, mensagem: t('Dê um nome ao painel (por exemplo, Sala).') };
  if (!(await perfisDoPainel()).some((p) => p.id === perfil)) return { ok: false, mensagem: t('Escolha o perfil do painel.') };
  const codigo = gerarCodigo();
  const expira = Date.now() + MINUTOS_DO_CODIGO * 60e3;
  salvarConfig({ codigosDePainel: [...codigosValidos(), { resumo: resumoDoCodigo(codigo), nome: limpo, perfil, expira }] });
  return { ok: true, codigo, expira, minutos: MINUTOS_DO_CODIGO };
});
soAdmin('paineis:tirar', async (_e, id) => {
  const { [id]: saiu, ...ficam } = paineisDaCasa();
  if (!saiu) return { ok: false, mensagem: t('Esse painel já tinha saído.') };
  salvarConfig({ paineisDaCasa: ficam });
  painel?.esquecer((s) => s.painelId === id);
  return { ok: true, mensagem: t('{nome} saiu: o celular volta para a tela de entrar.', { nome: saiu.nome }) };
});
async function entrarComoPainel(codigo) {
  const resumo = resumoDoCodigo(codigo);
  const c = codigosValidos().find((x) => x.resumo === resumo);
  if (!c) throw new Error(t('Código errado ou vencido. Peça outro a um administrador (Meu perfil, no Solar do computador).'));
  const id = crypto.randomUUID();
  salvarConfig({ codigosDePainel: codigosValidos().filter((x) => x.resumo !== resumo), paineisDaCasa: { ...paineisDaCasa(), [id]: { nome: c.nome, perfil: c.perfil, em: new Date().toISOString() } } });
  return { painelId: id, moradorId: '', nome: c.nome, perfil: c.perfil };
}
const portaDoPainel = () => lerConfig().painel?.porta || (DEV ? PORTA_PADRAO + 1 : PORTA_PADRAO); // o dev roda junto com o instalado
async function ligarPainel() {
  const c = lerConfig();
  // Ligado por padrão: só fica desligado se um administrador desligou (painel.ligado === false).
  if (painel || !c?.instalado || rede.ehRede(c) || c.painel?.ligado === false) return;
  painel = criarPainel({
    pasta: renderer('dist'),
    apk: () => apkDoApp(),
    porta: portaDoPainel(),
    casa: () => lerConfig().casa,
    dev: DEV,
    tratador: (canal) => TRATADORES.get(canal),
    comSessao: (sessao, fn) => doCelular.run({ sessao }, fn),
    entrar: entrarPeloCelular,
    entrarPainel: entrarComoPainel,
    lerSessoes: () => lerConfig().celulares || {},
    gravarSessoes: (celulares) => salvarConfig({ celulares }),
    estado: (sessao) => {
      const k = lerConfig();
      const quem = sessao?.moradorId || '';
      return {
        versao: app.getVersion(),
        plataforma: 'celular',
        celular: true,
        config: { instalado: true, casa: k.casa, assistente: k.assistente, destino: { tipo: 'celular' }, sessao, fundos: quem && k.fundos?.[quem] ? { [quem]: k.fundos[quem] } : {}, idioma: idiomaEscolhido(k, sessao) },
      };
    },
    registrar: (...a) => console.log(...a),
    conexaoDoApp,
    // O certificado do HTTPS, gerado uma vez e guardado com os segredos deste Solar: o app do celular guarda a marca
    // dele na primeira conexão, e um certificado novo faria o app recusar o Solar.
    certificado: () => {
      const guardado = lerSegredos().painelTls;
      if (guardado?.cert && guardado?.key) return guardado;
      const novo = gerarCertificado({ nome: `Solar ${lerConfig().casa || ''}`.trim() });
      salvarSegredos({ painelTls: novo });
      return novo;
    },
  });
  if (!lerConfig().painel?.firewallRecusado) liberarPainelNoFirewall().catch(() => {});
}
// A porta do painel liberada no firewall do Windows (painel.mjs): pedida uma vez, quando o painel liga. Recusada, o
// Solar não pergunta de novo sozinho; Meu perfil mostra o aviso com o botão para pedir outra vez.
let pedindoFirewall = null;
function liberarPainelNoFirewall() {
  pedindoFirewall ??= liberarNoFirewall(portaDoPainel())
    .then((r) => {
      if (r === 'recusada' || r === 'criada' || r === 'ja') salvarConfig({ painel: { ...lerConfig().painel, firewallRecusado: r === 'recusada' } });
      return r;
    })
    .finally(() => (pedindoFirewall = null));
  return pedindoFirewall;
}
async function desligarPainel() {
  const p = painel;
  painel = null;
  conexoesDoApp.clear();
  await p?.fechar();
}
// O APK do app do Android desta versão: o que a Action anexou ao release (guardado na pasta do Solar) ou, no
// desenvolvimento, o do npm run android. Servido pelo painel em /app.apk, para instalar pelo código QR de Meu perfil.
const APK_DO_RELEASE = (v) => `https://github.com/grloch/solar/releases/download/v${v}/solar-${v}.apk`;
let apkPedido = null; // { em, promessa }
async function apkDoApp() {
  const versao = app.getVersion();
  const local = path.join(aqui, '..', '..', 'dist-android', `solar-${versao}.apk`);
  if (DEV && fs.existsSync(local)) return local;
  const guardado = path.join(app.getPath('userData'), 'android', `solar-${versao}.apk`);
  if (fs.existsSync(guardado)) return guardado;
  if (apkPedido && Date.now() - apkPedido.em < 30 * 60e3) return apkPedido.promessa; // sem o APK: tenta de novo em meia hora
  const promessa = (async () => {
    try {
      const r = await fetch(APK_DO_RELEASE(versao), { signal: AbortSignal.timeout(60e3) });
      if (!r.ok) return null;
      const dados = Buffer.from(await r.arrayBuffer());
      if (dados.length < 10e3 || dados.subarray(0, 2).toString() !== 'PK') return null; // um APK é um zip
      fs.mkdirSync(path.dirname(guardado), { recursive: true });
      fs.writeFileSync(guardado + '.parcial', dados);
      fs.renameSync(guardado + '.parcial', guardado);
      return guardado;
    } catch {
      return null;
    }
  })();
  apkPedido = { em: Date.now(), promessa };
  return promessa;
}
ipcMain.handle('painel:ler', async () => {
  const c = lerConfig();
  const pode = !rede.ehRede(c);
  const ligado = pode && c.painel?.ligado !== false && Boolean(painel);
  const lista = ligado ? enderecos(portaDoPainel()) : [];
  return {
    ok: true,
    pode,
    ligado,
    admin: await souAdmin(),
    enderecos: lista,
    qr: lista[0] ? await QRCode.toDataURL(lista[0], { margin: 1, width: 240 }) : '',
    // O app do Android pelo próprio Solar: o código QR leva ao /app.apk do painel (só com o APK desta versão em mãos).
    qrDoApp: lista[0] && (await Promise.race([apkDoApp(), new Promise((r) => setTimeout(() => r(null), 8000))])) ? await QRCode.toDataURL(`${lista[0].replace(/\/$/, '')}/app.apk`, { margin: 1, width: 240 }) : '',
    enderecoDoApp: lista[0] ? `${lista[0].replace(/\/$/, '')}/app.apk` : '',
    celulares: Object.keys(c.celulares || {}).length,
    semFirewall: ligado && Boolean(c.painel?.firewallRecusado), // o Windows ainda barra os celulares
  };
});
soAdmin('painel:ligar', async (_e, ligar) => {
  if (peloCelular()) throw new Error(t('Isso se faz no computador.'));
  salvarConfig({ painel: { ...lerConfig().painel, ligado: Boolean(ligar) } });
  if (!ligar) {
    await desligarPainel();
    salvarConfig({ celulares: {}, paineisDaCasa: {} }); // desligar tira todos os celulares: ligar de novo pede o login outra vez
    return { ok: true, mensagem: t('Painel do celular desligado; os celulares saíram.') };
  }
  salvarConfig({ painel: { ...lerConfig().painel, firewallRecusado: false } }); // pedido de quem clicou: pergunta de novo
  await ligarPainel();
  const firewall = await liberarPainelNoFirewall();
  if (firewall === 'recusada') return { ok: true, mensagem: t('Painel do celular ligado, mas sem a permissão do Windows o celular pode não achar o Solar.') };
  return { ok: true, mensagem: t('Painel do celular ligado.') };
});

// Abrir o Solar quando o computador liga. No computador da casa, só um administrador muda (é o que liga a casa sozinha);
// num Solar só conectado pela rede, quem está usando o computador.
ipcMain.handle('inicio:ler', async () => ({ ok: true, pode: podeIniciarComSistema() && !peloCelular(), ligado: iniciaComSistema(), mexe: rede.ehRede(lerConfig()) || (await souAdmin()), esconde: fecharEsconde() }));
// O X da janela: esconder perto do relógio (o padrão) ou sair de verdade, desligando a casa. Vale neste computador.
ipcMain.handle('janela:fechar-esconde', (_e, sim) => {
  if (peloCelular()) throw new Error(t('Isso se faz no computador.'));
  salvarConfig({ fecharEsconde: Boolean(sim) });
  return { ok: true, esconde: fecharEsconde(), mensagem: sim ? t('Fechar a janela deixa o Solar perto do relógio.') : t('Fechar a janela sai do Solar e desliga a casa.') };
});
ipcMain.handle('inicio:mudar', async (_e, sim) => {
  if (peloCelular()) throw new Error(t('Isso se faz no computador.'));
  if (!rede.ehRede(lerConfig()) && !(await souAdmin())) throw new Error(t('Só um administrador pode fazer isso.'));
  if (!podeIniciarComSistema()) throw new Error(t('Só no Solar instalado (no de desenvolvimento, não).'));
  iniciarComSistema(Boolean(sim));
  return { ok: true, ligado: iniciaComSistema(), mensagem: sim ? t('O Solar vai abrir quando o computador ligar.') : t('O Solar não abre mais sozinho.') };
});

// ---------- Quem sai fica lembrado por 12 h ----------
// Trocar de usuário: a entrada oferece voltar sem a senha (sessao:lembradas, sessao:voltar). Na casa da rede, guarda junto
// o acesso de quem saiu (nos segredos, cifrados). Conectar em outra casa: a casa toda fica lembrada (casasLembradas), e
// voltar a ela entra direto. Os celulares têm o mesmo, no painel.mjs.
const LEMBRAR_MS = HORAS_LEMBRADO * 3600e3;
const valendo = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, x]) => x?.ate > Date.now()));
function lembrarQuemSai() {
  const c = lerConfig();
  if (!c?.sessao) return;
  const seg = lerSegredos();
  const chave = c.sessao.moradorId || `admin:${c.haUsuario || ''}`;
  const item = { sessao: c.sessao, ate: Date.now() + LEMBRAR_MS, ...(rede.ehRede(c) && { refresh_token: seg.refresh_token, haUsuario: c.haUsuario, haClientId: c.haClientId }) };
  salvarSegredos({ lembrados: { ...valendo(seg.lembrados), [chave]: item } });
}
ipcMain.handle('sessao:lembradas', () => {
  if (lerConfig()?.sessao) return [];
  return Object.entries(valendo(lerSegredos().lembrados)).map(([chave, x]) => ({ chave, nome: x.sessao.nome }));
});
ipcMain.handle('sessao:voltar', (_e, { chave } = {}) => {
  const seg = lerSegredos();
  const lembrados = valendo(seg.lembrados);
  const x = lembrados[String(chave)];
  if (!x) return { ok: false, mensagem: t('Passou o tempo: entre com o usuário e a senha.') };
  delete lembrados[String(chave)];
  salvarSegredos({ lembrados, ...(x.refresh_token && { refresh_token: x.refresh_token }) });
  if (x.refresh_token) {
    salvarConfig({ haUsuario: x.haUsuario, haClientId: x.haClientId });
    central.desconectar();
  }
  moradoresCache = null;
  salvarConfig({ sessao: x.sessao });
  pintarJanela();
  return { ok: true, sessao: x.sessao };
});
ipcMain.handle('sessao:esquecer-lembrada', (_e, { chave } = {}) => {
  const lembrados = valendo(lerSegredos().lembrados);
  delete lembrados[String(chave)];
  salvarSegredos({ lembrados });
  return { ok: true };
});
ipcMain.handle('sessao:sair', () => {
  lembrarQuemSai();
  salvarConfig({ sessao: null });
  pintarJanela();
  mostrarVista(null);
  if (rede.ehRede(lerConfig())) {
    salvarSegredos({ refresh_token: '' }); // era o acesso de quem saiu
    central.desconectar();
    session.fromPartition('persist:casa').clearStorageData();
  }
  return true;
});
ipcMain.handle('vista:mostrar', async (_e, qual, limites) => mostrarVista(qual && (await souAdmin()) ? qual : null, limites));
// A documentação no idioma de quem olha: index.html é a inglesa (a do GitHub Pages), pt.html e es.html as outras.
ipcMain.handle('docs:url', () => pathToFileURL(path.join(pastaDocs(), { en: 'index.html', pt: 'pt.html', es: 'es.html' }[idiomaAgora()])).href);
ipcMain.handle('abrir:externo', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
// Um streaming tocado no celular abre neste computador, se quem pediu é quem está nele e está mexendo nele agora
// (sem a tela bloqueada e com o mouse ou o teclado usados nos últimos 5 min). Senão, o celular abre ele mesmo.
ipcMain.handle('abrir:no-computador', (_e, url) => {
  if (!/^https?:\/\//.test(String(url))) return { ok: false, mensagem: t('Endereço estranho.') };
  const quem = sessaoAtual();
  const aqui = lerConfig().sessao;
  if (!quem || !aqui || aqui.moradorId !== quem.moradorId) return { ok: true, abriu: false };
  if (powerMonitor.getSystemIdleState(300) !== 'active') return { ok: true, abriu: false };
  shell.openExternal(String(url));
  return { ok: true, abriu: true };
});
ipcMain.handle('atualizacao:instalar', async () => {
  await desligarCasa();
  autoUpdater.quitAndInstall();
});

// Esquecer a casa neste computador (os contêineres e os dados no destino ficam).
ipcMain.handle('casa:esquecer', async () => {
  const daRede = rede.ehRede(lerConfig()); // só desfaz a conexão deste computador: qualquer morador pode
  if (!daRede && !(await souAdmin())) throw new Error(t('Só um administrador pode fazer isso.'));
  const { response } = await dialog.showMessageBox(janela, {
    type: 'warning',
    buttons: [t('Cancelar'), t('Esquecer')],
    defaultId: 0,
    message: t('Esquecer esta casa neste computador?'),
    detail: daRede ? t('O Solar volta ao começo. Nada muda na casa.') : t('O Solar volta ao começo da instalação. A casa (contêineres e dados) continua no destino.'),
  });
  if (response !== 1) return false;
  clearInterval(acompanhando);
  mostrarVista(null);
  // Casa da rede: fica lembrada por 12 h (quem estava dentro e o acesso dele); voltar a ela entra direto.
  const antes = lerConfig();
  const seg = lerSegredos();
  const casasLembradas = valendo(seg.casasLembradas);
  if (daRede && antes?.destino?.id && antes.sessao) {
    casasLembradas[antes.destino.id] = { ate: Date.now() + LEMBRAR_MS, casa: antes.casa, assistente: antes.assistente, sessao: antes.sessao, haUsuario: antes.haUsuario, haClientId: antes.haClientId, refresh_token: seg.refresh_token, lembrados: valendo(seg.lembrados) };
  }
  if (Object.keys(casasLembradas).length) salvarSegredos({ casasLembradas });
  apagarConfig({ manter: ['casasLembradas'] });
  moradoresCache = permissoesCache = null;
  central.desconectar();
  await session.fromPartition('persist:casa').clearStorageData();
  return true;
});

// ---------- Início ----------

// ---------- Casa sob o Solar ----------
// A casa (Home Assistant e assistente, em contêineres) existe só enquanto o Solar está aberto: ele liga
// tudo ao abrir e para tudo ao sair. Os contêineres não têm "restart": nada sobe sozinho com o Docker.

async function ligarCasa() {
  const config = lerConfig();
  if (!config?.instalado) return;
  if (rede.ehRede(config)) return acompanharRede();
  enviar('casa:ligando', {});
  // A casa recebeu o pacote de outro Solar da mesma versão (o do código): o que ainda está legível passa a cifrado.
  await pilha.cifrarCasa(config.destino).catch((e) => console.log('segredos cifrados:', e.message));
  const r = await pilha.acao(config.destino, 'subir');
  if (r.codigo !== 0) return enviar('casa:ligada', { erro: r.erro || r.saida || t('O Docker não respondeu.') });
  const url = await acharUrl(config.destino, { minutos: 3 });
  if (url && url !== config.haUrl) salvarConfig({ haUrl: url });
  if (vista && vistaAtual === 'ha' && url) vista.webContents.loadURL(url);
  enviar('casa:ligada', url ? {} : { erro: t('O Home Assistant não respondeu em 3 minutos (aba Status > Registro).') });
  if (url) abrirParaRede();
  if (url) publicarDados().catch(() => {});
  if (url) vigiarPresenca(config);
  // Aparelhos que ganharam nome desde a última vez (ligados no interruptor): identificador pelo nome.
  if (url) setTimeout(() => acessoAdmin().then(({ url: u, token }) => integ.renomearPeloAparelho(u, token)).catch(() => {}), 60000);
  if (url) reanimarIntegracoes();
}

// As integrações que falharam ao ligar a casa (a central subiu antes da internet: Tuya e Xiaomi sem aparelhos):
// recarregadas a cada minuto, até carregarem ou por 10 minutos.
function reanimarIntegracoes(vez = 1) {
  setTimeout(async () => {
    let restam = 1;
    try {
      const { url, token } = await acessoAdmin();
      restam = await integ.reanimarEntradas(url, token);
      if (restam) console.log(`integrações: ${restam} sem carregar; recarregando (tentativa ${vez})`);
    } catch {
      // central ainda sem responder: tenta de novo
    }
    if (restam && vez < 10) reanimarIntegracoes(vez + 1);
  }, 60e3);
}

// Presença no Mac (presenca.mjs): a casa neste Mac, quem varre a rede é o Solar.
let pararPresenca = null;
function vigiarPresenca(config) {
  if (pararPresenca || process.platform !== 'darwin' || (config.destino?.tipo || 'local') !== 'local') return;
  pararPresenca = iniciarPresencaNoMac({
    moradores: async () => moradoresCache || (await lerMoradores(lerConfig().destino)),
    avisar: (quem, segundos) => central.dispararEvento('solar_presenca', { quem, segundos }),
    registrar: (...a) => console.log(...a),
  });
}

let desligada = false;
async function desligarCasa() {
  if (desligada) return;
  desligada = true;
  pararPresenca?.();
  central.desconectar();
  rede.fecharParaRede();
  const config = lerConfig();
  if (!config?.instalado || rede.ehRede(config)) return; // a casa da rede continua ligada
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
  const log = (item) => enviar('instalar:log', item);
  if (pedido === 'reparar' && !rede.ehRede(config)) {
    enviar('casa:atualizando', { para: app.getVersion(), texto: t('Reparando a casa...') });
    await pilha.instalar(config.destino, {}, log);
    enviar('casa:atualizada', {});
  } else if (pedido === 'zero') {
    enviar('casa:atualizando', { para: app.getVersion(), texto: t('Apagando a casa para instalar do zero...') });
    if (!rede.ehRede(config)) await pilha.apagarCasa(config.destino, log);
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
      if (c?.instalado && !rede.ehRede(c)) await pilha.apagarCasa(c.destino);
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
    mudou: itemMudou,
    precisaEntrar: () => pedirEntrada(),
    reconectou: () => enviar('casa:recarregar'),
    telegram: (d) => telegramUsado(d).catch(() => {}),
    moradorNovo: moradorPeloBot,
    daCasa: (tipo, d) => void avisoDaCasa(tipo, d).catch((e) => console.log('avisos:', e.message)),
    // Os moradores ou as permissões da casa mudaram em outro Solar.
    dados: () => {
      if (!rede.ehRede(lerConfig())) return;
      moradoresCache = permissoesCache = null;
      enviar('casa:recarregar');
    },
  });
  criarBandeja();
  criarJanela();
  powerMonitor.on('shutdown', () => { saindo = true; }); // Linux e Mac desligando
  iniciarAtualizacao();
  await new Promise((r) => janela.webContents.once('did-finish-load', r));
  try {
    await atenderInstalador();
  } catch (e) {
    enviar('casa:atualizada', { erro: e.message });
  }
  // Atualiza a casa se preciso (já sobe os contêineres) e liga. Ligar sobe todos, inclusive a assistente
  // que a licença de antes tinha parado (o Solar não pede mais chave).
  const { licencaEstado, ultimaLista } = lerConfig() || {};
  if (licencaEstado || ultimaLista) salvarConfig({ licencaEstado: undefined, ultimaLista: undefined });
  try {
    await atualizarCasaSePreciso();
    await ligarCasa();
  } catch (e) {
    enviar('casa:ligada', { erro: e.message });
  }
  // Os eventos do Lazer: 2 min depois de ligar (para não disputar com a casa subindo) e a cada hora.
  setTimeout(() => contexto().catch(() => {}).then(lerEventosPorTras).catch(() => {}), 2 * 60e3);
  setInterval(() => lerEventosPorTras().catch(() => {}), 3600e3);
  ligarPainel().catch((e) => console.log('painel:', e.message));
  // O resumo do dia, a cada minuto (no dev, só com SOLAR_RESUMO=1, para não mandar duas vezes com o instalado aberto).
  // SOLAR_RESUMO_AGORA=manha (ou noite) manda o de quem está neste computador uma vez, na hora, para ver.
  if (!DEV || process.env.SOLAR_RESUMO === '1') setInterval(() => void conferirResumos().catch((e) => console.log('resumo do dia:', e.message)), 60e3);
  // O lembrete do Duolingo, a cada 15 min (no dev, só com SOLAR_DUOLINGO=1, pelo mesmo motivo).
  if (!DEV || process.env.SOLAR_DUOLINGO === '1') {
    setTimeout(() => void conferirDuolingo().catch((e) => console.log('duolingo:', e.message)), 60e3);
    setInterval(() => void conferirDuolingo().catch((e) => console.log('duolingo:', e.message)), duolingo.CICLO_MS);
  }
  const agoraResumo = process.env.SOLAR_RESUMO_AGORA;
  if (['manha', 'noite'].includes(agoraResumo)) setTimeout(() => void contexto().then(() => {
    const m = (moradoresCache || []).find((x) => x.id === lerConfig().sessao?.moradorId);
    return m && mandarResumo(m, agoraResumo);
  }).catch((e) => console.log('resumo do dia:', e.message)), 20e3);
});

// Sair (pela janela, pela bandeja ou pelo sistema): para a casa antes de fechar.
app.on('before-quit', (e) => {
  saindo = true;
  computador.fechar();
  if (DEV) return central.desconectar(); // a casa continua ligada
  if (desligada) return;
  e.preventDefault();
  desligarCasa().finally(() => app.exit(0));
});
app.on('window-all-closed', () => app.quit());
app.on('activate', () => mostrar());
