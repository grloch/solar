// O Gmail de cada morador, só para ler: os e-mails não lidos da caixa de entrada (todas as guias: o que não foi arquivado) na Casa, na página Hoje e no
// resumo do dia. Cada um liga a própria conta em Meu perfil, por um passo a passo, de um de dois jeitos. O fácil: a senha
// de app do Google, pelo IMAP (lerPorSenha, mais abaixo). O outro, para quem não tem a senha de app (conta sem a
// verificação em duas etapas, ou de empresa que a bloqueia): o Google só libera a leitura do Gmail a um "app" cadastrado
// no Google Cloud, e cada pessoa cria o seu (a chave do tipo "App para computador"). O login é o
// do Google para programas de computador: o navegador abre, a pessoa autoriza e a volta chega no 127.0.0.1, numa porta
// qualquer (esse tipo de chave aceita qualquer uma), com PKCE. A conta (a chave, o refresh token e o endereço) fica nos
// segredos do morador. A permissão é só de leitura (gmail.readonly): o Solar nunca manda, apaga nem muda nada.
import crypto from 'node:crypto';
import http from 'node:http';
import tls from 'node:tls';
import { t } from './traduzir.mjs';

const ESCOPO = 'https://www.googleapis.com/auth/gmail.readonly';
const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const LOGIN_MS = 5 * 60e3;
const GUARDA_MS = 2 * 60e3; // a Hoje e o resumo leem juntos: uma leitura serve aos dois
const QUANTOS = 8; // os mais novos que vão à tela (a contagem vai até 50)

// A chave do "App para computador": o ID termina em .apps.googleusercontent.com e o segredo começa com GOCSPX-.
export const ehIdDoGoogle = (v) => /^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$/i.test(String(v || '').trim());
export const ehSegredoDoGoogle = (v) => /^GOCSPX-[\w-]{10,}$/.test(String(v || '').trim());

const base64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pagina = (texto) => `<!doctype html><meta charset="utf-8"><title>Solar</title><body style="font-family:system-ui;background:#121212;color:#eee;display:grid;place-items:center;height:100vh;margin:0;padding:24px;text-align:center"><p style="max-width:520px;line-height:1.5">${texto}</p></body>`;

// O erro que o Google devolve, numa frase para quem não é técnico.
export function erroDoGoogle(codigo) {
  if (codigo === 'access_denied') return t('O acesso não foi autorizado no Google. Se apareceu "Acesso bloqueado", confira o passo Publicar o app.');
  if (codigo === 'invalid_client' || codigo === 'unauthorized_client' || codigo === 'deleted_client') return t('O Google não reconheceu a chave. Volte ao passo Criar a chave e copie de novo o ID e o segredo.');
  if (codigo === 'invalid_grant') return t('O Google desligou esta conta do Solar. Ligue de novo em Meu perfil.');
  if (codigo === 'admin_policy_enforced' || codigo === 'org_internal') return t('A conta é de uma empresa ou escola que não deixa ligar programas de fora. Use uma conta pessoal do Gmail.');
  return t('O Google não completou o login ({codigo}).', { codigo: String(codigo || '?').slice(0, 40) });
}

async function token(corpo, buscar) {
  const r = await buscar(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corpo).toString(), signal: AbortSignal.timeout(15e3) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(erroDoGoogle(d.error));
    e.contaCaiu = ['invalid_grant', 'invalid_client', 'unauthorized_client', 'deleted_client'].includes(d.error);
    throw e;
  }
  return d;
}

async function pedir(acesso, caminho, buscar) {
  const r = await buscar(API + caminho, { headers: { Authorization: `Bearer ${acesso}` }, signal: AbortSignal.timeout(12e3) });
  const d = await r.json().catch(() => null);
  if (r.ok) return d;
  const motivo = d?.error?.errors?.[0]?.reason || d?.error?.status || '';
  const e = new Error(
    r.status === 403 && /accessNotConfigured|SERVICE_DISABLED/i.test(JSON.stringify(d || {})) ? t('A API do Gmail está desligada no seu projeto do Google. Volte ao passo Ligar a API do Gmail.')
      : r.status === 401 ? t('O Google pediu o login de novo. Ligue de novo em Meu perfil.')
        : r.status === 429 ? t('O Gmail pediu um tempo. Tente de novo em instantes.')
          : t('O Gmail não respondeu como esperado ({status}).', { status: r.status }),
  );
  e.status = r.status;
  e.motivo = motivo;
  throw e;
}

