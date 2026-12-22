// Home Assistant da casa: achar o endereço, fazer a configuração inicial (o "onboarding") sem a
// pessoa precisar passar pelas telas do HA, e guardar o acesso (refresh token) para entrar sozinho.
import os from 'node:os';
import { t } from './traduzir.mjs';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export async function responde(url) {
  try {
    const r = await fetch(`${url}/manifest.json`, { signal: AbortSignal.timeout(4000) });
    return r.ok;
  } catch {
    return false;
  }
}

// Endereços possíveis do HA, na ordem: o do destino SSH, localhost, os IPs deste computador.
export function candidatos(destino) {
  if (destino?.tipo === 'rede') return [destino.url];
  const porta = Number(destino?.portaHa) || 8123;
  if (destino?.tipo === 'ssh') return [`http://${destino.host}:${porta}`];
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${porta}`);
  return [`http://localhost:${porta}`, `http://127.0.0.1:${porta}`, ...ips];
}

export async function acharUrl(destino, { minutos = 0, log } = {}) {
  const fim = Date.now() + minutos * 60e3;
  do {
    for (const url of candidatos(destino)) if (await responde(url)) return url;
    if (Date.now() < fim) {
      log?.('.');
      await espera(5000);
    }
  } while (Date.now() < fim);
  return null;
}

async function json(r) {
  const item = await r.text();
  try {
    return JSON.parse(item);
  } catch {
    return { texto: item };
  }
}

async function trocarCodigo(url, corpo) {
  const r = await fetch(`${url}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: `${url}/`, ...corpo }), // corpo.client_id, se vier, vence
  });
  if (!r.ok) throw Object.assign(new Error(t('O HA recusou o login ({status}).', { status: r.status })), { status: r.status });
  return r.json();
}

// Faz a configuração inicial do HA, se ainda não foi feita. Devolve { access_token, refresh_token }
// ou null quando o HA já estava configurado (aí a pessoa entra com o usuário dela).
export async function configurarInicio(url, { nome, usuario, senha, casa, log }) {
  const passos = await json(await fetch(`${url}/api/onboarding`));
  const feito = (p) => Array.isArray(passos) && passos.find((x) => x.step === p)?.done;
  if (!Array.isArray(passos) || feito('user')) {
    log?.('O Home Assistant já estava configurado: entre com o seu usuário dele.\n');
    return null;
  }
  log?.('Criando o usuário administrador do Home Assistant...\n');
  const u = await fetch(`${url}/api/onboarding/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: `${url}/`, name: nome, username: usuario, password: senha, language: 'pt-BR' }),
  });
  const { auth_code } = await json(u);
  if (!u.ok || !auth_code) throw new Error(t('Não consegui criar o usuário do HA ({status}).', { status: u.status }));
  const tokens = await trocarCodigo(url, { grant_type: 'authorization_code', code: auth_code });
  const auth = { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json' };

  log?.('Terminando a configuração inicial (local, idioma, estatísticas desligadas)...\n');
  await fetch(`${url}/api/onboarding/core_config`, { method: 'POST', headers: auth, body: '{}' });
  await fetch(`${url}/api/onboarding/analytics`, { method: 'POST', headers: auth, body: '{}' });
  await fetch(`${url}/api/onboarding/integration`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ client_id: `${url}/`, redirect_uri: `${url}/?auth_callback=1` }),
  });
  // Nome da casa, fuso e idioma pela API do WebSocket.
  await comWebSocket(url, tokens.access_token, async (chamar) => {
    await chamar({
      type: 'config/core/update',
      location_name: casa,
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo',
      language: 'pt-BR',
      country: 'BR',
      currency: 'BRL',
      unit_system: 'metric',
    }).catch(() => {});
  });
  return tokens;
}

