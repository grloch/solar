// Bot do Telegram da casa (TELEGRAM_TOKEN em Chaves). Cada morador liga o próprio Telegram pelo link de uso único
// que o Solar gera ("Meu Telegram"): o link abre o bot com /start <código>, a assistente confere o código no
// telegram-convites.json e conta para a central (evento solar_telegram); o Solar grava o chat no morador. Quem não
// está ligado recebe só a explicação de como ligar. Cada um vê no menu só os comandos que pode usar.
//
// Os avisos saem por uma fila: sem internet, guarda e tenta de novo (a fila vive na memória).
import crypto from 'node:crypto';
import { moradores, destinatarios, quemEstaEmCasa, registrar, ha, lerJson, lerDados, gravarDados, apagarDados, admins, ASSISTENTE, CASA } from './casa.mjs';
import { permissoesDe } from './regras.mjs';
import { agir, casaDo, mostrar, oQuePode } from './comandos.mjs';

const TOKEN = process.env.TELEGRAM_TOKEN || '';
// TELEGRAM_API: outro endereço da API (testes com um Telegram falso).
const API = `${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${TOKEN}/`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Comandos do bot: geram o menu do "/" e o /help (o /ajuda também vale).
const COMANDOS = [
  { command: 'status', description: 'Como está a casa agora' },
  { command: 'luzes', description: 'Acender e apagar as luzes', precisa: 'luzes' },
  { command: 'cenas', description: 'Usar uma cena ou rotina', precisa: 'cenas' },
  { command: 'casa', description: 'Quem está em casa' },
  { command: 'help', description: 'O que eu sei fazer' },
];
const menu = (lista) => lista.map(({ command, description }) => ({ command, description }));
// Os comandos de um morador, pelas permissões dele.
async function comandosDe(m) {
  const pode = oQuePode(await casaDo(m).catch(() => []));
  return COMANDOS.filter((c) => !c.precisa || pode[c.precisa]);
}
// Comandos que mostram uma parte da casa (comandos.mjs), e as palavras que também chamam cada um.
const MOSTRAR = { '/status': 'status', status: 'status', 'relatório': 'status', relatorio: 'status', '/luzes': 'luzes', luzes: 'luzes', '/cenas': 'cenas', cenas: 'cenas' };

async function chamar(metodo, corpo) {
  const r = await fetch(API + metodo, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo || {}),
    signal: AbortSignal.timeout(65000),
  });
  const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
  if (!j.ok) {
    const e = new Error(`${metodo}: ${j.description}`);
    e.definitivo = r.status >= 400 && r.status < 500 && r.status !== 429;
    throw e;
  }
  return j.result;
}

// ---------- Fila de envio ----------
const fila = []; // { chat, texto }
let enviando = false;
async function esvaziar() {
  if (enviando || !TOKEN) return;
  enviando = true;
  try {
    while (fila.length) {
      try {
        await chamar('sendMessage', { chat_id: fila[0].chat, text: fila[0].texto });
      } catch (e) {
        if (!e.definitivo) throw e;
        registrar('telegram: aviso descartado:', e.message); // chat errado etc.: tentar de novo não resolve
      }
      fila.shift();
    }
  } catch (e) {
    registrar('telegram: aviso fica na fila:', e.cause?.code || e.message);
  } finally {
    enviando = false;
  }
}
setInterval(esvaziar, 30000);