// Abre o login do Google e espera a volta (5 min). Devolve a conta: { clientId, segredo, refresh, email }.
export function entrar({ clientId, segredo, abrir, buscar = fetch }) {
  const verificador = base64url(crypto.randomBytes(48));
  const desafio = base64url(crypto.createHash('sha256').update(verificador).digest());
  const estado = base64url(crypto.randomBytes(16));
  return new Promise((ok, falhou) => {
    let feito = false;
    let volta = '';
    const fim = (erro, valor) => {
      if (feito) return;
      feito = true;
      clearTimeout(prazo);
      servidor.close();
      erro ? falhou(erro) : ok(valor);
    };
    const servidor = http.createServer(async (req, res) => {
      const u = new URL(req.url, volta);
      if (u.pathname !== '/gmail') return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (u.searchParams.get('state') !== estado) return res.end(pagina(t('Este link de login não é mais válido. Tente de novo pelo Solar.')));
      const codigo = u.searchParams.get('code');
      if (!codigo) {
        const erro = erroDoGoogle(u.searchParams.get('error'));
        res.end(pagina(t('O Gmail não foi ligado: {erro} Pode fechar esta página e voltar ao Solar.', { erro })));
        return fim(new Error(erro));
      }
      try {
        const item = await token({ grant_type: 'authorization_code', code: codigo, redirect_uri: volta, client_id: clientId, client_secret: segredo, code_verifier: verificador }, buscar);
        if (!item.refresh_token) throw new Error(t('O Google não deu o acesso permanente. Tente de novo.'));
        if (!String(item.scope || '').includes(ESCOPO)) throw new Error(t('Faltou marcar a caixa que deixa o Solar ler os e-mails. Tente de novo e marque a caixa.'));
        const perfil = await pedir(item.access_token, '/profile', buscar).catch(() => null);
        res.end(pagina(t('Gmail ligado ao Solar. Pode fechar esta página e voltar ao Solar.')));
        fim(null, { clientId, segredo, refresh: item.refresh_token, email: perfil?.emailAddress || '' });
      } catch (e) {
        res.end(pagina(t('Não deu para ligar o Gmail: {erro} Volte ao Solar e tente de novo.', { erro: e.message })));
        fim(e);
      }
    });
    const prazo = setTimeout(() => fim(new Error(t('O login do Google não terminou a tempo. Clique de novo em Ligar o meu Gmail.'))), LOGIN_MS);
    servidor.on('error', fim);
    // Porta livre qualquer no 127.0.0.1: a chave de "App para computador" aceita a volta em qualquer uma.
    servidor.listen(0, '127.0.0.1', () => {
      volta = `http://127.0.0.1:${servidor.address().port}/gmail`;
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: volta, response_type: 'code', scope: ESCOPO, access_type: 'offline', prompt: 'consent', code_challenge: desafio, code_challenge_method: 'S256', state: estado });
      abrir(`${AUTORIZAR}?${q}`);
    });
  });
}

// "Fulano <a@b.com>" vira "Fulano"; sem nome, o endereço.
export function remetente(de) {
  const s = String(de || '').trim();
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return (m ? m[1].trim() || m[2] : s).slice(0, 80);
}

// O que vai à tela: quantos não lidos (até 50, "mais" se passar) e os mais novos, sem o corpo do e-mail.
export function resumir(lista, mensagens) {
  const cabecalho = (m, nome) => m?.payload?.headers?.find((h) => h.name.toLowerCase() === nome)?.value || '';
  return {
    naoLidos: (lista?.messages || []).length,
    mais: Boolean(lista?.nextPageToken),
    emails: mensagens.filter(Boolean).map((m) => ({
      id: String(m.id),
      de: remetente(cabecalho(m, 'from')),
      assunto: cabecalho(m, 'subject').slice(0, 160) || t('(sem assunto)'),
      quando: Number(m.internalDate) || null,
      importante: (m.labelIds || []).includes('IMPORTANT'),
    })),
  };
}

// ---------- O jeito fácil: a senha de app do Google, pelo IMAP ----------
// Com a verificação em duas etapas ligada, o Google dá uma "senha de app" (16 letras) que só serve para ler e-mail num
// programa. O Solar entra no imap.gmail.com com ela, só olhando (EXAMINE: nada fica marcado como lido), e usa as extensões
// do Gmail: a busca dele (X-GM-RAW), o id da mensagem na web (X-GM-MSGID) e a marca de importante.
// A conta fica nos segredos do morador como { tipo: 'senha', email, senha }.
export const ehEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
export const senhaDeApp = (v) => String(v || '').replace(/\s+/g, '');
export const ehSenhaDeApp = (v) => /^[a-z]{16}$/i.test(senhaDeApp(v));
const aspas = (s) => `"${String(s).replace(/(["\\])/g, '\\$1')}"`;