// Acesso novo a partir do refresh token guardado.
// Login por baixo dos panos, com o usuário e a senha da instalação (os mesmos do HA): o fluxo de
// login do HA pela API, sem a tela dele.
export async function entrarComSenha(url, usuario, senha) {
  const client_id = `${url}/`;
  const post = (caminho, corpo) =>
    fetch(`${url}${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(json);
  const fluxo = await post('/auth/login_flow', { client_id, handler: ['homeassistant', null], redirect_uri: `${url}/?auth_callback=1` });
  if (!fluxo.flow_id) throw new Error(t('A central da casa não respondeu ao login.'));
  const r = await post(`/auth/login_flow/${fluxo.flow_id}`, { client_id, username: usuario, password: senha });
  if (r.type !== 'create_entry') throw Object.assign(new Error(r.errors?.base === 'invalid_auth' ? t('Usuário ou senha errados.') : t('A central da casa recusou o login.')), { senhaErrada: r.errors?.base === 'invalid_auth' });
  const tokens = await trocarCodigo(url, { grant_type: 'authorization_code', code: r.result });
  return { ...tokens, clientId: client_id };
}

// Troca a senha do próprio login: entra com a senha atual (confere que é a pessoa) e pede a troca com esse acesso,
// que é desfeito em seguida.
export async function trocarSenha(url, usuario, atual, nova) {
  const tokens = await entrarComSenha(url, usuario, atual).catch((e) => {
    throw new Error(e.senhaErrada ? t('A senha atual não confere.') : e.message);
  });
  try {
    await comWebSocket(url, tokens.access_token, (ws) => ws({ type: 'config/auth_provider/homeassistant/change_password', current_password: atual, new_password: nova }));
  } finally {
    await fetch(`${url}/auth/revoke`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: tokens.refresh_token }) }).catch(() => {});
  }
}

// O acesso fica preso ao client_id de quando foi criado (o endereço do HA naquela hora, ex.
// http://localhost:8123/). O endereço muda (localhost deixa de responder, a casa ganha IP), o
// client_id não: por isso ele é guardado (haClientId) e usado sempre.
export async function renovar(url, refresh_token, clientId = `${url}/`) {
  return trocarCodigo(url, { grant_type: 'refresh_token', refresh_token, client_id: clientId });
}

// Renova o acesso guardado. Casa antiga sem haClientId: tenta os endereços possíveis e devolve o que
// serviu (quem chama guarda).
// Erro com foraDoAr: a central não respondeu (ainda ligando, rede): o acesso pode estar bom, não é
// caso de pedir a senha. Só uma recusa de verdade (4xx) quer dizer que o acesso não vale mais.
export async function renovarCasa(config, refresh_token) {
  const ids = [config.haClientId, `${config.haUrl}/`, ...candidatos(config.destino).map((u) => `${u}/`)].filter(Boolean);
  let semResposta = false;
  for (const clientId of [...new Set(ids)]) {
    try {
      return { tokens: await renovar(config.haUrl, refresh_token, clientId), clientId };
    } catch (e) {
      if (!e.status || e.status >= 500) semResposta = true; // sem resposta ou central com erro
    }
  }
  // Basta uma tentativa sem resposta: a central pode ter subido no meio, e as outras são de endereços
  // que não são o da instalação (recusados mesmo com o acesso bom).
  if (semResposta) throw Object.assign(new Error(t('A central da casa ainda não respondeu (ligando?).')), { foraDoAr: true });
  throw new Error(t('O acesso guardado não vale mais.'));
}

// Token de longa duração (10 anos) para os serviços da casa (HA_TOKEN no .env).
export async function tokenLongo(url, access_token) {
  return comWebSocket(url, access_token, (chamar) =>
    chamar({ type: 'auth/long_lived_access_token', client_name: 'Solar', lifespan: 3650 }),
  );
}

export function comWebSocket(url, token, fn) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url.replace(/^http/, 'ws') + '/api/websocket');
    let id = 0;
    const pendentes = new Map();
    const chamar = (msg) =>
      new Promise((ok, erro) => {
        const i = ++id;
        pendentes.set(i, { ok, erro });
        ws.send(JSON.stringify({ id: i, ...msg }));
      });
    const timer = setTimeout(() => { ws.close(); reject(new Error(t('O HA não respondeu no WebSocket.'))); }, 30000);
    ws.onmessage = async (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') return ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      if (m.type === 'auth_invalid') { clearTimeout(timer); ws.close(); return reject(new Error(t('Acesso ao HA recusado.'))); }
      if (m.type === 'auth_ok') {
        try {
          resolve(await fn(chamar));
        } catch (e) {
          reject(e);
        } finally {
          clearTimeout(timer);
          ws.close();
        }
        return;
      }
      const p = pendentes.get(m.id);
      if (p) {
        pendentes.delete(m.id);
        m.success ? p.ok(m.result) : p.erro(new Error(m.error?.message || 'erro'));
      }
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error(t('Sem conexão com o HA.'))); };
  });
}

// Script que a janela do HA roda para já entrar logada (o HA guarda o acesso em "hassTokens").
export function scriptEntrar(url, tokens, clientId = `${url}/`) {
  const dados = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_type: 'Bearer',
    expires_in: tokens.expires_in || 1800,
    expires: Date.now() + (tokens.expires_in || 1800) * 1000,
    hassUrl: url,
    clientId,
  };
  // Grava sempre: um acesso antigo (de outra casa no mesmo endereço) faria o HA pedir senha.
  return `(() => { localStorage.setItem('hassTokens', ${JSON.stringify(JSON.stringify(dados))}); return true; })()`;
}
