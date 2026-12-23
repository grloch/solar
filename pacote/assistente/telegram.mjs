// Bot do Telegram da casa (TELEGRAM_TOKEN em Chaves). Cada morador liga o próprio Telegram pelo link de uso único
// que o Solar gera (Meu perfil, Telegram): o link abre o bot com /start <código>, a assistente confere o código no
// telegram-convites.json e conta para a central (evento solar_telegram); o Solar grava o chat no morador. Quem não
// é da casa vira um pedido aos administradores (Permitir ou Ignorar); visitas de passagem entram pelo link de
// /visita (visitas.mjs). Cada um vê no menu só os comandos que pode usar.
//
// Os avisos saem por uma fila: sem internet, guarda e tenta de novo (a fila vive na memória).
//
// Bot próprio: um morador pode pôr o token de um bot só dele (Meu perfil, "Bot próprio"). A assistente ouve esse bot
// também; ele atende só o dono, com o nome do mordomo dele, e os avisos do morador passam a sair por ele depois que o
// dono falar com ele uma vez (antes, ou se falhar, pelo bot da casa). Cada mensagem é tratada "dentro" do bot por onde
// chegou (noBot), e a resposta sai pelo mesmo bot. O token nunca vai para o registro.
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { moradores, destinatarios, quemEstaEmCasa, registrar, ha, lerJson, lerDados, gravarDados, apagarDados, admins, segredosDe, ASSISTENTE, CASA } from './casa.mjs';
import { permissoesDe } from './regras.mjs';
import { agir, anotar, casaDo, mostrar, oQuePode } from './comandos.mjs';
import * as visitas from './visitas.mjs';
import { t, nt, noIdioma, tPronto } from './traduzir.mjs';

const TOKEN = process.env.TELEGRAM_TOKEN || '';
// TELEGRAM_API: outro endereço da API (testes com um Telegram falso).
const apiDe = (token) => `${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${token}/`;
// O bot por onde a mensagem de agora chegou: { token, dono } (dono: o morador do bot próprio; vazio no da casa).
const noBot = new AsyncLocalStorage();
const tokenAtual = () => noBot.getStore()?.token || TOKEN;
const donoAtual = () => noBot.getStore()?.dono || '';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Comandos do bot: geram o menu do "/" e o /help (o /ajuda também vale).
const COMANDOS = [
  { command: 'status', description: nt('Como está a casa agora') },
  { command: 'luzes', description: nt('Acender e apagar as luzes'), precisa: 'luzes' },
  { command: 'cenas', description: nt('Usar uma cena ou rotina'), precisa: 'cenas' },
  { command: 'compras', description: nt('A lista de compras (anote com /compras leite, pão)'), precisa: 'compras' },
  { command: 'casa', description: nt('Quem está em casa') },
  { command: 'visita', description: nt('Cadastrar uma visita (ex.: /visita Ana até 18h)'), cadastra: true },
  { command: 'hospede', description: nt('Cadastrar um hóspede (ex.: /hospede Ana até 22/12)'), cadastra: true },
  { command: 'visitas', description: nt('Visitas e hóspedes: link e encerrar'), cadastra: true },
  { command: 'help', description: nt('O que eu sei fazer') },
];
// Os de quem está de visita (visitas.mjs): o que o perfil Visita deixa, o Wi-Fi e o recado para quem cadastrou.
const WIFI = String(process.env.WIFI_VISITA || '').trim();
const COMANDOS_VISITA = [
  { command: 'luzes', description: nt('Acender e apagar as luzes'), precisa: 'luzes' },
  { command: 'cenas', description: nt('Usar uma cena'), precisa: 'cenas' },
  { command: 'wifi', description: nt('Rede e senha do Wi-Fi'), precisa: 'wifi' },
  { command: 'recado', description: nt('Mandar um recado a quem te cadastrou') },
  { command: 'help', description: nt('O que eu sei fazer') },
];
const menu = (lista) => lista.map(({ command, description }) => ({ command, description: t(description) }));
// Os comandos de um morador, pelas permissões dele.
async function comandosDe(m) {
  const pode = oQuePode(await casaDo(m).catch(() => []));
  return COMANDOS.filter((c) => (!c.precisa || pode[c.precisa]) && (!c.cadastra || visitas.podeCadastrar(m)));
}
async function comandosDoConvidado(c) {
  const pode = { ...oQuePode(await casaDo(visitas.comoMorador(c)).catch(() => [])), wifi: !!WIFI };
  return COMANDOS_VISITA.filter((x) => !x.precisa || pode[x.precisa]);
}
// Comandos que mostram uma parte da casa (comandos.mjs), e as palavras que também chamam cada um.
const MOSTRAR = { '/status': 'status', status: 'status', 'relatório': 'status', relatorio: 'status', '/luzes': 'luzes', luzes: 'luzes', '/cenas': 'cenas', cenas: 'cenas', '/compras': 'compras', compras: 'compras' };

async function chamar(metodo, corpo, token = tokenAtual()) {
  if (!token) throw Object.assign(new Error(t('{metodo}: sem bot', { metodo })), { definitivo: true });
  const r = await fetch(apiDe(token) + metodo, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo || {}),
    signal: AbortSignal.timeout(65000),
  });
  const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
  if (!j.ok) {
    const e = new Error(`${metodo}: ${j.description}`);
    e.definitivo = r.status >= 400 && r.status < 500 && r.status !== 429;
    e.conflito = r.status === 409; // outro programa já ouve este bot
    throw e;
  }
  return j.result;
}

// ---------- Fila de envio ----------
const fila = []; // { chat, texto, token }
let enviando = false;
async function esvaziar() {
  if (enviando) return;
  enviando = true;
  try {
    while (fila.length) {
      const item = fila[0];
      try {
        await chamar('sendMessage', { chat_id: item.chat, text: item.texto }, item.token);
      } catch (e) {
        if (!e.definitivo) throw e;
        if (item.token !== TOKEN && TOKEN) {
          // O bot próprio não conseguiu (o dono bloqueou, token trocado): volta a usar o da casa.
          proprioFalhou(item.token);
          fila.push({ ...item, token: TOKEN });
        } else registrar('telegram: aviso descartado:', e.message); // chat errado etc.: tentar de novo não resolve
      }
      fila.shift();
    }
  } catch (e) {
    registrar('telegram: aviso fica na fila:', e.cause?.code || e.message);
  } finally {
    enviando = false;
  }
}
setInterval(esvaziar, 30000).unref(); // a assistente fica de pé pelos laços dos bots; o unref deixa o teste importar o arquivo