// Uma conversa IMAP: cmd(linha) devolve tudo o que veio até a resposta com a etiqueta dele (ou erro com o motivo).
function conversaImap({ conectar }) {
  return new Promise((pronto, falhou) => {
    const s = conectar();
    let buf = '';
    let espera = null;
    let n = 0;
    const conferir = () => {
      if (!espera) return;
      const m = buf.match(espera.re);
      if (!m) return;
      const tudo = buf;
      buf = '';
      const e = espera;
      espera = null;
      e.ok(tudo);
    };
    const esperar = (re) => new Promise((ok, nao) => { espera = { re, ok, nao }; conferir(); });
    const caiu = (erro) => {
      if (espera) espera.nao(erro);
      espera = null;
      falhou(erro);
    };
    s.setTimeout?.(20e3, () => { s.destroy(); caiu(new Error(t('O Gmail não respondeu a tempo.'))); });
    s.on('data', (d) => { buf += d.toString('latin1'); if (buf.length > 4e6) s.destroy(); conferir(); });
    s.on('error', () => caiu(new Error(t('Não deu para falar com o Gmail. Confira a internet.'))));
    s.on('close', () => caiu(new Error(t('O Gmail fechou a conexão.'))));
    const cmd = async (linha) => {
      const tag = `s${++n}`;
      s.write(`${tag} ${linha}\r\n`);
      const r = await esperar(new RegExp(`(?:^|\\r\\n)${tag} (OK|NO|BAD)([^\\r\\n]*)\\r\\n$`));
      const [, estado, texto] = r.match(new RegExp(`${tag} (OK|NO|BAD)([^\\r\\n]*)\\r\\n$`));
      if (estado !== 'OK') throw Object.assign(new Error(texto.trim()), { imap: estado });
      return r;
    };
    const fechar = () => { try { s.write('z LOGOUT\r\n'); s.end(); } catch { /* já fechou */ } };
    esperar(/^\* OK[^\r\n]*\r\n/).then(() => pronto({ cmd, fechar }), falhou);
  });
}

// O motivo do NO do LOGIN, numa frase.
function erroDoLogin(e) {
  const s = String(e?.message || '');
  if (/application-specific password required/i.test(s)) return t('Essa é a senha normal da conta. O Solar precisa da senha de app, a de 16 letras que o Google cria no passo anterior.');
  if (/AUTHENTICATIONFAILED|Invalid credentials/i.test(s)) return t('O Google não aceitou o e-mail e a senha de app. Confira o e-mail e copie a senha de app de novo.');
  if (/web login required|WEBALERT/i.test(s)) return t('O Google pediu para confirmar a entrada pelo navegador. Abra o Gmail no navegador, confirme que foi você e tente de novo.');
  return e?.imap ? t('O Gmail recusou a entrada ({motivo}).', { motivo: s.slice(0, 80) }) : s;
}

// "=?UTF-8?B?...?=" e "=?ISO-8859-1?Q?...?=" (os cabeçalhos com acento) viram texto.
export function decodificarCabecalho(s) {
  return String(s || '')
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, tipo, texto) => {
      const bytes = tipo.toUpperCase() === 'B' ? Buffer.from(texto, 'base64') : Buffer.from(texto.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_x, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
      try {
        return new TextDecoder(charset.toLowerCase()).decode(bytes);
      } catch {
        return bytes.toString('utf8');
      }
    });
}

// As mensagens de um "UID FETCH" (o cabeçalho vem como literal {n}): { id, de, assunto, quando, importante }.
export function mensagensDoFetch(r) {
  const saida = [];
  const inicio = /\* \d+ FETCH \(/g;
  let m;
  while ((m = inicio.exec(r))) {
    const lit = /\{(\d+)\}\r\n/g;
    lit.lastIndex = m.index + m[0].length;
    const l = lit.exec(r);
    if (!l) break;
    const comeca = l.index + l[0].length;
    const fim = comeca + Number(l[1]);
    const meta = r.slice(m.index, l.index) + r.slice(fim, r.indexOf('\r\n', fim));
    const cabecalho = Buffer.from(r.slice(comeca, fim), 'latin1').toString('utf8').replace(/\r\n[ \t]+/g, ' ');
    const campo = (nome) => decodificarCabecalho(cabecalho.match(new RegExp(`^${nome}:[ \\t]*(.*)$`, 'im'))?.[1] || '').trim();
    const msgid = meta.match(/X-GM-MSGID (\d+)/)?.[1];
    const data = meta.match(/INTERNALDATE "([^"]+)"/)?.[1];
    saida.push({
      id: msgid ? BigInt(msgid).toString(16) : '',
      de: remetente(campo('From')),
      assunto: campo('Subject').slice(0, 160) || t('(sem assunto)'),
      quando: data ? Date.parse(data.replace(/^(\d+)-(\w+)-(\d+)/, '$1 $2 $3')) || null : null,
      importante: /X-GM-LABELS \([^)]*\\\\?Important/i.test(meta),
    });
    inicio.lastIndex = fim;
  }
  return saida;
}