export function enviar(chat, texto) {
  if (!chat) return;
  fila.push({ chat: String(chat), texto });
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
      acoes.set(k, { acao: b.acao, chat: String(chat) });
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

// Para quem: o que destinatarios() entende (casa.mjs), sozinho ou numa lista.
export function avisar(para, texto) {
  const com = destinatarios(para).filter(chatDe);
  for (const m of com) enviar(chatDe(m), texto);
  registrar(`aviso para ${[].concat(para).join(', ')}: ${com.length ? com.map((m) => m.nome).join(', ') : 'ninguém com Telegram cadastrado'}`);
  return com.length;
}

// ---------- Quem é quem ----------
// Ligado agora pelo link: vale já, antes de o Solar gravar no moradores.json (morador -> chat).
const ligadosAgora = new Map();
const chatDe = (m) => ligadosAgora.get(m.id) || String(m.telegram_chat || '').trim();
const moradorDoChat = (id) => moradores().find((m) => chatDe(m) === String(id));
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

// O menu do "/" de cada chat: só o que o morador pode. Refeito quando muda (permissões, aparelhos).
const menus = new Map(); // chat -> o que foi mandado
async function arrumarMenu(m) {
  const chat = chatDe(m);
  if (!chat) return;
  const lista = menu(await comandosDe(m));
  const assinatura = JSON.stringify(lista);
  if (menus.get(chat) === assinatura) return;
  await chamar('setMyCommands', { commands: lista, scope: { type: 'chat', chat_id: chat } });
  menus.set(chat, assinatura);
}
async function arrumarMenus() {
  for (const m of moradores()) await arrumarMenu(m).catch((e) => registrar('telegram: menu de', m.nome + ':', e.message));
}

async function casa() {
  const lista = await quemEstaEmCasa();
  const dentro = lista.filter((x) => x.estado === 'home').map((x) => x.morador.nome);
  const fora = lista.filter((x) => x.estado !== 'home').map((x) => x.morador.nome);
  if (!lista.length) return 'A casa ainda não tem moradores cadastrados.';
  return [
    dentro.length ? `Em casa: ${dentro.join(', ')}.` : 'Ninguém em casa.',
    fora.length ? `Fora: ${fora.join(', ')}.` : '',
  ].filter(Boolean).join('\n');
}

async function tratar(msg) {
  const chat = msg.chat?.id;
  const texto = String(msg.text || '').trim();
  if (!chat || !texto) return;
  const comando = texto.split(/[\s@]/)[0].toLowerCase();
  const codigo = comando === '/start' ? texto.split(/\s+/)[1] || '' : '';
  if (codigo) {
    const ligado = /^[\w-]{20,64}$/.test(codigo) ? usarCodigo(codigo, chat) : null;
    if (!ligado) return enviar(chat, 'Este link não vale mais (expira em 10 minutos e serve uma vez só). Gere outro no Solar, em "Meu Telegram".');
    arrumarMenu(ligado).catch(() => {});
    return enviar(chat, `Pronto, ${ligado.nome}! Agora eu te conheço: os avisos da casa chegam aqui. Veja o que eu sei com /help.`);
  }
  const m = moradorDoChat(chat);
  if (!m) return msg.chat.type === 'private' ? desconhecido(msg, texto) : undefined;
  const meus = await comandosDe(m);
  const parte = MOSTRAR[comando] || MOSTRAR[texto.toLowerCase()];
  const pode = (c) => meus.some((x) => `/${x.command}` === c);
  if (parte && !pode(`/${parte}`)) return enviar(chat, 'Você não tem acesso a isso. Veja o que você pode com /help.');
  if (parte) return responder(chat, await mostrar(parte, m).catch((e) => ({ texto: `Não consegui falar com a central da casa (${e.message}).` })));
  if (comando === '/start' || comando === '/ajuda' || comando === '/help') {
    arrumarMenu(m).catch(() => {});
    return enviar(chat, `Oi, ${m.nome}! Eu sou ${ASSISTENTE}.\n` + meus.map((c) => `/${c.command}: ${c.description}`).join('\n'));
  }
  if (comando === '/casa') return enviar(chat, await casa().catch((e) => `Não consegui falar com a central da casa (${e.message}).`));
  enviar(chat, 'Ainda não sei fazer isso. Veja o que eu sei com /help.');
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
  enviar(chat, `Oi! Eu sou ${ASSISTENTE}, de ${CASA}, e ainda não conheço você. Avisei quem cuida da casa: se liberarem, eu te aviso aqui.`);
  const pedido = { texto: `${nome}${usuario ? ` (${usuario})` : ''} quer falar comigo pelo Telegram e não é da casa. Escreveu: "${texto.slice(0, 200)}"`, botoes: [[{ texto: 'Permitir', dado: `p:${chat}` }, { texto: 'Ignorar por 30 dias', dado: `i:${chat}` }]] };
  for (const a of admins()) if (chatDe(a)) await responder(chatDe(a), pedido);
  registrar(`telegram: pedido de quem não é da casa (${nome})`);
}

function escolherLogin(chat, texto) {
  const t = texto.trim().toLowerCase();
  if (t === '/pular') return criar(chat, {});
  if (!LOGIN.test(t)) return enviar(chat, 'Esse login não serve: use de 3 a 32 letras minúsculas, números, ponto, traço ou sublinhado. Ou mande /pular para ficar sem login.');
  if (loginEmUso(t)) return enviar(chat, 'Esse login já é de alguém da casa. Escolha outro.');
  mudarPedidos((x) => Object.assign(x.pedidos[chat], { estado: 'senha', login: t }));
  enviar(chat, 'Agora escolha uma senha, com pelo menos 8 caracteres. Eu apago a sua mensagem assim que ler.');
}
async function escolherSenha(chat, msg) {
  const senha = String(msg.text || '');
  await chamar('deleteMessage', { chat_id: chat, message_id: msg.message_id }).catch((e) => registrar('telegram: não apaguei a senha:', e.message));
  if (senha.length < 8) return enviar(chat, 'A senha precisa de pelo menos 8 caracteres. Mande outra (eu apaguei a mensagem).');
  const { login } = lerPedidos().pedidos[chat] || {};
  return criar(chat, { usuario: login, senha });
}

// Manda o pedido ao Solar: o arquivo com tudo (a senha só aqui) e o evento só com o número.
async function criar(chat, { usuario = '', senha = '' }) {
  const id = crypto.randomBytes(4).toString('hex');
  const p = lerPedidos().pedidos[chat];
  gravarDados(`novos/${id}.json`, { nome: p.nome, perfil: p.perfil, chat, usuario, senha });
  mudarPedidos((x) => Object.assign(x.pedidos[chat], { estado: 'criando', id, desde: Date.now(), login: usuario }));
  enviar(chat, 'Criando o seu acesso. Leva alguns segundos.');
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
      enviar(chat, `Pronto, ${m.nome}! Você entrou na casa${p.login ? ` e o seu login é ${p.login}` : ''}. Veja o que eu sei com /help.`);
      avisar('admins', `${m.nome} entrou na casa pelo Telegram.`);
    } else {
      enviar(chat, 'Não consegui criar o seu acesso. Avisei quem cuida da casa.');
      avisar('admins', `Não deu para criar o acesso de ${p.nome}: ${erro?.mensagem || 'o Solar da casa não respondeu (ele precisa estar aberto)'}.`);
    }
  }
  if (mudou) gravarDados(PEDIDOS, d);
}