// Dentro de uma conversa, responde pelo bot dela; fora (avisos), pelo bot próprio do morador, se ele já falou com
// esse bot, ou pelo da casa.
export function enviar(chat, texto) {
  if (!chat) return;
  fila.push({ chat: String(chat), texto, token: noBot.getStore()?.token || tokenPara(String(chat)) });
  esvaziar();
}

// ---------- Botões ----------
// O Telegram só leva 64 bytes em cada botão: a ação fica guardada aqui, com o chat de quem pode tocar.
const acoes = new Map();
let proxima = 0;
function teclado(botoes, chat) {
  if (!botoes?.length) return undefined;
  if (acoes.size > 2000) for (const k of [...acoes.keys()].slice(0, 1000)) acoes.delete(k);
  const linhas = botoes.map((linha) =>
    linha.map((b) => {
      if (b.dado) return { text: b.texto, callback_data: b.dado }; // fixo: vale mesmo depois de a assistente reiniciar
      const k = `a${(proxima++).toString(36)}`;
      acoes.set(k, { acao: b.acao, chat: String(chat), token: tokenAtual() });
      return { text: b.texto, callback_data: k };
    }),
  );
  return { inline_keyboard: linhas };
}
// Resposta com botões: direto, sem a fila (é a resposta a quem acabou de falar).
async function responder(chat, { texto, botoes }, editar) {
  const corpo = { chat_id: chat, text: texto, reply_markup: teclado(botoes, chat) };
  if (editar) return chamar('editMessageText', { ...corpo, message_id: editar }).catch((e) => !/not modified/.test(e.message) && registrar('telegram:', e.message));
  return chamar('sendMessage', corpo).catch((e) => registrar('telegram:', e.message));
}

// Para quem: o que destinatarios() entende (casa.mjs), sozinho ou numa lista. Cada um recebe no idioma dele: texto
// pode ser uma função (montada com t no idioma de cada um) ou um texto pronto (de uma automação; se for uma frase do
// dicionário, sai traduzido).
export function avisar(para, texto) {
  const com = destinatarios(para).filter(chatDe);
  for (const m of com) {
    const idioma = idiomaDoChat(chatDe(m));
    enviar(chatDe(m), typeof texto === 'function' ? noIdioma(idioma, texto) : tPronto(idioma, texto));
  }
  registrar(`aviso para ${[].concat(para).join(', ')}: ${com.length ? com.map((m) => m.nome).join(', ') : 'ninguém com Telegram cadastrado'}`);
  return com.length;
}

// ---------- Quem é quem ----------
// Ligado agora pelo link: vale já, antes de o Solar gravar no moradores.json (morador -> chat).
const ligadosAgora = new Map();
const chatDe = (m) => ligadosAgora.get(m.id) || String(m.telegram_chat || '').trim();
const moradorDoChat = (id) => moradores().find((m) => chatDe(m) === String(id));
// O idioma de cada chat: o que o morador escolheu em Meu perfil ou, sem escolha, o do Telegram dele (visto na última
// mensagem; guardado para os avisos).
const idiomaDoTelegram = new Map();
const idiomaDoChat = (chat) => moradorDoChat(chat)?.idioma || idiomaDoTelegram.get(String(chat)) || '';
const usados = new Set(); // códigos já usados (o Solar apaga o convite, mas pode demorar)

// /start <código>: o link de uso único. Devolve o morador ligado, ou null.
function usarCodigo(codigo, chat) {
  const resumo = crypto.createHash('sha256').update(codigo).digest('hex');
  const convites = lerJson('telegram-convites.json', []);
  const c = (Array.isArray(convites) ? convites : []).find((x) => x?.resumo === resumo && x.expira > Date.now());
  const m = c && !usados.has(resumo) && moradores().find((x) => x.id === c.morador);
  if (!m) return null;
  usados.add(resumo);
  for (const [id, ch] of ligadosAgora) if (ch === String(chat)) ligadosAgora.delete(id);
  ligadosAgora.set(m.id, String(chat));
  ha('events/solar_telegram', { metodo: 'POST', corpo: { resumo, chat: String(chat) } }).catch((e) => registrar('telegram: a central não soube do link:', e.message));
  registrar(`telegram: ${m.nome} ligou o Telegram pelo link`);
  return m;
}