// Entra, lê os não lidos da caixa de entrada (até 50) e os mais novos, e sai. Com `soEntrar`, só confere a senha.
export async function lerPorSenha({ email, senha }, { conectar, soEntrar = false } = {}) {
  const c = await conversaImap({ conectar: conectar || (() => tls.connect({ host: 'imap.gmail.com', port: 993, servername: 'imap.gmail.com' })) });
  try {
    try {
      await c.cmd(`LOGIN ${aspas(String(email).trim())} ${aspas(senhaDeApp(senha))}`);
    } catch (e) {
      throw Object.assign(new Error(erroDoLogin(e)), { contaCaiu: e.imap === 'NO' });
    }
    if (soEntrar) return null;
    await c.cmd('EXAMINE INBOX');
    const buscar = async (q) => ((await c.cmd(`UID SEARCH X-GM-RAW ${aspas(q)}`)).match(/^\* SEARCH([ \d]*)\r$/m)?.[1] || '').trim().split(/\s+/).filter(Boolean).map(Number).sort((a, b) => b - a);
    const uids = await buscar('is:unread'); // na INBOX: o que não foi arquivado, de todas as guias
    const novos = uids.slice(0, QUANTOS);
    const emails = novos.length ? mensagensDoFetch(await c.cmd(`UID FETCH ${novos.join(',')} (UID X-GM-MSGID X-GM-LABELS INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT)])`)).sort((a, b) => (b.quando || 0) - (a.quando || 0)) : [];
    return { naoLidos: Math.min(uids.length, 50), mais: uids.length > 50, emails };
  } finally {
    c.fechar();
  }
}

// lerConta(id) e gravarConta(id, conta) guardam a conta nos segredos de cada morador.
export function criarGmail({ lerConta, gravarConta, buscar = fetch, conectar }) {
  const acessos = new Map(); // morador -> { token, ate }
  const guardados = new Map(); // morador -> { em, dados }
  async function acesso(id, conta) {
    const a = acessos.get(id);
    if (a && a.ate > Date.now() + 60e3) return a.token;
    try {
      const item = await token({ grant_type: 'refresh_token', refresh_token: conta.refresh, client_id: conta.clientId, client_secret: conta.segredo }, buscar);
      acessos.set(id, { token: item.access_token, ate: Date.now() + (Number(item.expires_in) || 3600) * 1000 });
      return item.access_token;
    } catch (e) {
      if (e.contaCaiu) await gravarConta(id, null).catch(() => {});
      throw e;
    }
  }
  return {
    esquecer(id) {
      acessos.delete(id);
      guardados.delete(id);
    },
    // { semConta } ou { email, naoLidos, mais, emails }.
    async ler(id, { forcar = false } = {}) {
      const conta = await lerConta(id);
      const porSenha = conta?.tipo === 'senha' && conta.email && conta.senha;
      if (!porSenha && !conta?.refresh) return { semConta: true };
      const g = guardados.get(id);
      if (!forcar && g && Date.now() - g.em < GUARDA_MS) return g.dados;
      if (porSenha) {
        const dados = { email: conta.email, ...(await lerPorSenha(conta, { conectar })) };
        guardados.set(id, { em: Date.now(), dados });
        return dados;
      }
      const chave = await acesso(id, conta);
      const q = encodeURIComponent('is:unread in:inbox');
      const lista = await pedir(chave, `/messages?q=${q}&maxResults=50`, buscar);
      const ids = (lista?.messages || []).slice(0, QUANTOS).map((m) => m.id);
      const mensagens = await Promise.all(ids.map((x) => pedir(chave, `/messages/${encodeURIComponent(x)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, buscar).catch(() => null)));
      const dados = { email: conta.email || '', ...resumir(lista, mensagens) };
      guardados.set(id, { em: Date.now(), dados });
      return dados;
    },
  };
}
