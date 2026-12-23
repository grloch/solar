// A casa na rede. De um lado, a casa se anuncia: a central publica um arquivo sem segredo nenhum (o nome da
// casa e um código) e, para quem tem login nela, os moradores e as permissões. Do outro, um Solar que está
// sendo instalado procura esse anúncio e se conecta à casa, em vez de instalar outra.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { ler, escrever, rodar } from './executor.mjs';
import { lerMoradores } from './moradores.mjs';
import { lerPermissoes } from './permissoes.mjs';
import { t } from './traduzir.mjs';
import { criarLimite } from './limite.mjs';

const ANUNCIO = 'homeassistant/www/solar.json'; // a central serve em /local/solar.json, sem login
const DADOS = 'homeassistant/solar/dados.yaml';
export const SENSOR_DADOS = 'sensor.solar_casa'; // só quem tem login na central lê
const PORTA = 8123;

// Este computador só usa a casa, que roda em outro aparelho.
export const ehRede = (config) => config?.destino?.tipo === 'rede';

// Código público da casa: não dá para voltar dele ao número da licença.
const codigoDaCasa = (casaId) => crypto.createHash('sha256').update(`solar:${casaId}`).digest('hex').slice(0, 16);

// ---------- A casa se anuncia ----------

export const textoAnuncio = (config, versao) => JSON.stringify({ solar: 1, id: codigoDaCasa(config.casaId), casa: config.casa, versao }) + '\n';

// Vai em base64 porque a central trata os textos do arquivo como modelos (um nome com chaves quebraria).
export function pacoteDosDados(config, moradores, permissoes) {
  const dados = {
    casa: config.casa,
    assistente: config.assistente,
    moradores: moradores.map(({ id, nome, perfil, pessoa, ha_user_id }) => ({ id, nome, perfil, pessoa, ha_user_id })),
    permissoes,
  };
  return [
    '# Gerado pelo Solar: não edite. Os moradores (sem segredos) e as permissões, para os outros Solar da casa.',
    'template:',
    '  - sensor:',
    '      - name: Solar casa',
    '        unique_id: solar_casa_dados',
    '        icon: mdi:home-heart',
    '        state: "ok"',
    '        attributes:',
    `          dados: "b64:${Buffer.from(JSON.stringify(dados)).toString('base64')}"`,
    '',
  ].join('\n');
}
export function lerDados(estado) {
  const texto = String(estado?.attributes?.dados || '');
  if (!texto.startsWith('b64:')) throw new Error(t('A casa ainda não aceita outros computadores. Abra o Solar que cuida dela, para ela se atualizar.'));
  return JSON.parse(Buffer.from(texto.slice(4), 'base64').toString('utf8'));
}

// Grava o que mudou. Devolve se os dados mudaram (a central precisa reler). O anúncio tem de existir antes de
// a central ligar: ela só serve a pasta se a encontrar na partida.
export async function anunciar(destino, config, versao) {
  if (!config?.casaId) return false;
  const gravar = async (arq, novo) => {
    if (String((await ler(destino, arq)) || '').trim() === novo.trim()) return false;
    await escrever(destino, arq, novo);
    return true;
  };
  const anuncio = () => gravar(ANUNCIO, textoAnuncio(config, versao));
  // A pasta www costuma ser do root (quem a cria é a central, no contêiner): passa a ser de quem cuida da casa.
  await anuncio().catch(async () => {
    await rodar(destino, 'docker run --rm -v "$HOME/solar/homeassistant/www":/w alpine chown "$(id -u):$(id -g)" /w', { tempo: 120000 });
    await anuncio();
  }).catch(() => {}); // sem o anúncio, a casa só não é achada sozinha
  return gravar(DADOS, pacoteDosDados(config, await lerMoradores(destino), await lerPermissoes(destino)));
}

// ---------- Procurar a casa ----------

const particular = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const meusIps = () => Object.values(os.networkInterfaces()).flat().filter((i) => i?.family === 'IPv4' && !i.internal).map((i) => i.address);