// O menu do "/" de cada chat: só o que o morador pode. Refeito quando muda (permissões, aparelhos). Cada bot tem o
// seu (a chave leva o número do bot, a parte pública do token).
const menus = new Map(); // bot:chat -> o que foi mandado
const chaveDoMenu = (chat) => `${tokenAtual().split(':')[0]}:${chat}`;
async function arrumarMenu(m) {
  const chat = chatDe(m);
  if (!chat) return;
  const comandos = await comandosDe(m);
  const lista = noIdioma(idiomaDoChat(chat), () => menu(comandos));
  const assinatura = JSON.stringify(lista);
  if (menus.get(chaveDoMenu(chat)) === assinatura) return;
  await chamar('setMyCommands', { commands: lista, scope: { type: 'chat', chat_id: chat } });
  menus.set(chaveDoMenu(chat), assinatura);
}
async function arrumarMenuConvidado(c) {
  if (!c.chat) return;
  const comandos = await comandosDoConvidado(c);
  const lista = noIdioma(idiomaDoChat(c.chat), () => menu(comandos));
  const assinatura = JSON.stringify(lista);
  if (menus.get(chaveDoMenu(c.chat)) === assinatura) return;
  await chamar('setMyCommands', { commands: lista, scope: { type: 'chat', chat_id: c.chat } });
  menus.set(chaveDoMenu(c.chat), assinatura);
}
async function tirarMenu(chat) {
  menus.delete(chaveDoMenu(chat));
  await chamar('deleteMyCommands', { scope: { type: 'chat', chat_id: chat } }).catch(() => {});
}
// Quem o administrador tirou da casa (o Solar grava telegram-removidos.json): chat -> quando saiu.
const removidos = () => lerJson('telegram-removidos.json', {}) || {};
const menusTirados = new Set();
// Os chats que a assistente já viu ligados a um morador (em /dados): se o morador some do cadastro (por qualquer
// caminho), o chat dele é cortado como o do telegram-removidos.json. Se só desligou o Telegram, perde só o menu.
function conferirConhecidos(lista = moradores()) {
  const d = lerPedidos();
  const antes = JSON.stringify(d);
  d.conhecidos ||= {};
  d.cortados ||= {};
  const ids = new Set(lista.map((m) => m.id));
  const atuais = new Map(lista.map((m) => [chatDe(m), m.id]).filter(([c]) => c));
  const semMenu = [];
  for (const [chat, id] of Object.entries(d.conhecidos)) {
    if (atuais.get(chat) === id) continue;
    delete d.conhecidos[chat];
    if (atuais.has(chat)) continue; // o chat agora é de outro morador
    if (!ids.has(id)) d.cortados[chat] = Date.now();
    semMenu.push(chat);
  }
  for (const [chat, id] of atuais) {
    d.conhecidos[chat] = id;
    delete d.cortados[chat]; // voltou para a casa pelo link
  }
  if (JSON.stringify(d) !== antes) gravarDados(PEDIDOS, d);
  return semMenu;
}
async function arrumarMenus() {
  for (const chat of conferirConhecidos()) await tirarMenu(chat);
  const deMorador = new Set(moradores().map(chatDe).filter(Boolean));
  for (const chat of Object.keys(removidos())) {
    if (deMorador.has(chat) || menusTirados.has(chat)) continue;
    menusTirados.add(chat);
    await tirarMenu(chat);
    registrar('telegram: menu apagado de um chat que saiu da casa');
  }
  for (const m of moradores()) await arrumarMenu(m).catch((e) => registrar('telegram: menu de', m.nome + ':', e.message));
  for (const c of visitas.lista()) await arrumarMenuConvidado(c).catch((e) => registrar('telegram: menu de', c.nome + ':', e.message));
  for (const [id, p] of proprios) {
    const m = moradores().find((x) => x.id === id);
    if (m && !p.conflito) await noBot.run({ token: p.token, dono: id }, () => arrumarMenu(m)).catch((e) => registrar('telegram: menu do bot próprio de', m.nome + ':', e.message));
  }
}

// ---------- Bots próprios ----------
// Os bots próprios que valem: token com cara de token, de quem tem o Telegram ligado, sem repetir o da casa nem o de
// outro morador (o mesmo bot ouvido duas vezes derruba um dos dois). lista: moradores; tokenDe(m): o token dele.
export function tokensProprios(lista, tokenDe, daCasa) {
  const vistos = new Set([daCasa].filter(Boolean));
  const r = new Map();
  for (const m of lista) {
    const texto = String(tokenDe(m) || '').trim();
    if (!/^\d{5,}:[\w-]{30,}$/.test(texto) || vistos.has(texto)) continue;
    vistos.add(texto);
    r.set(m.id, texto);
  }
  return r;
}
const BOTS = 'bots-proprios.json'; // morador -> quando falou com o bot próprio (daí em diante, os avisos vão por ele)
const proprios = new Map(); // morador -> { token, nome, conflito }
const ouvindo = new Set(); // tokens com laço de pé (um token tirado e posto de volta reaproveita o laço que ainda roda)
const falaram = () => lerDados(BOTS, {}) || {};
function marcarFalou(id, sim) {
  const d = falaram();
  if (Boolean(d[id]) === sim) return;
  if (sim) d[id] = Date.now();
  else delete d[id];
  gravarDados(BOTS, d);
}
// O bot por onde vai um aviso a este chat: o próprio do morador, se ele já falou com esse bot e o bot está de pé.
function tokenPara(chat) {
  const m = moradorDoChat(chat);
  const p = m && proprios.get(m.id);
  return p && !p.conflito && falaram()[m.id] ? p.token : TOKEN;
}
function proprioFalhou(token) {
  for (const [id, p] of proprios) {
    if (p.token !== token || !falaram()[id]) continue;
    marcarFalou(id, false);
    registrar(`telegram: o bot próprio de ${p.nome} não entregou um aviso; os avisos voltam pelo bot da casa até ${p.nome} falar com ele de novo`);
  }
}
// Liga os bots próprios novos e larga os que saíram ou mudaram de token (o laço de cada um confere e para).
function conferirProprios() {
  const lista = moradores().filter((m) => chatDe(m));
  const quer = tokensProprios(lista, (m) => segredosDe(m).telegram_token, TOKEN);
  for (const [id, p] of proprios) if (quer.get(id) !== p.token) proprios.delete(id);
  for (const [id, token] of quer) {
    if (proprios.has(id)) continue;
    const m = lista.find((x) => x.id === id);
    proprios.set(id, { token, nome: m.nome, conflito: false });
    if (ouvindo.has(token)) continue;
    ouvir({ token, dono: id }).catch((e) => registrar(`telegram: bot próprio de ${m.nome}:`, e.message));
  }
}

async function casa() {
  const lista = await quemEstaEmCasa();
  const dentro = lista.filter((x) => x.estado === 'home').map((x) => x.morador.nome);
  const fora = lista.filter((x) => x.estado !== 'home').map((x) => x.morador.nome);
  if (!lista.length) return t('A casa ainda não tem moradores cadastrados.');
  const conv = visitas.lista();
  return [
    dentro.length ? t('Em casa: {nomes}.', { nomes: dentro.join(', ') }) : t('Ninguém em casa.'),
    fora.length ? t('Fora: {nomes}.', { nomes: fora.join(', ') }) : '',
    conv.length ? t('Visitas: {nomes}.', { nomes: conv.map((c) => t('{nome} (até {prazo})', { nome: c.nome, prazo: visitas.prazo(c.ate) })).join(', ') }) : '',
  ].filter(Boolean).join('\n');
}

