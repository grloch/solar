// Home Assistant da casa: achar o endereço, fazer a configuração inicial (o "onboarding") sem a
// pessoa precisar passar pelas telas do HA, e guardar o acesso (refresh token) para entrar sozinho.
import os from 'node:os';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function responde(url) {
  try {
    const r = await fetch(`${url}/manifest.json`, { signal: AbortSignal.timeout(4000) });
    return r.ok;
  } catch {
    return false;
  }
}

// Endereços possíveis do HA, na ordem: o do destino SSH, localhost, os IPs deste computador.
export function candidatos(destino) {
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
  const t = await r.text();
  try {
    return JSON.parse(t);
  } catch {
    return { texto: t };
  }
}

async function trocarCodigo(url, corpo) {
  const r = await fetch(`${url}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: `${url}/`, ...corpo }),
  });
  if (!r.ok) throw new Error(`O HA recusou o login (${r.status}).`);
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
  if (!u.ok || !auth_code) throw new Error(`Não consegui criar o usuário do HA (${u.status}).`);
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
export async function renovar(url, refresh_token) {
  return trocarCodigo(url, { grant_type: 'refresh_token', refresh_token });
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
    const timer = setTimeout(() => { ws.close(); reject(new Error('O HA não respondeu no WebSocket.')); }, 30000);
    ws.onmessage = async (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') return ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      if (m.type === 'auth_invalid') { clearTimeout(timer); ws.close(); return reject(new Error('Acesso ao HA recusado.')); }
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
    ws.onerror = () => { clearTimeout(timer); reject(new Error('Sem conexão com o HA.')); };
  });
}

// Script que a janela do HA roda para já entrar logada (o HA guarda o acesso em "hassTokens").
export function scriptEntrar(url, tokens) {
  const dados = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_type: 'Bearer',
    expires_in: tokens.expires_in || 1800,
    expires: Date.now() + (tokens.expires_in || 1800) * 1000,
    hassUrl: url,
    clientId: `${url}/`,
  };
  return `(() => { if (localStorage.getItem('hassTokens')) return false; localStorage.setItem('hassTokens', ${JSON.stringify(
    JSON.stringify(dados),
  )}); return true; })()`;
}
