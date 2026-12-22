// Spotify de cada morador, direto na Web API do Spotify (sem a central): cada um liga a própria conta em Meu perfil e
// o celular mostra e controla a música de quem está logado. O login é o PKCE (sem Client Secret): o Solar do
// computador abre o navegador e recebe a volta em http://127.0.0.1:8135/spotify (o Spotify aceita qualquer porta no
// 127.0.0.1 com PKCE, mas o caminho tem de ser o registrado no app). O Client ID é da casa (chaves da casa); a conta
// (o refresh token e o nome) fica nos segredos do morador. Tocar, pausar e o resto pedem Spotify Premium.
// Letra pelo lrclib.net (grátis, sem conta): vai só a música, o artista, o álbum e a duração.
import crypto from 'node:crypto';
import http from 'node:http';
import { t, nt } from './traduzir.mjs';

export const PORTA_DA_VOLTA = 8135;
export const CAMINHO_DA_VOLTA = '/spotify';
// user-read-recently-played: sem nada carregado, o play começa a última coisa ouvida (ver comecar).
const ESCOPOS = 'user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-recently-played';
export const FALTA_PERMISSAO = 'user-read-recently-played';
const RELIGAR = nt('Para começar a última música, o Spotify pede uma permissão nova: em Meu perfil, no computador, clique em Ligar de novo.');
const CONTAS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const LOGIN_MS = 5 * 60e3;
const ESTADO_MS = 1500; // dois pedidos juntos (a Casa e a página) usam a mesma leitura

const base64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// A volta do login, no navegador: uma página curta, sem nada da conta.
const pagina = (texto) => `<!doctype html><meta charset="utf-8"><title>Solar</title><body style="font-family:system-ui;background:#121212;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><p>${texto}</p></body>`;

// Abre o login do Spotify e espera a volta (5 min). Devolve { refresh, nome }.
export function entrar({ clientId, abrir, buscar = fetch }) {
  const verificador = base64url(crypto.randomBytes(48));
  const desafio = base64url(crypto.createHash('sha256').update(verificador).digest());
  const estado = base64url(crypto.randomBytes(16));
  const volta = `http://127.0.0.1:${PORTA_DA_VOLTA}${CAMINHO_DA_VOLTA}`;
  return new Promise((ok, falhou) => {
    let feito = false;
    const fim = (erro, valor) => {
      if (feito) return;
      feito = true;
      clearTimeout(prazo);
      servidor.close();
      erro ? falhou(erro) : ok(valor);
    };
    const servidor = http.createServer(async (req, res) => {
      const u = new URL(req.url, volta);
      if (u.pathname !== CAMINHO_DA_VOLTA) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (u.searchParams.get('state') !== estado) return res.end(pagina(t('Este link de login não é mais válido. Tente de novo pelo Solar.')));
      const codigo = u.searchParams.get('code');
      if (!codigo) {
        res.end(pagina(t('O Spotify não foi ligado. Pode fechar esta página.')));
        return fim(new Error(u.searchParams.get('error') === 'access_denied' ? t('O acesso não foi autorizado no Spotify.') : t('O Spotify não devolveu o login.')));
      }
      try {
        const item = await token({ grant_type: 'authorization_code', code: codigo, redirect_uri: volta, client_id: clientId, code_verifier: verificador }, buscar);
        const eu = await pedir(item.access_token, 'GET', '/me', null, buscar).catch(() => null);
        res.end(pagina(t('Spotify ligado ao Solar. Pode fechar esta página.')));
        fim(null, { refresh: item.refresh_token, nome: eu?.display_name || eu?.id || '', escopos: String(item.scope || ESCOPOS) });
      } catch (e) {
        res.end(pagina(t('Não deu para ligar o Spotify. Volte ao Solar e tente de novo.')));
        fim(e);
      }
    });
    const prazo = setTimeout(() => fim(new Error(t('O login do Spotify não terminou a tempo.'))), LOGIN_MS);
    servidor.on('error', (e) => fim(e.code === 'EADDRINUSE' ? new Error(t('A porta {PORTA_DA_VOLTA} está ocupada por outro programa.', { PORTA_DA_VOLTA })) : e));
    servidor.listen(PORTA_DA_VOLTA, '127.0.0.1', () => {
      const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: volta, code_challenge_method: 'S256', code_challenge: desafio, state: estado, scope: ESCOPOS });
      abrir(`${CONTAS}/authorize?${q}`);
    });
  });
}