async function tratar(msg) {
  const chat = msg.chat?.id;
  const texto = String(msg.text || '').trim();
  if (!chat || !texto) return;
  const comando = texto.split(/[\s@]/)[0].toLowerCase();
  const dono = donoAtual();
  if (dono) {
    // Bot próprio: só o dono. Na primeira conversa, os avisos dele passam a sair por aqui.
    const d = moradores().find((m) => m.id === dono);
    if (!d || chatDe(d) !== String(chat)) return msg.chat.type === 'private' ? enviar(chat, t('Este assistente é pessoal e só atende quem o criou.')) : undefined;
    if (!falaram()[dono]) {
      marcarFalou(dono, true);
      registrar(`telegram: ${d.nome} falou com o bot próprio; os avisos de ${d.nome} passam a sair por ele`);
    }
  }
  const codigo = comando === '/start' && !dono ? texto.split(/\s+/)[1] || '' : '';
  if (codigo && /^v[\w-]{20,30}$/.test(codigo)) {
    const c = visitas.usarLink(codigo.slice(1), chat);
    if (c) return boasVindasConvidado(c);
  }
  if (codigo) {
    const ligado = /^[\w-]{20,64}$/.test(codigo) ? usarCodigo(codigo, chat) : null;
    if (!ligado) return enviar(chat, t('Este link não vale mais (expira em 10 minutos e serve uma vez só). Gere outro no Solar, em Meu perfil, Telegram.'));
    arrumarMenu(ligado).catch(() => {});
    return enviar(chat, t('Pronto, {nome}! Agora eu te conheço: os avisos da casa chegam aqui. Veja o que eu sei com /help.', { nome: ligado.nome }));
  }
  const m = moradorDoChat(chat);
  if (!m) {
    const c = msg.chat.type === 'private' ? visitas.doChat(chat) : null;
    if (c) return tratarConvidado(c, chat, texto, comando);
    for (const c of conferirConhecidos()) tirarMenu(c); // o cadastro pode ter mudado desde a última volta
    if (removidos()[String(chat)] || lerPedidos().cortados?.[String(chat)]) return; // saiu da casa: o bot não responde nem abre pedido
    return msg.chat.type === 'private' ? desconhecido(msg, texto) : undefined;
  }
  const meus = await comandosDe(m);
  const parte = MOSTRAR[comando] || MOSTRAR[texto.toLowerCase()];
  const pode = (c) => meus.some((x) => `/${x.command}` === c);
  if (parte && !pode(`/${parte}`)) return enviar(chat, t('Você não tem acesso a isso. Veja o que você pode com /help.'));
  const resto = texto.replace(/^\S+\s*/, '');
  if (comando === '/compras' && resto) return responder(chat, await anotar(resto, m).catch((e) => ({ texto: t('Não consegui falar com a central da casa ({erro}).', { erro: e.message }) })));
  if (parte) return responder(chat, await mostrar(parte, m).catch((e) => ({ texto: t('Não consegui falar com a central da casa ({erro}).', { erro: e.message }) })));
  if (comando === '/start' || comando === '/ajuda' || comando === '/help') {
    arrumarMenu(m).catch(() => {});
    return enviar(chat, `Oi, ${m.nome}! Eu sou ${(dono && String(m.assistente || '').trim()) || ASSISTENTE}.\n` + meus.map((c) => `/${c.command}: ${c.description}`).join('\n'));
  }
  if (comando === '/casa') return enviar(chat, await casa().catch((e) => t('Não consegui falar com a central da casa ({message}).', { message: e.message })));
  if (['/visita', '/hospede', '/hóspede', '/visitas'].includes(comando)) {
    if (!visitas.podeCadastrar(m)) return enviar(chat, t('Você não tem acesso a isso. Veja o que você pode com /help.'));
    if (comando === '/visitas') return responder(chat, listaDeVisitas());
    return cadastrarVisita(m, chat, comando === '/visita' ? 'visita' : 'hospede', texto.replace(/^\S+\s*/, ''));
  }
  enviar(chat, t('Ainda não sei fazer isso. Veja o que eu sei com /help.'));
}

// ---------- Quem ainda não é da casa ----------
// Alguém fora do cadastro fala com o bot: os administradores recebem o pedido, com Permitir e Ignorar. Ignorado, o bot
// fica calado com ele por 30 dias (depois, uma mensagem nova pede de novo). Permitido, o administrador escolhe o
// perfil: Visita fica só com o Telegram; nos outros, o bot pede um login e uma senha à própria pessoa (e apaga a
// mensagem da senha) e o Solar cria o morador e o login. O pedido vai ao Solar por um arquivo em assistente-dados/novos
// (a senha não passa pela central, que guarda os eventos) e o evento solar_morador_novo, só com o número dele.
export const IGNORAR_MS = 30 * 864e5;
const CRIAR_MS = 5 * 60e3; // o Solar tem esse tempo para criar; depois, o pedido falhou
const PEDIDOS = 'telegram.json';
const lerPedidos = () => ({ ignorados: {}, pedidos: {}, ...lerDados(PEDIDOS, {}) });
function mudarPedidos(fn) {
  const d = lerPedidos();
  fn(d);
  gravarDados(PEDIDOS, d);
  return d;
}
const ROTULOS = { morador: 'Morador', crianca: 'Criança', visita: 'Visita' };
function perfisParaPermitir() {
  const p = permissoesDe(lerJson('permissoes.json', null));
  return Object.entries(p.perfis).map(([id, x]) => ({ id, nome: ROTULOS[id] || x.nome || id }));
}
const LOGIN = /^[a-z0-9._-]{3,32}$/;
const loginEmUso = (l) => moradores().some((m) => String(m.usuario_ha || '').toLowerCase() === l);

async function desconhecido(msg, texto) {
  const chat = String(msg.chat.id);
  const agora = Date.now();
  const d = lerPedidos();
  const p = d.pedidos[chat];
  if (p?.estado === 'login') return escolherLogin(chat, texto);
  if (p?.estado === 'senha') return escolherSenha(chat, msg);
  if (p) return; // esperando os administradores, ou criando
  if (d.ignorados[chat] && agora - d.ignorados[chat] < IGNORAR_MS) return;
  const nome = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ').trim().slice(0, 60) || 'Sem nome';
  const usuario = msg.from?.username ? `@${msg.from.username}` : '';
  mudarPedidos((x) => {
    delete x.ignorados[chat];
    x.pedidos[chat] = { estado: 'esperando', nome, usuario, desde: agora };
  });
  enviar(chat, t('Oi! Eu sou {ASSISTENTE}, de {CASA}, e ainda não conheço você. Avisei quem cuida da casa: se liberarem, eu te aviso aqui.', { ASSISTENTE, CASA }));
  const pedido = { texto: t('{nome} quer falar comigo pelo Telegram e não é da casa. Escreveu: "{texto}"', { nome: `${nome}${usuario ? ` (${usuario})` : ''}`, texto: texto.slice(0, 200) }), botoes: [[{ texto: t('Permitir'), dado: `p:${chat}` }, { texto: t('Ignorar por 30 dias'), dado: `i:${chat}` }]] };
  for (const a of admins()) if (chatDe(a)) await responder(chatDe(a), pedido);
  registrar(`telegram: pedido de quem não é da casa (${nome})`);
}