// Confere o que veio da rede: qualquer aparelho pode responder nesse endereço.
export function conferirAnuncio(texto) {
  try {
    const a = JSON.parse(texto);
    if (a?.solar !== 1 || !/^[0-9a-f]{16}$/.test(a.id) || typeof a.casa !== 'string') return null;
    return { id: a.id, casa: a.casa.trim().slice(0, 60) || 'Casa' };
  } catch {
    return null;
  }
}
async function perguntar(url, prazo = 1500) {
  try {
    const r = await fetch(`${url}/local/solar.json`, { signal: AbortSignal.timeout(prazo), redirect: 'error', cache: 'no-store' });
    if (!r.ok || Number(r.headers.get('content-length') || 0) > 4096) return null;
    const a = conferirAnuncio(await r.text());
    return a && { ...a, urls: [url] };
  } catch {
    return null;
  }
}

// Os endereços da rede deste computador (os 254 vizinhos de cada placa), com ele mesmo na frente.
export function vizinhos(ips) {
  const faixas = [...new Set(ips.filter(particular).map((ip) => ip.split('.').slice(0, 3).join('.')))];
  return [...new Set(['localhost', ...ips, ...faixas.flatMap((f) => Array.from({ length: 254 }, (_, n) => `${f}.${n + 1}`))])];
}
// Todas as casas do Solar na rede; a mesma casa em dois endereços (cabo e Wi-Fi) aparece uma vez.
export async function procurarCasas({ hosts = vizinhos(meusIps()), porta = PORTA, juntos = 256 } = {}) {
  const fila = [...hosts];
  const casas = new Map();
  await Promise.all(
    Array.from({ length: juntos }, async () => {
      for (let h = fila.shift(); h; h = fila.shift()) {
        const a = await perguntar(`http://${h}:${porta}`);
        if (a) casas.set(a.id, { ...a, urls: [...(casas.get(a.id)?.urls || []), ...a.urls] });
      }
    }),
  );
  return [...casas.values()];
}