async function token(corpo, buscar) {
  const r = await buscar(`${CONTAS}/api/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corpo).toString(), signal: AbortSignal.timeout(15e3) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(d.error === 'invalid_grant' ? t('O Spotify desligou esta conta do Solar.') : t('O Spotify recusou o login ({status}).', { status: r.status }));
    e.contaCaiu = d.error === 'invalid_grant' || d.error === 'invalid_client';
    throw e;
  }
  return d;
}

// Um pedido à Web API. 204 vira null; os erros viram frases.
async function pedir(acesso, metodo, caminho, corpo, buscar) {
  const r = await buscar(API + caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${acesso}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : metodo === 'GET' ? undefined : '',
    signal: AbortSignal.timeout(10e3),
  });
  if (r.status === 204 || r.status === 202) return null;
  const texto = await r.text();
  let d = null;
  try {
    d = texto ? JSON.parse(texto) : null;
  } catch {}
  if (r.ok) return d;
  const motivo = d?.error?.reason;
  const e = new Error(
    motivo === 'PREMIUM_REQUIRED' || r.status === 403 && /premium/i.test(d?.error?.message || '') ? t('Controlar o Spotify pelo Solar pede o Spotify Premium.')
      : motivo === 'NO_ACTIVE_DEVICE' || r.status === 404 ? t('Nenhum aparelho com o Spotify aberto. Abra o Spotify em algum aparelho, ou escolha onde tocar.')
        : r.status === 429 ? t('O Spotify pediu um tempo. Tente de novo em instantes.')
          : t('O Spotify não respondeu como esperado ({status}).', { status: r.status }),
  );
  e.status = r.status;
  throw e;
}

// O que vai à tela: a música, o aparelho e os controles, sem nada da conta.
export function resumir(d, agora = Date.now()) {
  if (!d || !d.item && !d.device) return { ativo: false };
  const i = d.item || {};
  const imagens = i.album?.images || i.images || i.show?.images || [];
  return {
    ativo: true,
    tocando: Boolean(d.is_playing),
    musica: i.name || '',
    artistas: (i.artists || []).map((a) => a.name).join(', ') || i.show?.name || '',
    album: i.album?.name || '',
    capa: imagens[0]?.url || null,
    capaPequena: imagens[imagens.length - 1]?.url || null,
    duracaoMs: Number(i.duration_ms) || 0,
    posicaoMs: Number(d.progress_ms) || 0,
    em: agora,
    aleatorio: Boolean(d.shuffle_state),
    repetir: ['off', 'context', 'track'].includes(d.repeat_state) ? d.repeat_state : 'off',
    aparelho: d.device ? { id: d.device.id, nome: d.device.name, tipo: d.device.type, volume: d.device.volume_percent ?? null, podeVolume: d.device.supports_volume !== false } : null,
  };
}

// Os pedidos que a tela pode fazer, conferidos: nada vai à API sem passar por aqui.
export function pedidoDe(acao, valor) {
  const num = (v, min, max) => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(t('Valor fora do esperado.'));
    return n;
  };
  switch (acao) {
    case 'tocar': return ['PUT', '/me/player/play'];
    case 'pausar': return ['PUT', '/me/player/pause'];
    case 'proxima': return ['POST', '/me/player/next'];
    case 'anterior': return ['POST', '/me/player/previous'];
    case 'volume': return ['PUT', `/me/player/volume?volume_percent=${num(valor, 0, 100)}`];
    case 'pular': return ['PUT', `/me/player/seek?position_ms=${num(valor, 0, 24 * 3600e3)}`];
    case 'aleatorio': return ['PUT', `/me/player/shuffle?state=${valor ? 'true' : 'false'}`];
    case 'repetir':
      if (!['off', 'context', 'track'].includes(valor)) throw new Error(t('Valor fora do esperado.'));
      return ['PUT', `/me/player/repeat?state=${valor}`];
    case 'aparelho':
      if (typeof valor !== 'string' || !/^[\w-]{1,100}$/.test(valor)) throw new Error(t('Aparelho desconhecido.'));
      return ['PUT', '/me/player', { device_ids: [valor], play: true }];
    default:
      throw new Error(t('Pedido desconhecido.'));
  }
}

// Um "Spotify" por Solar: guarda o acesso de cada morador (uma hora) e a última leitura.
// lerConta(id) e gravarConta(id, conta|null): a conta fica nos segredos do morador, com o Client ID do app que a pessoa
// criou (cada um cria o seu no passo a passo); clientId() é o da casa, opcional, para quem ligou pelo app da casa.
export function criarSpotify({ lerConta, gravarConta, clientId, buscar = fetch }) {
  const acessos = new Map(); // morador -> { acesso, ate }
  const leituras = new Map(); // morador -> { em, promessa }

  async function acessoDe(id) {
    const a = acessos.get(id);
    if (a && a.ate > Date.now() + 30e3) return a.acesso;
    const conta = await lerConta(id);
    if (!conta?.refresh) return null;
    const cid = conta.clientId || (await clientId()); // o token só se renova com o app que fez o login
    if (!cid) return null;
    try {
      const item = await token({ grant_type: 'refresh_token', refresh_token: conta.refresh, client_id: cid }, buscar);
      acessos.set(id, { acesso: item.access_token, ate: Date.now() + (Number(item.expires_in) || 3600) * 1000 });
      // O Spotify às vezes troca o refresh token: o novo passa a ser o guardado.
      if (item.refresh_token && item.refresh_token !== conta.refresh) await gravarConta(id, { ...conta, refresh: item.refresh_token });
      return item.access_token;
    } catch (e) {
      if (e.contaCaiu) await gravarConta(id, null);
      throw e;
    }
  }

  async function chamar(id, metodo, caminho, corpo) {
    const acesso = await acessoDe(id);
    if (!acesso) throw new Error(t('Spotify não ligado.'));
    try {
      return await pedir(acesso, metodo, caminho, corpo, buscar);
    } catch (e) {
      if (e.status === 401) acessos.delete(id); // venceu antes da hora: a próxima pega outro
      throw e;
    }
  }

  // A última coisa ouvida, do ponto em que estava: a playlist ou o álbum a partir da música, ou só a música.
  async function comecar(id, aparelho) {
    const conta = await lerConta(id);
    if (conta?.escopos && !conta.escopos.includes(FALTA_PERMISSAO)) throw new Error(RELIGAR);
    let ouvidas;
    try {
      ouvidas = await chamar(id, 'GET', '/me/player/recently-played?limit=1');
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw new Error(RELIGAR);
      throw e;
    }
    const ultima = ouvidas?.items?.[0];
    if (!ultima?.track?.uri) throw new Error(t('Nada tocado ainda nesta conta: escolha uma música no app do Spotify, e daí em diante o Solar continua.'));
    const ctx = ultima.context?.uri || '';
    const corpo = /^spotify:(playlist|album):/.test(ctx) ? { context_uri: ctx, offset: { uri: ultima.track.uri } }
      : /^spotify:(artist|show):/.test(ctx) ? { context_uri: ctx }
        : { uris: [ultima.track.uri] };
    const onde = typeof aparelho === 'string' && /^[\w-]{1,100}$/.test(aparelho) ? `?device_id=${aparelho}` : '';
    await chamar(id, 'PUT', `/me/player/play${onde}`, corpo);
  }

  return {
    // { semConta, semChave } | { conta, ...resumo }. semChave: a casa não tem app próprio (cada um usa o seu).
    async estado(id) {
      const conta = await lerConta(id);
      if (!conta?.refresh) return { semConta: true, semChave: !(await clientId()) };
      const l = leituras.get(id);
      if (l && Date.now() - l.em < ESTADO_MS) return l.promessa;
      const faltaPermissao = !String(conta.escopos || '').includes(FALTA_PERMISSAO); // ligou antes da permissão nova
      const promessa = chamar(id, 'GET', '/me/player?additional_types=track,episode').then((d) => ({ conta: conta.nome || '', faltaPermissao, ...resumir(d) }));
      leituras.set(id, { em: Date.now(), promessa });
      promessa.catch(() => leituras.delete(id));
      return promessa;
    },
    async aparelhos(id) {
      const d = await chamar(id, 'GET', '/me/player/devices');
      return (d?.devices || []).map((a) => ({ id: a.id, nome: a.name, tipo: a.type, ativo: Boolean(a.is_active) })).filter((a) => a.id);
    },
    async comando(id, acao, valor) {
      const [metodo, caminho, corpo] = pedidoDe(acao, valor);
      // Tocar (ou escolher onde tocar) sem nada carregado não toca nada: o Spotify só "continua". Aí começa a última
      // coisa ouvida, no aparelho de agora ou no escolhido.
      if (acao === 'tocar' || acao === 'aparelho') {
        const agora = await chamar(id, 'GET', '/me/player').catch(() => null);
        if (!agora?.item) {
          await comecar(id, acao === 'aparelho' ? valor : agora?.device?.id);
          leituras.delete(id);
          return;
        }
      }
      await chamar(id, metodo, caminho, corpo);
      leituras.delete(id); // a próxima leitura já mostra o que mudou
    },
    esquecer(id) {
      acessos.delete(id);
      leituras.delete(id);
    },
  };
}

// --- Letra (lrclib.net) ---
const LRCLIB = 'https://lrclib.net/api';
const letras = new Map();

// "[01:02.34] texto" -> { t: 62.34, texto } (linha sem tempo fica de fora).
export function lerLrc(lrc) {
  const linhas = [];
  for (const l of String(lrc || '').split('\n')) {
    const m = /^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/.exec(l.trim());
    if (m) linhas.push({ t: Number(m[1]) * 60 + Number(m[2]), texto: m[3].trim() });
  }
  return linhas;
}
export function montarLetra(d) {
  if (!d) return null;
  if (d.syncedLyrics) return { linhas: lerLrc(d.syncedLyrics), sincronizada: true };
  if (d.plainLyrics) return { linhas: String(d.plainLyrics).split('\n').map((texto) => ({ t: 0, texto })), sincronizada: false };
  if (d.instrumental) return { linhas: [{ t: 0, texto: 'Instrumental' }], sincronizada: false };
  return null;
}

export function letraDe(musica, artista, album = '', duracaoS = 0, buscar = fetch) {
  const primeiro = String(artista || '').split(',')[0].trim();
  const chave = `${musica}|${primeiro}`;
  if (letras.has(chave)) return letras.get(chave);
  const p = (async () => {
    const q = new URLSearchParams({ track_name: String(musica), artist_name: primeiro });
    if (album) q.set('album_name', String(album));
    if (duracaoS) q.set('duration', String(Math.round(duracaoS)));
    const cab = { 'User-Agent': 'Solar' };
    const r = await buscar(`${LRCLIB}/get?${q}`, { headers: cab, signal: AbortSignal.timeout(10e3) });
    if (r.ok) return montarLetra(await r.json());
    const b = await buscar(`${LRCLIB}/search?${new URLSearchParams({ track_name: String(musica), artist_name: primeiro })}`, { headers: cab, signal: AbortSignal.timeout(10e3) });
    if (!b.ok) return null;
    const lista = await b.json();
    return montarLetra((Array.isArray(lista) ? lista : []).find((x) => x.syncedLyrics) ?? lista[0]);
  })().catch(() => {
    letras.delete(chave); // falhou a rede: tenta de novo na próxima
    return null;
  });
  if (letras.size > 200) letras.clear();
  letras.set(chave, p);
  return p;
}