function escolherLogin(chat, texto) {
  const item = texto.trim().toLowerCase();
  if (item === '/pular') return criar(chat, {});
  if (!LOGIN.test(item)) return enviar(chat, t('Esse login não serve: use de 3 a 32 letras minúsculas, números, ponto, traço ou sublinhado. Ou mande /pular para ficar sem login.'));
  if (loginEmUso(item)) return enviar(chat, t('Esse login já é de alguém da casa. Escolha outro.'));
  mudarPedidos((x) => Object.assign(x.pedidos[chat], { estado: 'senha', login: item }));
  enviar(chat, t('Agora escolha uma senha, com pelo menos 8 caracteres. Eu apago a sua mensagem assim que ler.'));
}
async function escolherSenha(chat, msg) {
  const senha = String(msg.text || '');
  await chamar('deleteMessage', { chat_id: chat, message_id: msg.message_id }).catch((e) => registrar('telegram: não apaguei a senha:', e.message));
  if (senha.length < 8) return enviar(chat, t('A senha precisa de pelo menos 8 caracteres. Mande outra (eu apaguei a mensagem).'));
  const { login } = lerPedidos().pedidos[chat] || {};
  return criar(chat, { usuario: login, senha });
}

// Manda o pedido ao Solar: o arquivo com tudo (a senha só aqui) e o evento só com o número.
async function criar(chat, { usuario = '', senha = '' }) {
  const id = crypto.randomBytes(4).toString('hex');
  const p = lerPedidos().pedidos[chat];
  gravarDados(`novos/${id}.json`, { nome: p.nome, perfil: p.perfil, chat, usuario, senha });
  mudarPedidos((x) => Object.assign(x.pedidos[chat], { estado: 'criando', id, desde: Date.now(), login: usuario }));
  enviar(chat, t('Criando o seu acesso. Leva alguns segundos.'));
  await ha('events/solar_morador_novo', { metodo: 'POST', corpo: { id } }).catch((e) => registrar('telegram: a central não soube do pedido:', e.message));
}

// O Solar criou (o morador apareceu no cadastro), recusou (deixou um .erro) ou não respondeu.
export function conferirPedidos(agora = Date.now()) {
  const d = lerPedidos();
  let mudou = false;
  for (const [chat, p] of Object.entries(d.pedidos)) {
    if (p.estado !== 'criando') {
      if (p.estado !== 'esperando' && agora - p.desde > 864e5) (delete d.pedidos[chat], (mudou = true)); // largou no meio
      continue;
    }
    const m = moradores().find((x) => x.id === p.id);
    const erro = lerDados(`novos/${p.id}.erro`, null);
    if (!m && !erro && agora - p.desde < CRIAR_MS) continue;
    apagarDados(`novos/${p.id}.json`);
    apagarDados(`novos/${p.id}.erro`);
    delete d.pedidos[chat];
    mudou = true;
    if (m) {
      ligadosAgora.set(m.id, chat);
      arrumarMenu(m).catch(() => {});
      enviar(chat, p.login ? t('Pronto, {nome}! Você entrou na casa e o seu login é {login}. Veja o que eu sei com /help.', { nome: m.nome, login: p.login }) : t('Pronto, {nome}! Você entrou na casa. Veja o que eu sei com /help.', { nome: m.nome }));
      avisar('admins', () => t('{nome} entrou na casa pelo Telegram.', { nome: m.nome }));
    } else {
      enviar(chat, t('Não consegui criar o seu acesso. Avisei quem cuida da casa.'));
      avisar('admins', () => t('Não deu para criar o acesso de {nome}: {erro}.', { nome: p.nome, erro: erro?.mensagem || t('o Solar da casa não respondeu (ele precisa estar aberto)') }));
    }
  }
  if (mudou) gravarDados(PEDIDOS, d);
}

