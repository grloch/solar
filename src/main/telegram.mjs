// Ligar o Telegram de um morador ao cadastro dele. Quem pede o link é o próprio morador (ou o administrador por
// ele), no Solar que cuida da casa: o link abre o bot da casa com um código de uso único que vale 10 minutos.
// O código fica na casa só como resumo (sha256), no telegram-convites.json; a assistente confere, responde e conta
// para a central (evento solar_telegram, com o resumo e o chat). O Solar confere de novo e grava o chat em
// moradores.json. Quem ainda não tem o Telegram ligado não fala com o bot.
import crypto from 'node:crypto';
import { escrever, ler, rodar } from './executor.mjs';
import { t } from './traduzir.mjs';
export { ligarTelegram } from './moradores.mjs';

export const CONVITES = 'telegram-convites.json';
export const VALIDADE_MS = 10 * 60e3;
export const resumoDe = (codigo) => crypto.createHash('sha256').update(String(codigo)).digest('hex');

// As contas, sem ler nem gravar (o scripts/checar.mjs testa): a lista com o convite novo do morador (o anterior dele
// sai), e o convite usado (null: não existe ou expirou) com a lista sem ele.
const validos = (lista, agora) => (Array.isArray(lista) ? lista : []).filter((c) => c && c.expira > agora);
export const comConvite = (lista, morador, codigo, agora) => [...validos(lista, agora).filter((c) => c.morador !== morador), { resumo: resumoDe(codigo), morador, expira: agora + VALIDADE_MS }];
export function semConvite(lista, resumo, agora) {
  const l = validos(lista, agora);
  const c = l.find((x) => x.resumo === resumo);
  return { morador: c?.morador || null, lista: l.filter((x) => x !== c) };
}

async function lerConvites(destino) {
  try {
    return JSON.parse((await ler(destino, CONVITES)) || '[]');
  } catch {
    return [];
  }
}
const gravar = (destino, lista) => escrever(destino, CONVITES, JSON.stringify(lista, null, 2) + '\n', { privado: true });

// Um convite novo para o morador. Devolve o código, que só vai no link.
export async function criarConvite(destino, morador, agora = Date.now()) {
  const codigo = crypto.randomBytes(24).toString('base64url');
  await gravar(destino, comConvite(await lerConvites(destino), morador, codigo, agora));
  return codigo;
}

// O convite usado: devolve o morador dele (null: não existe ou expirou) e o apaga.
export async function usarConvite(destino, resumo, agora = Date.now()) {
  const r = semConvite(await lerConvites(destino), resumo, agora);
  if (r.morador) await gravar(destino, r.lista);
  return r.morador;
}

// O nome do bot (para o link t.me/<nome>). getMe não atrapalha a assistente, que fica escutando o bot.
let doToken = { token: '', nome: '' };
export async function nomeDoBot(token, api = 'https://api.telegram.org') {
  if (doToken.token === token && doToken.nome) return doToken.nome;
  const r = await fetch(`${api}/bot${token}/getMe`, { signal: AbortSignal.timeout(10000) }).then((x) => x.json()).catch(() => null);
  if (!r?.ok || !r.result?.username) throw new Error(t('O Telegram não reconheceu o token do bot (Avançado, Chaves).'));
  doToken = { token, nome: r.result.username };
  return doToken.nome;
}
export const linkDoConvite = (bot, codigo) => `https://t.me/${bot}?start=${codigo}`;

// ---------- Quem a assistente deixou entrar pelo Telegram ----------
// Um administrador liberou alguém de fora no bot: a assistente deixa o pedido em assistente-dados/novos/<id>.json
// (nome, perfil, chat e, se a pessoa escolheu, login e senha) e avisa a central só com o id (evento
// solar_morador_novo). O Solar lê, apaga na hora (a senha não fica no disco) e cria o morador.
const PASTA_NOVOS = 'assistente-dados/novos';
export const idDoPedido = (id) => (/^[0-9a-f]{8}$/.test(String(id || '')) ? String(id) : '');

// O pedido, já conferido (null: não serve). Sem ler nem gravar: o checar testa.
export function moradorDoPedido(p, { id, perfis, nomes, logins }) {
  if (!p || !perfis[p.perfil] || p.perfil === 'admin' || !/^-?\d{1,20}$/.test(String(p.chat || ''))) return null;
  const base = String(p.nome || '').trim().slice(0, 60) || 'Sem nome';
  let nome = base;
  for (let i = 2; nomes.some((n) => n.toLowerCase() === nome.toLowerCase()); i++) nome = `${base} ${i}`;
  const usuario = String(p.usuario || '').toLowerCase();
  const m = { id, nome, perfil: p.perfil };
  if (usuario) {
    if (!/^[a-z0-9._-]{3,32}$/.test(usuario) || String(p.senha || '').length < 8) return null;
    if (logins.includes(usuario)) return null;
    Object.assign(m, { usuario_ha: usuario, senha_ha: String(p.senha) });
  }
  return { morador: m, chat: String(p.chat) };
}

// Lê o pedido e o apaga (o arquivo tem a senha).
export async function lerPedido(destino, id) {
  const caminho = `${PASTA_NOVOS}/${id}.json`;
  const texto = await ler(destino, caminho);
  await rodar(destino, `rm -f "$HOME/solar/${caminho}"`);
  try {
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}
// O motivo da recusa, para a assistente contar à pessoa e aos administradores (sem segredos).
export const recusarPedido = (destino, id, mensagem) => escrever(destino, `${PASTA_NOVOS}/${id}.erro`, JSON.stringify({ mensagem }) + '\n');