// Botões dos pedidos (p: permitir, i: ignorar, f: o perfil escolhido): só para administradores.
async function tocouPedido(q, chatAdmin) {
  const fim = (text) => chamar('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  const a = moradorDoChat(chatAdmin);
  if (a?.perfil !== 'admin') return fim('Só um administrador decide isso.');
  const [tipo, chat, perfil] = q.data.split(':');
  const p = lerPedidos().pedidos[chat];
  const editar = (texto, botoes) => responder(chatAdmin, { texto, botoes }, q.message.message_id);
  if (p?.estado !== 'esperando') {
    await fim('Outro administrador já respondeu.');
    return editar(`${q.message.text || 'Pedido'}\n\nJá respondido.`);
  }
  if (tipo === 'i') {
    mudarPedidos((x) => {
      delete x.pedidos[chat];
      x.ignorados[chat] = Date.now();
    });
    await fim('Ignorado.');
    return editar(`${p.nome}: ignorado por 30 dias. Se escrever depois disso, eu aviso de novo.`);
  }
  if (tipo === 'p') {
    await fim();
    return editar(`Em que perfil ${p.nome} entra na casa?`, perfisParaPermitir().map((x) => [{ texto: x.nome, dado: `f:${chat}:${x.id}` }]));
  }
  const escolhido = perfisParaPermitir().find((x) => x.id === perfil);
  if (tipo !== 'f' || !escolhido) return fim('Este perfil não existe mais.');
  mudarPedidos((x) => Object.assign(x.pedidos[chat], { perfil: escolhido.id, desde: Date.now(), estado: escolhido.id === 'visita' ? 'esperando' : 'login' }));
  await fim(`Liberado como ${escolhido.nome}.`);
  await editar(`${p.nome}: liberado como ${escolhido.nome} por ${a.nome}.`);
  if (escolhido.id === 'visita') return criar(chat, {});
  enviar(chat, `Você foi liberado na casa como ${escolhido.nome}. Para entrar no Solar e no app da casa, escolha um login: letras minúsculas, números, ponto ou traço. Se não quiser login agora, mande /pular.`);
}

// Um botão tocado: só vale para o chat que recebeu a lista, e o morador de agora (o cadastro pode ter mudado).
async function tocou(q) {
  if (/^[pif]:-?\d+(:[\w-]+)?$/.test(q.data || '')) return tocouPedido(q, String(q.message?.chat?.id));
  const guardada = acoes.get(q.data);
  const chat = q.message?.chat?.id;
  const m = moradorDoChat(chat);
  const fim = (text) => chamar('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  if (!guardada || !m || guardada.chat !== String(chat)) return fim('Este botão expirou. Peça a lista de novo.');
  acoes.delete(q.data);
  try {
    const r = await agir(guardada.acao, m);
    await fim(r.aviso);
    if (!r.depois) return;
    await espera(1500); // o aparelho leva um instante para contar que mudou
    await responder(chat, await mostrar(r.depois, m), q.message.message_id);
  } catch (e) {
    await fim(`Não deu certo: ${e.message}`.slice(0, 190));
  }
}

export async function iniciarTelegram() {
  if (!TOKEN) return registrar('telegram: sem TELEGRAM_TOKEN (Chaves); bot desligado');
  let offset = 0;
  // Ao ligar, descarta o que ficou parado (não responde mensagens antigas).
  try {
    const velhas = await chamar('getUpdates', { offset: -1, timeout: 0 });
    if (velhas.length) offset = velhas[velhas.length - 1].update_id + 1;
  } catch (e) {
    registrar('telegram:', e.message);
  }
  // Quem não está ligado vê só a ajuda; cada morador, o menu dele (refeito a cada 10 min, se mudou).
  chamar('setMyCommands', { commands: menu(COMANDOS.filter((c) => c.command === 'help')) }).catch((e) => registrar('telegram: menu:', e.message));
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
  registrar('telegram: bot da casa ligado');
  for (;;) {
    try {
      const novas = await chamar('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
      for (const u of novas) {
        offset = u.update_id + 1;
        if (u.message) await tratar(u.message).catch((e) => registrar('telegram: erro tratando mensagem:', e.message));
        if (u.callback_query) tocou(u.callback_query).catch((e) => registrar('telegram: erro no botão:', e.message));
      }
    } catch (e) {
      registrar('telegram:', e.message); // sem internet, token trocado...
      await espera(15000);
    }
  }
}