// Botões dos pedidos (p: permitir, i: ignorar, f: o perfil escolhido): só para administradores.
async function tocouPedido(q, chatAdmin) {
  const fim = (text) => chamar('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  const a = moradorDoChat(chatAdmin);
  if (a?.perfil !== 'admin') return fim(t('Só um administrador decide isso.'));
  const [tipo, chat, perfil] = q.data.split(':');
  const p = lerPedidos().pedidos[chat];
  const editar = (texto, botoes) => responder(chatAdmin, { texto, botoes }, q.message.message_id);
  if (p?.estado !== 'esperando') {
    await fim(t('Outro administrador já respondeu.'));
    return editar(`${q.message.text || t('Pedido')}\n\n${t('Já respondido.')}`);
  }
  if (tipo === 'i') {
    mudarPedidos((x) => {
      delete x.pedidos[chat];
      x.ignorados[chat] = Date.now();
    });
    await fim('Ignorado.');
    return editar(t('{nome}: ignorado por 30 dias. Se escrever depois disso, eu aviso de novo.', { nome: p.nome }));
  }
  if (tipo === 'p') {
    await fim();
    return editar(t('Em que perfil {nome} entra na casa?', { nome: p.nome }), perfisParaPermitir().map((x) => [{ texto: x.nome, dado: t('f:{chat}:{id}', { chat, id: x.id }) }]));
  }
  const escolhido = perfisParaPermitir().find((x) => x.id === perfil);
  if (tipo !== 'f' || !escolhido) return fim(t('Este perfil não existe mais.'));
  mudarPedidos((x) => Object.assign(x.pedidos[chat], { perfil: escolhido.id, desde: Date.now(), estado: escolhido.id === 'visita' ? 'esperando' : 'login' }));
  await fim(`Liberado como ${escolhido.nome}.`);
  await editar(`${p.nome}: liberado como ${escolhido.nome} por ${a.nome}.`);
  if (escolhido.id === 'visita') return criar(chat, {});
  enviar(chat, t('Você foi liberado na casa como {nome}. Para entrar no Solar e no app da casa, escolha um login: letras minúsculas, números, ponto ou traço. Se não quiser login agora, mande /pular.', { nome: escolhido.nome }));
}

// ---------- Visitas e hóspedes (visitas.mjs) ----------
let nomeDoBot = '';
async function linkDe(c) {
  if (!nomeDoBot) nomeDoBot = (await chamar('getMe', {}, TOKEN)).username; // o link de visita é sempre do bot da casa
  return `https://t.me/${nomeDoBot}?start=v${c.codigo}`;
}
const rotulo = (c) => (c.tipo === 'hospede' ? t('hóspede') : t('visita'));

async function cadastrarVisita(m, chat, tipo, resto) {
  const r = visitas.lerCadastro(tipo, resto);
  if (r.erro) return enviar(chat, r.erro);
  const { convidado: c, novo } = visitas.adicionar(tipo, r.nome, r.ate, m.id);
  if (!novo) {
    if (c.chat) arrumarMenuConvidado(c).catch(() => {});
    return enviar(chat, t('{nome} agora fica como {c} até {v}.', { nome: c.nome, c: rotulo(c), v: visitas.prazo(c.ate) }));
  }
  const link = await linkDe(c).catch(() => '');
  enviar(chat, [
    `Pronto: ${c.nome} fica como ${rotulo(c)} até ${visitas.prazo(c.ate)}. Enquanto isso, as rotinas de casa vazia contam com alguém em casa.`,
    link ? `${WIFI ? t('Mande este link para {nome}: com ele, o bot atende essa pessoa até o fim do prazo (o que o perfil Visita pode, o Wi-Fi e recados para você).', { nome: c.nome }) : t('Mande este link para {nome}: com ele, o bot atende essa pessoa até o fim do prazo (o que o perfil Visita pode e recados para você).', { nome: c.nome })}\n${link}` : t('Não consegui montar o link agora: peça de novo em /visitas.'),
  ].join('\n\n'));
}

function listaDeVisitas(nota = '') {
  const l = visitas.lista();
  const linhas = l.length ? l.map((c) => `${t('{nome}: {tipo} até {prazo}', { nome: c.nome, tipo: rotulo(c), prazo: visitas.prazo(c.ate) })}${c.chat ? '' : t(' (ainda não abriu o link)')}`) : [t('Ninguém cadastrado. Use /visita Ana ou /hospede Ana até 22/12.')];
  return {
    texto: [nota, t('Visitas e hóspedes'), ...linhas].filter(Boolean).join('\n'),
    botoes: l.map((c) => [{ texto: t('Link de {nome}', { nome: c.nome }), dado: `v:l:${c.id}` }, { texto: t('Encerrar {nome}', { nome: c.nome }), dado: `v:e:${c.id}` }]),
  };
}

async function tocouVisita(q, chat) {
  const fim = (text) => chamar('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  const m = moradorDoChat(chat);
  if (!visitas.podeCadastrar(m)) return fim(t('Você não tem acesso a isso.'));
  const [, tipo, id] = q.data.split(':');
  const c = visitas.porId(id);
  if (!c) {
    await fim(t('Essa visita já terminou.'));
    return responder(chat, listaDeVisitas(), q.message.message_id);
  }
  if (tipo === 'l') {
    await fim();
    return enviar(chat, `${c.chat ? t('Link de {nome} (já aberto: vale só no Telegram dessa pessoa):', { nome: c.nome }) : t('Link de {nome}:', { nome: c.nome })}\n${await linkDe(c)}`);
  }
  visitas.encerrar(c.id);
  await fim(`${c.nome}: encerrada.`);
  terminou(c, `${m.nome} encerrou`);
  return responder(chat, listaDeVisitas(`${c.nome}: encerrada.`), q.message.message_id);
}

// O acesso de um convidado acabou (prazo ou encerrado): avisa a pessoa, quem cadastrou e tira o menu.
function terminou(c, motivo = '') {
  if (c.chat) {
    enviar(c.chat, t('Seu acesso à casa terminou. Obrigado pela visita, {nome}!', { nome: c.nome }));
    tirarMenu(c.chat);
  }
  if (!motivo) avisar(c.quem, () => (c.tipo === 'hospede' ? t('A hospedagem de {nome} terminou.', { nome: c.nome }) : t('A visita de {nome} terminou.', { nome: c.nome })));
  registrar(`visitas: ${c.nome} terminou${motivo ? ` (${motivo})` : ''}`);
}

function boasVindasConvidado(c) {
  arrumarMenuConvidado(c).catch(() => {});
  const quem = moradores().find((m) => m.id === c.quem);
  if (quem) avisar(quem.id, () => t('{nome} abriu o link e já fala comigo.', { nome: c.nome }));
  return enviar(c.chat, t('Oi, {nome}! Eu sou {ASSISTENTE}, de {CASA}. Até {v}, você pode falar comigo: veja o que eu sei com /help.', { nome: c.nome, ASSISTENTE, CASA, v: visitas.prazo(c.ate) }));
}

async function tratarConvidado(c, chat, texto, comando) {
  const m = visitas.comoMorador(c);
  const meus = await comandosDoConvidado(c);
  const pode = (x) => meus.some((y) => `/${y.command}` === x);
  const parte = MOSTRAR[comando] || MOSTRAR[texto.toLowerCase()];
  if (parte === 'status' || comando === '/casa') return enviar(chat, t('Isso é só para quem mora aqui.'));
  if (parte) {
    if (!pode(`/${parte}`)) return enviar(chat, t('Você não tem acesso a isso. Veja o que você pode com /help.'));
    return responder(chat, await mostrar(parte, m).catch((e) => ({ texto: t('Não consegui falar com a central da casa ({erro}).', { erro: e.message }) })));
  }
  if (comando === '/wifi') {
    if (!WIFI) return enviar(chat, t('O Wi-Fi não está liberado por aqui.'));
    const [rede, senha = ''] = WIFI.split('|');
    return enviar(chat, `Rede: ${rede.trim()}${senha ? `\nSenha: ${senha.trim()}` : ''}`);
  }
  if (comando === '/start' || comando === '/help' || comando === '/ajuda') {
    arrumarMenuConvidado(c).catch(() => {});
    return enviar(chat, `Oi, ${c.nome}! Até ${visitas.prazo(c.ate)}:\n` + meus.map((x) => `/${x.command}: ${x.description}`).join('\n') + '\nQualquer outra mensagem vira recado.');
  }
  const recado = comando === '/recado' ? texto.replace(/^\S+\s*/, '') : comando.startsWith('/') ? '' : texto;
  if (!recado) return enviar(chat, comando === '/recado' ? t('Escreva o recado depois do comando, ou mande a mensagem direto.') : t('Ainda não sei fazer isso. Veja o que eu sei com /help.'));
  const n = avisar(c.quem, () => t('Recado de {nome} ({tipo}): {recado}', { nome: c.nome, tipo: rotulo(c), recado: recado.slice(0, 1000) }));
  return enviar(chat, n ? t('Recado entregue.') : t('Não consegui entregar: quem te cadastrou está sem Telegram.'));
}

// ---------- Perguntas (script.solar_perguntar, na central) ----------
// A mesma pergunta aparece no Telegram de cada destinatário e nos celulares da casa (o Solar mostra). Vale a primeira
// resposta, de onde vier: a assistente decide (responderPergunta), conta para a central (evento solar_resposta) e
// troca o texto das mensagens daqui, tirando os botões. id -> { id, texto, opcoes, aberta, mensagens: [{ chat, id, token }] }
const perguntas = new Map();
const GUARDAR_PERGUNTA_MS = 24 * 3600e3;
const limparPerguntas = () => {
  for (const [id, p] of perguntas) if (!p.aberta && Date.now() - p.fechadaEm > GUARDAR_PERGUNTA_MS) perguntas.delete(id);
};
async function anotarPergunta(p, nota) {
  for (const m of p.mensagens) {
    await chamar('editMessageText', { chat_id: m.chat, message_id: m.id, text: `${p.texto}\n\n${nota}`, reply_markup: { inline_keyboard: [] } }, m.token).catch((e) => !/not modified/.test(e.message) && registrar('pergunta: não consegui editar:', e.message));
  }
}
export async function perguntar({ id, texto, opcoes, para }) {
  limparPerguntas();
  const antiga = perguntas.get(id);
  if (antiga?.aberta) {
    Object.assign(antiga, { aberta: false, fechadaEm: Date.now() });
    anotarPergunta(antiga, t('Substituída por uma pergunta nova.'));
  }
  // Guarda antes de mandar: o celular pode responder enquanto o Telegram demora.
  const p = { id, texto, opcoes, aberta: true, mensagens: [] };
  perguntas.set(id, p);
  if (!TOKEN) return 0;
  const com = destinatarios(para).filter(chatDe);
  for (const m of com) {
    const chat = chatDe(m);
    const token = tokenPara(chat);
    // No idioma de cada um (a pergunta e os botões vêm prontos da rotina: só as frases do dicionário mudam).
    const idioma = idiomaDoChat(chat);
    const teclado = { inline_keyboard: [] };
    for (let i = 0; i < opcoes.length; i += 3) teclado.inline_keyboard.push(opcoes.slice(i, i + 3).map((o) => ({ text: tPronto(idioma, o.rotulo), callback_data: `r:${id}:${o.valor}`.slice(0, 64) })));
    const enviada = await chamar('sendMessage', { chat_id: chat, text: tPronto(idioma, texto), reply_markup: teclado }, token).catch((e) => registrar('pergunta: não foi para', m.nome, e.message));
    if (enviada) p.mensagens.push({ chat, id: enviada.message_id, token });
  }
  // Respondida enquanto mandava: as mensagens já mostram a resposta.
  if (!p.aberta && p.nota) anotarPergunta(p, p.nota);
  registrar(`pergunta ${id} para ${com.map((m) => m.nome).join(', ') || 'ninguém com Telegram'}`);
  return com.length;
}
// 'ok' na primeira resposta; 'respondida' depois (ou pergunta que a assistente não conhece).
export async function responderPergunta(id, valor, origem, quem) {
  const p = perguntas.get(id);
  if (!p?.aberta) return 'respondida';
  if (!p.opcoes.some((o) => o.valor === valor)) return 'respondida'; // só uma das opções da pergunta
  p.aberta = false;
  try {
    await ha('events/solar_resposta', { metodo: 'POST', corpo: { pergunta: id, resposta: valor, origem, quem } });
  } catch (e) {
    p.aberta = true;
    throw e;
  }
  p.fechadaEm = Date.now();
  const rotuloDela = p.opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;
  const onde = origem === 'telegram' ? '' : ` (${origem})`;
  p.nota = quem ? t('{rotulo}: respondido por {quem}{onde}.', { rotulo: rotuloDela, quem, onde }) : t('{rotulo}: respondido{onde}.', { rotulo: rotuloDela, onde });
  anotarPergunta(p, p.nota);
  return 'ok';
}
// A central desistiu de esperar: tira os botões.
export function fecharPergunta(id) {
  const p = perguntas.get(id);
  if (!p?.aberta) return;
  Object.assign(p, { aberta: false, fechadaEm: Date.now() });
  anotarPergunta(p, t('Ficou sem resposta.'));
}
async function tocouResposta(q) {
  const fim = (text, alerta) => chamar('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: Boolean(alerta) }).catch(() => {});
  const [, id, valor] = q.data.split(':');
  // Só o botão da própria mensagem da pergunta: o Telegram deixa qualquer um mandar o texto que quiser como botão numa
  // mensagem do bot (até na que o bot mandou a um desconhecido), e a resposta pode abrir um portão.
  const p = perguntas.get(id);
  const chat = String(q.message?.chat?.id ?? '');
  if (p && !p.mensagens.some((x) => String(x.chat) === chat && x.id === q.message?.message_id)) return fim(t('Este botão expirou. Peça a lista de novo.'), true);
  const m = moradorDoChat(q.message?.chat?.id);
  const r = await responderPergunta(id, valor, 'telegram', m?.nome || '').catch((e) => (registrar('pergunta:', e.message), 'erro'));
  if (r === 'ok') return fim('Respondido.');
  if (r === 'erro') return fim(t('A central não respondeu. Tente de novo.'), true);
  await fim(t('Essa pergunta já foi respondida.'), true);
  // Sobrou o botão (a assistente reiniciou e esqueceu a pergunta): tira.
  if (!perguntas.has(id)) chamar('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
}

// Um botão tocado: só vale para o chat que recebeu a lista, e o morador de agora (o cadastro pode ter mudado).
async function tocou(q) {
  if (/^r:[a-z0-9_]{1,40}:/i.test(q.data || '')) return tocouResposta(q);
  const daCasa = !donoAtual();
  if (daCasa && /^[pif]:-?\d+(:[\w-]+)?$/.test(q.data || '')) return tocouPedido(q, String(q.message?.chat?.id));
  if (daCasa && /^v:[le]:[0-9a-f]{8}$/.test(q.data || '')) return tocouVisita(q, String(q.message?.chat?.id));
  const guardada = acoes.get(q.data);
  const chat = q.message?.chat?.id;
  const convidado = moradorDoChat(chat) ? null : visitas.doChat(chat);
  const m = moradorDoChat(chat) || (convidado && visitas.comoMorador(convidado));
  const fim = (text) => chamar('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  if (!guardada || !m || guardada.chat !== String(chat) || guardada.token !== tokenAtual()) return fim(t('Este botão expirou. Peça a lista de novo.'));
  acoes.delete(q.data);
  try {
    const r = await agir(guardada.acao, m);
    await fim(r.aviso);
    if (!r.depois) return;
    const [qual, extra] = typeof r.depois === 'string' ? [r.depois] : [r.depois.qual, r.depois.lista];
    if (qual !== 'compras') await espera(1500); // o aparelho leva um instante para contar que mudou
    await responder(chat, await mostrar(qual, m, extra), q.message.message_id);
  } catch (e) {
    await fim(t('Não deu certo: {message}', { message: e.message }).slice(0, 190));
  }
}

export async function iniciarTelegram() {
  if (!TOKEN) return registrar('telegram: sem TELEGRAM_TOKEN (Chaves); bot desligado');
  // Quem não está ligado vê só a ajuda; cada morador, o menu dele (refeito a cada 10 min, se mudou).
  // O de quem ainda não é conhecido, no idioma do Telegram dele (inglês para os outros).
  for (const idioma of ['en', 'pt', 'es']) {
    const corpo = { commands: noIdioma(idioma, () => menu(COMANDOS.filter((c) => c.command === 'help'))), ...(idioma === 'en' ? {} : { language_code: idioma }) };
    chamar('setMyCommands', corpo).catch((e) => registrar('telegram: menu:', e.message));
  }
  arrumarMenus();
  setInterval(arrumarMenus, 10 * 60e3);
  const conferir = () => {
    try {
      conferirPedidos();
    } catch (e) {
      registrar('telegram: pedidos:', e.message);
    }
  };
  conferir();
  setInterval(conferir, 15000);
  const prazos = () => {
    try {
      for (const c of visitas.vencidos()) terminou(c);
    } catch (e) {
      registrar('telegram: visitas:', e.message);
    }
  };
  visitas.publicar(true).catch((e) => registrar('visitas: a central não soube:', e.message)).finally(() => setInterval(prazos, 30000));
  // Bots próprios: confere ao ligar e a cada minuto (o morador pode pôr, trocar ou tirar o token no Solar).
  const proprio = () => {
    try {
      conferirProprios();
    } catch (e) {
      registrar('telegram: bots próprios:', e.message);
    }
  };
  proprio();
  setInterval(proprio, 60e3);
  registrar('telegram: bot da casa ligado');
  await ouvir({ token: TOKEN, dono: '' });
}

// O laço de um bot: pede as mensagens novas e trata cada uma dentro dele (noBot). O da casa não para nunca; o próprio
// para quando o token sai do cadastro, e espera quando outro programa já ouve o mesmo bot (o mordomo, por exemplo).
async function ouvir(bot) {
  ouvindo.add(bot.token);
  try {
    await ouvirBot(bot);
  } finally {
    ouvindo.delete(bot.token);
  }
}
async function ouvirBot(bot) {
  const p = () => proprios.get(bot.dono);
  const vivo = () => !bot.dono || p()?.token === bot.token;
  const quem = bot.dono ? `bot próprio de ${p()?.nome}` : 'bot da casa';
  let offset = 0;
  // Ao ligar, descarta o que ficou parado (não responde mensagens antigas).
  try {
    const velhas = await chamar('getUpdates', { offset: -1, timeout: 0 }, bot.token);
    if (velhas.length) offset = velhas[velhas.length - 1].update_id + 1;
  } catch (e) {
    registrar(`telegram (${quem}):`, e.message);
  }
  if (bot.dono) {
    noBot.run(bot, () => chamar('setMyCommands', { commands: menu(COMANDOS.filter((c) => c.command === 'help')) })).catch(() => {});
    const m = moradores().find((x) => x.id === bot.dono);
    if (m) noBot.run(bot, () => arrumarMenu(m)).catch(() => {});
    registrar(`telegram: ${quem} ligado`);
  }
  while (vivo()) {
    try {
      const novas = await chamar('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, bot.token);
      if (bot.dono && p()) p().conflito = false;
      for (const u of novas) {
        offset = u.update_id + 1;
        if (!vivo()) break;
        const de = u.message?.from || u.callback_query?.from;
        const chat = u.message?.chat?.id ?? u.callback_query?.message?.chat?.id;
        if (chat && de?.language_code) idiomaDoTelegram.set(String(chat), de.language_code);
        await noBot.run(bot, () => noIdioma(idiomaDoChat(chat), async () => {
          if (u.message) await tratar(u.message).catch((e) => registrar('telegram: erro tratando mensagem:', e.message));
          if (u.callback_query) tocou(u.callback_query).catch((e) => registrar('telegram: erro no botão:', e.message));
        }));
      }
    } catch (e) {
      if (bot.dono && p() && (e.conflito || e.definitivo)) {
        // Outro programa ouve este bot, ou o token não vale: os avisos vão pelo bot da casa enquanto isso.
        if (!p().conflito) registrar(`telegram: ${quem} ${e.conflito ? 'já é ouvido por outro programa (o mordomo?)' : 'recusou o token'}; os avisos vão pelo bot da casa e tento de novo em 10 minutos`);
        p().conflito = true;
        await espera(10 * 60e3);
        continue;
      }
      registrar(`telegram (${quem}):`, e.message); // sem internet, token trocado...
      await espera(15000);
    }
  }
  if (bot.dono) registrar('telegram: um bot próprio parou de ser ouvido (o token saiu ou mudou)');
}
