// Bot do Telegram da casa (TELEGRAM_TOKEN em Chaves). Cada morador é reconhecido pelo chat que o
// administrador cadastrou em Moradores (Chat do Telegram). Quem não é morador recebe o código do chat
// dele (para o administrador cadastrar) e os administradores ficam sabendo do pedido; depois, silêncio.
//
// Os avisos saem por uma fila: sem internet, guarda e tenta de novo (a fila vive na memória).
import { moradores, admins, quemEstaEmCasa, registrar, ASSISTENTE, CASA } from './casa.mjs';

const TOKEN = process.env.TELEGRAM_TOKEN || '';
// TELEGRAM_API: outro endereço da API (testes com um Telegram falso).
const API = `${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${TOKEN}/`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Comandos do bot: geram o menu do "/" e o /ajuda.
const COMANDOS = [
  { command: 'casa', description: 'Quem está em casa' },
  { command: 'ajuda', description: 'O que eu sei fazer' },
];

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

// Para quem: "admins", "todos", o id de um morador ou o nome da Pessoa dele.
export function avisar(para, texto) {
  const lista = para === 'todos' ? moradores() : para === 'admins' ? admins() : moradores().filter((m) => m.id === para || m.pessoa === para);
  const com = lista.filter((m) => m.telegram_chat);
  for (const m of com) enviar(m.telegram_chat, texto);
  registrar(`aviso para ${para}: ${com.length ? com.map((m) => m.nome).join(', ') : 'ninguém com Telegram cadastrado'}`);
  return com.length;
}

// ---------- Conversa ----------
const moradorDoChat = (id) => moradores().find((m) => String(m.telegram_chat || '').trim() === String(id));
const avisados = new Set(); // chats de fora que já receberam a resposta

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
  const m = moradorDoChat(chat);
  if (!m) {
    if (avisados.has(chat)) return;
    avisados.add(chat);
    const quem = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || 'alguém';
    enviar(chat, `Oi! Eu sou ${ASSISTENTE}, de ${CASA}. Ainda não conheço você.\nSeu código é ${chat}: peça para quem cuida da casa colocar em Moradores, no campo "Chat do Telegram".`);
    avisar('admins', `${quem} pediu para falar comigo (código ${chat}). Se for da casa, coloque o código em Moradores > Chat do Telegram.`);
    return;
  }
  const comando = texto.split(/[\s@]/)[0].toLowerCase();
  if (comando === '/start' || comando === '/ajuda' || comando === '/help') {
    return enviar(chat, `Oi, ${m.nome}! Eu sou ${ASSISTENTE}.\n` + COMANDOS.map((c) => `/${c.command}: ${c.description}`).join('\n'));
  }
  if (comando === '/casa') return enviar(chat, await casa().catch((e) => `Não consegui falar com a central da casa (${e.message}).`));
  enviar(chat, 'Ainda não sei fazer isso. Veja o que eu sei com /ajuda.');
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
  chamar('setMyCommands', { commands: COMANDOS }).catch((e) => registrar('telegram: menu:', e.message));
  registrar('telegram: bot da casa ligado');
  for (;;) {
    try {
      const novas = await chamar('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
      for (const u of novas) {
        offset = u.update_id + 1;
        if (u.message) await tratar(u.message).catch((e) => registrar('telegram: erro tratando mensagem:', e.message));
      }
    } catch (e) {
      registrar('telegram:', e.message); // sem internet, token trocado...
      await espera(15000);
    }
  }
}