// O endereço que a pessoa digitou: "192.168.0.50", "casa.local:8123" ou com http.
export function urlDigitada(texto) {
  const texto2 = String(texto || '').trim().replace(/\/+$/, '');
  if (!texto2) throw new Error(t('Diga o endereço do aparelho onde a casa roda.'));
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(texto2) ? texto2 : `http://${texto2}`);
  } catch {
    throw new Error(t('Não entendi esse endereço. Exemplo: 192.168.0.50'));
  }
  return `${u.protocol}//${u.hostname}:${u.port || (u.protocol === 'https:' ? 443 : PORTA)}`;
}
export async function casaEm(texto) {
  const url = urlDigitada(texto);
  const a = await perguntar(url, 6000);
  if (a) return a;
  const central = await fetch(`${url}/manifest.json`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
  throw new Error(
    central
      ? t('Tem uma central nesse endereço, mas ela não é de um Solar, ou é de uma versão antiga. Abra o Solar que cuida dela, para ela se atualizar, e tente de novo.')
      : t('Ninguém respondeu nesse endereço. O Solar que cuida da casa está aberto?'),
  );
}

// A casa achada roda no mesmo lugar em que se quer instalar (instalar por cima da própria casa)?
export async function mesmoLugar(casa, destino) {
  const hosts = casa.urls.map((u) => new URL(u).hostname);
  if (destino?.tipo !== 'ssh') return hosts.some((h) => ['localhost', '127.0.0.1', ...meusIps()].includes(h));
  const alvo = await dns.lookup(destino.host, { family: 4 }).then((r) => r.address, () => destino.host);
  return hosts.includes(destino.host) || hosts.includes(alvo);
}

// ---------- A casa deste computador, para o resto da rede ----------
// No Windows, a casa roda no WSL e, na rede padrão dele, só este computador a alcança. O Solar repassa a porta
// da central para a rede de casa (só para endereços particulares). Com a rede espelhada do WSL ela já responde
// na rede, e não há o que repassar.
let repasses = [];
export async function abrirParaRede(destino, porta = PORTA) {
  fecharParaRede();
  if (process.platform !== 'win32' || (destino?.tipo || 'local') !== 'local') return;
  for (const ip of meusIps().filter(particular)) {
    const responde = await fetch(`http://${ip}:${porta}/manifest.json`, { signal: AbortSignal.timeout(3000) }).then(() => true, () => false);
    if (!responde) repassar(ip, porta);
  }
}
// O repasse entende HTTP (e passa as conexões WebSocket direto): assim ele conta as senhas erradas no login da central
// por quem tenta. A central não pode contar sozinha, porque pelo repasse tudo chega a ela como se viesse deste
// computador, e o bloqueio por endereço dela barraria o próprio Solar.
export const limiteDaCentral = criarLimite({ vezes: 8, minutos: 10 });
const LOGIN_DA_CENTRAL = /^\/auth\/login_flow\/[^/?]+/;
export function repassar(ip, porta, para = porta) {
  const daRede = (de) => ip === '127.0.0.1' || particular(de);
  const s = http.createServer((req, res) => {
    const de = req.socket.remoteAddress || '';
    if (!daRede(de)) return req.socket.destroy();
    const login = req.method === 'POST' && LOGIN_DA_CENTRAL.test(String(req.url || ''));
    const espera = login ? limiteDaCentral.espera(de) : 0;
    if (espera) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(espera * 60) });
      return res.end(JSON.stringify({ message: t('Muitas tentativas. Espere {minutos} minutos.', { minutos: espera }) }));
    }
    const cabecalhos = { ...req.headers };
    if (login) delete cabecalhos['accept-encoding']; // a resposta do login vem legível, para conferir
    const ida = http.request({ host: '127.0.0.1', port: para, method: req.method, path: req.url, headers: cabecalhos }, (volta) => {
      if (!login) {
        res.writeHead(volta.statusCode || 502, volta.headers);
        return void volta.pipe(res);
      }
      const partes = [];
      volta.on('data', (b) => partes.push(b));
      volta.on('end', () => {
        const corpo = Buffer.concat(partes);
        const texto = corpo.toString('utf8');
        if (texto.includes('"invalid_auth"')) limiteDaCentral.errou(de);
        else if (texto.includes('"create_entry"')) limiteDaCentral.acertou(de);
        res.writeHead(volta.statusCode || 502, volta.headers);
        res.end(corpo);
      });
      volta.on('error', () => res.destroy());
    });
    ida.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(ida);
  });
  // WebSocket (a API de tempo real da central): passa a conexão inteira, como veio.
  s.on('upgrade', (req, de, cabeca) => {
    if (!daRede(de.remoteAddress || '')) return de.destroy();
    const casa = net.connect(para, '127.0.0.1', () => {
      const linhas = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) linhas.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      casa.write(linhas.join('\r\n') + '\r\n\r\n');
      if (cabeca?.length) casa.write(cabeca);
      de.pipe(casa).pipe(de);
    });
    // O servidor HTTP deixa a conexão meio aberta quando um lado termina (no Linux, o fim chega sem o "fechou"): um
    // lado terminou, fecha os dois.
    const fim = () => { de.destroy(); casa.destroy(); };
    de.on('error', fim).on('end', fim).on('close', fim);
    casa.on('error', fim).on('end', fim).on('close', fim);
  });
  // Sem prazo para o pedido: a central mantém alguns abertos (as câmeras, os eventos).
  s.requestTimeout = 0;
  s.timeout = 0;
  s.on('error', () => {}); // porta ocupada: a casa segue só neste computador
  s.on('clientError', (_e, sock) => sock.destroy());
  s.listen(porta, ip);
  repasses.push(s);
  return s;
}
export function fecharParaRede() {
  for (const s of repasses) {
    s.close();
    s.closeAllConnections?.();
  }
  repasses = [];
}
