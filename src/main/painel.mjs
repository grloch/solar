// O painel no celular: o Solar que cuida da casa serve as próprias telas na rede de casa (http://<este computador>:porta).
// O celular abre esse endereço (no navegador ou num app de quiosque), entra com o login de um morador e passa a ver e
// fazer o que o perfil dele deixa, como num outro computador. Sem o Solar aberto, o endereço não responde: o celular
// não avança.
//
// Pedidos: POST /api/chamar { canal, args } chama o mesmo tratador do canal no main (só os da lista CANAIS_DO_CELULAR),
// com a sessão do celular no lugar da do computador (o main lê quem é por sessaoAtual). Avisos: GET /api/eventos
// (server-sent events), os mesmos que a janela recebe. A sessão é um cookie HttpOnly; o Solar guarda só o resumo dele.
// GET /api/casa diz, sem login, que ali há um Solar, o nome da casa (como o anúncio da rede, rede.mjs) e se é o Solar do
// código (dev): é por ele que o app do Android (android/) acha o Solar na rede de casa.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { noIdioma, t } from './traduzir.mjs';
import { criarLimite } from './limite.mjs';

export const PORTA_PADRAO = 8133;
export const DIAS_DA_SESSAO = 90;
// Quem sai (Trocar de usuário) fica lembrado neste celular por 12 h: a entrada oferece voltar sem a senha.
export const HORAS_LEMBRADO = 12;
const COOKIE = 'solar_celular';
// O navegador guarda o cookie pelo endereço, sem olhar a porta: o Solar instalado (8133) e o do código (8134) no mesmo
// computador apagavam o login um do outro. Com a porta no nome, cada um tem o seu (o nome antigo ainda vale para ler).
export const cookieDaPorta = (porta) => (porta ? `${COOKIE}_${porta}` : COOKIE);

// Os canais que o celular pode chamar. Ficam de fora a instalação, a pilha, as chaves, moradores, integrações, o Telegram,
// as câmeras ao vivo e o que abre janela no computador. Quem barra o resto (só administrador, nível do aparelho) é o
// próprio tratador, como na janela.
export const CANAIS_DO_CELULAR = new Set([
  'casa:painel', 'casa:comando', 'casa:luz', 'casa:luzes', 'casa:pet', 'casa:pets', 'casa:pet-uso', 'casa:tempo', 'casa:esconder', 'tempo:30',
  'dispositivos:ler', 'dispositivos:acesso', 'dispositivos:mudar-acesso',
  'hoje:tarefas', 'hoje:criar', 'hoje:editar', 'hoje:concluir', 'hoje:reabrir', 'agenda:eventos',
  'series:ler', 'series:procurar', 'series:seguir', 'series:largar', 'cinema:ler', 'historico:ler',
  'impressora:ler', 'impressora:foto', 'spotify:ler', 'spotify:aparelhos', 'spotify:comando', 'spotify:letra', 'spotify:desligar', 'resumo:texto', 'gmail:ler', 'gmail:ligar-senha', 'gmail:desligar', 'duolingo:ler', 'computador:ler', 'computador:midia', 'computador:acao', 'computador:bluetooth', 'computador:espectro', 'computador:encerrar', 'computador:casa', 'computador:reiniciar-servico', 'computador:esquecer-bluetooth', 'feriados:buscar', 'abrir:no-computador', 'impressora:rotulos', 'robo:ler', 'robo:comando', 'eventos:ler', 'perfil:preferencias', 'compras:ler', 'compras:mudar',
  'rotinas:ler', 'rotinas:ligar', 'rotinas:salvar', 'rotinas:salvar-minha', 'rotinas:apagar',
  'perfil:ler', 'perfil:salvar', 'perfil:senha', 'perfil:fundo', 'perfil:idioma', 'perfil:agendas', 'perfil:agendas-juntar', 'perfil:agendas-apagar',
  'perfil:local-buscar', 'perfil:local-ponto', 'perfil:local', 'telegram:estado', 'telegram:convite', 'telegram:desligar',
  'avisos:ler', 'avisos:responder', 'presenca:sinal', 'presenca:app',
]);
// Os avisos que vão ao celular (os da janela que fazem sentido lá).
export const EVENTOS_DO_CELULAR = new Set(['casa:item', 'casa:recarregar', 'casa:ligada', 'casa:ligando', 'casa:desligando', 'sessao:mudou', 'computador:espectro', 'aviso:novo', 'aviso:fim']);

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

export const resumoDe = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
export function lerCookie(cabecalho, nome = COOKIE) {
  for (const parte of String(cabecalho || '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return '';
}
// As sessões guardadas (resumo -> { sessao, em }), sem as vencidas.
export function sessoesValidas(guardadas, agora = Date.now()) {
  return Object.fromEntries(Object.entries(guardadas || {}).filter(([, s]) => s?.sessao && agora - (s.em || 0) < DIAS_DA_SESSAO * 864e5 && (!s.dormente || s.dormente > agora)));
}
// As que valem agora (sem as de quem saiu e ficou lembrado: "dormente" é até quando dá para voltar sem a senha).
export const sessoesAtivas = (guardadas, agora = Date.now()) => Object.fromEntries(Object.entries(sessoesValidas(guardadas, agora)).filter(([, s]) => !s.dormente));
// O código de um painel da casa: 8 letras e números sem os que se confundem (0 e O, 1 e I), mostrado como XXXX-XXXX.
// Vale uma vez, por MINUTOS_DO_CODIGO; o Solar guarda só o resumo dele.
export const MINUTOS_DO_CODIGO = 15;
const LETRAS_DO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function gerarCodigo() {
  const b = crypto.randomBytes(8);
  const s = [...b].map((x) => LETRAS_DO_CODIGO[x % LETRAS_DO_CODIGO.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
// Como a pessoa digitou (minúsculas, sem o traço, com espaços) para a forma do que foi gerado.
export const codigoLimpo = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const resumoDoCodigo = (c) => resumoDe(`painel:${codigoLimpo(c)}`);

// O caminho pedido dentro da pasta das telas (nada fora dela).
export function arquivoDe(pasta, url) {
  const rel = decodeURIComponent(String(url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
  const alvo = path.resolve(pasta, rel);
  return alvo.startsWith(path.resolve(pasta) + path.sep) ? alvo : null;
}
// O pedido veio das telas deste painel? Sem Origin (o app do Android antigo, um programa) vale; com ele, tem de ser o
// mesmo endereço e a mesma porta do pedido.
export function mesmaOrigem(req) {
  const origem = req.headers.origin;
  if (!origem) return true;
  try {
    return new URL(origem).host === String(req.headers.host || '');
  } catch {
    return false;
  }
}
// Os endereços deste computador na rede de casa (para o código QR), sem as placas virtuais.
export function enderecos(porta) {
  const r = [];
  for (const [nome, lista] of Object.entries(os.networkInterfaces())) {
    if (/vethernet|wsl|docker|virtual|vmware|vbox|hyper-v|loopback|tailscale|zerotier/i.test(nome)) continue;
    for (const a of lista || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) r.push(`http://${a.address}:${porta}`);
  }
  return r;
}

// O Windows barra quem chega de outro aparelho quando a rede está como Pública, ou quando o Solar não tem regra no
// firewall: o celular não acha o painel. Ao ligar o painel, o Solar cria a regra uma vez (com a confirmação de
// administrador do Windows), só para a porta do painel e só para aparelhos da mesma rede (localsubnet), em qualquer
// tipo de rede. Devolve 'ja' (já existia), 'criada', 'recusada' (a pessoa disse não) ou 'nao' (não é Windows).
export const nomeDaRegra = (porta) => `Solar-painel-${porta}`;
export function argumentosDaRegra(porta) {
  return ['advfirewall', 'firewall', 'add', 'rule', `name=${nomeDaRegra(porta)}`, 'dir=in', 'action=allow', 'protocol=TCP', `localport=${porta}`, 'remoteip=localsubnet', 'profile=any'];
}
// Roda sem travar o Solar (a confirmação do Windows pode ficar aberta um tempo) e devolve { status }.
const rodarSemTravar = (cmd, args, opcoes) =>
  new Promise((ok) => {
    const p = spawn(cmd, args, { ...opcoes, stdio: 'ignore' });
    p.on('error', () => ok({ status: -1 }));
    p.on('close', (status) => ok({ status }));
  });
export async function liberarNoFirewall(porta, rodar = rodarSemTravar) {
  if (process.platform !== 'win32') return 'nao';
  const existe = await rodar('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${nomeDaRegra(porta)}`], { windowsHide: true });
  if (existe.status === 0) return 'ja';
  const lista = argumentosDaRegra(porta).map((a) => `'${a}'`).join(',');
  const pedido = `try { $p = Start-Process netsh -ArgumentList ${lista} -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode } catch { exit 5 }`;
  const r = await rodar('powershell', ['-NoProfile', '-NonInteractive', '-Command', pedido], { windowsHide: true });
  return r.status === 0 ? 'criada' : 'recusada';
}

// Liga o servidor. o: { pasta (das telas), porta, casa() -> nome da casa, dev (o Solar do código), tratador(canal) -> fn, comSessao(sessao, fn), entrar(usuario, senha) ->
// sessao, entrarPainel(codigo) -> sessao (o painel da casa: { painelId, nome, perfil }, sem morador), lerSessoes(), gravarSessoes(obj), estado(sessao) -> o 'estado' do celular, registrar(...) }.
export function criarPainel(o) {
  const clientes = new Set(); // { res, resumo }
  const tentativas = criarLimite({ vezes: 8, minutos: 10 }); // senha ou código errado, por endereço
  const nomeDoCookie = cookieDaPorta(o.porta);
  const cookieLembrado = `${nomeDoCookie}_lembrado`;
  const tokenDe = (req) => lerCookie(req.headers.cookie, nomeDoCookie) || lerCookie(req.headers.cookie);
  const sessaoDe = (req) => {
    const token = tokenDe(req);
    if (!token) return null;
    const resumo = resumoDe(token);
    const s = sessoesAtivas(o.lerSessoes())[resumo];
    return s ? { resumo, sessao: s.sessao } : null;
  };
  // Quem saiu deste celular há menos de 12 h (o cookie "lembrado" guarda o token da sessão dormente).
  const lembradoDe = (req) => {
    const token = lerCookie(req.headers.cookie, cookieLembrado);
    if (!token) return null;
    const s = sessoesValidas(o.lerSessoes())[resumoDe(token)];
    return s?.dormente ? { token, resumo: resumoDe(token), sessao: s.sessao } : null;
  };
  const cookieDeSessao = (token) => `${nomeDoCookie}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DIAS_DA_SESSAO * 86400}`;
  const semCookie = (nome) => `${nome}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
  const json = (res, codigo, dados, extra = {}) => {
    // Pelo HTTPS, o login só volta cifrado (Secure); os cookies de antes, sem a marca, seguem valendo.
    if (extra['Set-Cookie'] && res.req?.socket?.encrypted) extra = { ...extra, 'Set-Cookie': [].concat(extra['Set-Cookie']).map((c) => `${c}; Secure`) };
    res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    res.end(JSON.stringify(dados));
  };
  const corpo = (req) =>
    new Promise((ok, falha) => {
      let b = '';
      req.on('data', (c) => {
        b += c;
        if (b.length > 2e6) req.destroy(new Error(t('pedido grande demais')));
      });
      req.on('end', () => {
        try {
          ok(JSON.parse(b || '{}'));
        } catch {
          falha(new Error(t('pedido inválido')));
        }
      });
      req.on('error', falha);
    });
  const gravar = (mudar) => o.gravarSessoes(mudar(sessoesValidas(o.lerSessoes())));

  // Cada pedido responde no idioma da tela do celular que pediu.
  async function chamar(req, res) {
    const pedido = await corpo(req);
    return noIdioma(pedido.idioma, () => atender(req, res, pedido));
  }
  async function atender(req, res, { canal, args = [] }) {
    const s = sessaoDe(req);
    if (canal === 'estado') return json(res, 200, { ok: true, valor: o.estado(s?.sessao || null) });
    // Entrar: um morador, com o usuário e a senha dele, ou um painel da casa, com o código que um administrador gerou.
    if (canal === 'sessao:entrar' || canal === 'sessao:entrar-painel') {
      const ip = req.socket.remoteAddress || '';
      const espera = tentativas.espera(ip);
      if (espera) return json(res, 200, { ok: true, valor: { ok: false, mensagem: t('Muitas tentativas. Espere {minutos} minutos.', { minutos: espera }) } });
      try {
        const sessao = canal === 'sessao:entrar' ? await o.entrar(args[0]?.usuario, args[0]?.senha) : await o.entrarPainel(args[0]?.codigo);
        const token = crypto.randomBytes(32).toString('base64url');
        gravar((l) => ({ ...l, [resumoDe(token)]: { sessao, em: Date.now() } }));
        tentativas.acertou(ip);
        return json(res, 200, { ok: true, valor: { ok: true, sessao } }, { 'Set-Cookie': [cookieDeSessao(token), semCookie(cookieLembrado)] });
      } catch (e) {
        tentativas.errou(ip);
        return json(res, 200, { ok: true, valor: { ok: false, mensagem: e.message } });
      }
    }
    // Sair: a sessão dorme por 12 h (a entrada oferece voltar sem a senha); o painel da casa não fica lembrado.
    if (canal === 'sessao:sair') {
      const lembrar = s && !s.sessao.painelId;
      const ate = Date.now() + HORAS_LEMBRADO * 3600e3;
      if (s) gravar((l) => (lembrar ? { ...l, [s.resumo]: { ...l[s.resumo], dormente: ate } } : Object.fromEntries(Object.entries(l).filter(([k]) => k !== s.resumo))));
      for (const c of clientes) if (s && c.resumo === s.resumo) c.res.end();
      const cookies = [semCookie(nomeDoCookie), semCookie(COOKIE)];
      cookies.push(lembrar ? `${cookieLembrado}=${tokenDe(req)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${HORAS_LEMBRADO * 3600}` : semCookie(cookieLembrado));
      return json(res, 200, { ok: true, valor: { ok: true } }, { 'Set-Cookie': cookies });
    }
    // Quem pode voltar sem a senha (só o nome), voltar e esquecer.
    if (canal === 'sessao:lembradas') {
      const l = s ? null : lembradoDe(req);
      return json(res, 200, { ok: true, valor: l ? [{ chave: 'celular', nome: l.sessao.nome }] : [] });
    }
    if (canal === 'sessao:voltar') {
      const l = lembradoDe(req);
      if (!l) return json(res, 200, { ok: true, valor: { ok: false, mensagem: t('Passou o tempo: entre com o usuário e a senha.') } });
      gravar((x) => ({ ...x, [l.resumo]: { sessao: l.sessao, em: Date.now() } }));
      return json(res, 200, { ok: true, valor: { ok: true, sessao: l.sessao } }, { 'Set-Cookie': [cookieDeSessao(l.token), semCookie(cookieLembrado)] });
    }
    if (canal === 'sessao:esquecer-lembrada') {
      const l = lembradoDe(req);
      if (l) gravar((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== l.resumo)));
      return json(res, 200, { ok: true, valor: { ok: true } }, { 'Set-Cookie': semCookie(cookieLembrado) });
    }
    if (!s) return json(res, 401, { ok: false, mensagem: t('Entre com o seu usuário.') });
    if (!CANAIS_DO_CELULAR.has(canal)) return json(res, 403, { ok: false, mensagem: t('Isso não se faz pelo celular.') });
    const fn = o.tratador(canal);
    if (!fn) return json(res, 404, { ok: false, mensagem: t('Canal desconhecido.') });
    try {
      const valor = await o.comSessao(s.sessao, () => fn({ celular: true }, ...args));
      return json(res, 200, { ok: true, valor: valor === undefined ? null : valor });
    } catch (e) {
      return json(res, 200, { ok: false, mensagem: e.message });
    }
  }

  function eventos(req, res) {
    const s = sessaoDe(req);
    if (!s) return json(res, 401, { ok: false, mensagem: t('Entre com o seu usuário.') });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 3000\n\n');
    const c = { res, resumo: s.resumo };
    clientes.add(c);
    // O app do celular pessoal (o Vigia) pede ?presenca=1: enquanto a conexão está aberta, o morador está em casa.
    const presenca = /[?&]presenca=1(&|$)/.test(String(req.url)) && Boolean(s.sessao?.moradorId);
    if (presenca) o.conexaoDoApp?.(s.sessao, c, true);
    const vivo = setInterval(() => res.write(': vivo\n\n'), 25000);
    req.on('close', () => {
      clearInterval(vivo);
      clientes.delete(c);
      if (presenca) o.conexaoDoApp?.(s.sessao, c, false);
    });
  }

  function arquivo(req, res) {
    const alvo = arquivoDe(o.pasta, req.url);
    if (!alvo || !fs.existsSync(alvo) || !fs.statSync(alvo).isFile()) {
      res.writeHead(404);
      return res.end();
    }
    const ext = path.extname(alvo).toLowerCase();
    res.writeHead(200, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-store' : 'max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(alvo).pipe(res);
  }

  // O app do Android, para instalar pelo código QR de Meu perfil: o Solar guarda o APK da versão dele (o.apk).
  async function app(res) {
    const alvo = await Promise.resolve(o.apk?.()).catch(() => null);
    if (!alvo) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:18px sans-serif;padding:24px;background:#121212;color:#eee"><p>O app do Android desta versão do Solar ainda não está disponível. Tente de novo mais tarde.</p></body>');
    }
    res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename="solar.apk"', 'Content-Length': fs.statSync(alvo).size, 'Cache-Control': 'no-store' });
    fs.createReadStream(alvo).pipe(res);
  }

  // A versão do APK que o Solar tem (o nome dele é solar-<versão>.apk), para o app saber se há uma mais nova e se
  // atualizar por /app.apk. Sem o APK em mãos, versao vem vazia.
  async function versaoDoApp(res) {
    const alvo = await Promise.resolve(o.apk?.()).catch(() => null);
    const versao = (alvo && /solar-(\d+\.\d+\.\d+)\.apk$/.exec(path.basename(alvo))?.[1]) || '';
    json(res, 200, { ok: true, versao, tamanho: versao ? fs.statSync(alvo).size : 0 });
  }

  function responder(req, res) {
    const url = String(req.url || '/');
    if (req.method === 'POST' && url === '/api/chamar') {
      // Só as telas do próprio painel: o cookie SameSite não olha a porta, e outra página no mesmo endereço (a central,
      // na 8123) mandaria o pedido com o login do celular.
      if (!mesmaOrigem(req)) return json(res, 403, { ok: false, mensagem: t('Isso não se faz pelo celular.') });
      return void chamar(req, res).catch((e) => json(res, 400, { ok: false, mensagem: e.message }));
    }
    if (req.method === 'GET' && url.startsWith('/api/eventos')) return eventos(req, res);
    if (req.method === 'GET' && (url === '/app.apk' || url.startsWith('/app.apk?'))) return void app(res);
    if (req.method === 'GET' && url === '/app.json') return void versaoDoApp(res);
    if (req.method === 'GET' && url === '/api/casa') return json(res, 200, { solar: true, casa: String(o.casa?.() || '').slice(0, 80), dev: Boolean(o.dev), seguro: Boolean(cert) });
    if (req.method === 'GET' || req.method === 'HEAD') return arquivo(req, res);
    res.writeHead(405);
    res.end();
  }

  // HTTPS e HTTP na mesma porta (a regra do firewall e o endereço guardado no app não mudam): a primeira letra da
  // conexão diz qual é (22: o começo do TLS). Pelo HTTP, só o que o app de antes precisa para achar o Solar e se
  // atualizar (/api/casa, /app.json, /app.apk); o resto vai para o HTTPS, onde a senha e o login passam cifrados.
  const cert = (() => {
    try {
      return o.certificado?.() || null;
    } catch (e) {
      o.registrar?.('painel: sem o certificado, fica só no HTTP:', e.message);
      return null;
    }
  })();
  const LIVRES = /^\/(api\/casa|app\.json|app\.apk)(\?|$)/;
  const simples = http.createServer((req, res) => {
    const url = String(req.url || '/');
    if (!cert || LIVRES.test(url)) return responder(req, res);
    res.writeHead(308, { Location: `https://${req.headers.host || `127.0.0.1:${o.porta}`}${url}`, 'Cache-Control': 'no-store' });
    res.end();
  });
  const seguro = cert && https.createServer({ key: cert.key, cert: cert.cert }, responder);
  seguro?.on('tlsClientError', () => {}); // o navegador que recusa o certificado fecha a conexão: nada a fazer
  const conexoes = new Set();
  const servidor = net.createServer((sock) => {
    conexoes.add(sock);
    sock.on('close', () => conexoes.delete(sock));
    sock.on('error', () => {});
    sock.once('data', (b) => {
      sock.pause();
      sock.unshift(b);
      (b[0] === 22 && seguro ? seguro : simples).emit('connection', sock);
      process.nextTick(() => sock.resume());
    });
  });
  servidor.on('error', (e) => o.registrar?.('painel:', e.code === 'EADDRINUSE' ? `a porta ${o.porta} já está em uso; o painel do celular fica desligado` : e.message));
  servidor.listen(o.porta, '0.0.0.0');

  return {
    porta: o.porta,
    pronto: () => new Promise((r) => (servidor.listening ? r(servidor.address().port) : servidor.once('listening', () => r(servidor.address().port)))),
    // Um aviso a todos os celulares (só os da lista EVENTOS_DO_CELULAR).
    avisar(evento, dados) {
      if (!EVENTOS_DO_CELULAR.has(evento)) return;
      const linha = `event: ${evento}\ndata: ${JSON.stringify(dados ?? {})}\n\n`;
      for (const c of clientes) c.res.write(linha);
    },
    // Um aviso só aos celulares cuja sessão passa no filtro (os avisos da casa: cada um vê os seus).
    avisarSe(evento, dados, filtro) {
      if (!EVENTOS_DO_CELULAR.has(evento)) return;
      const valem = sessoesAtivas(o.lerSessoes());
      const linha = `event: ${evento}\ndata: ${JSON.stringify(dados ?? {})}\n\n`;
      for (const c of clientes) if (valem[c.resumo] && filtro(valem[c.resumo].sessao)) c.res.write(linha);
    },
    // Um aviso feito para cada celular (dados(sessao) -> o que ele recebe, ou null para nada).
    avisarCada(evento, dados) {
      if (!EVENTOS_DO_CELULAR.has(evento)) return;
      const valem = sessoesAtivas(o.lerSessoes());
      for (const c of clientes) {
        const d = valem[c.resumo] && dados(valem[c.resumo].sessao);
        if (d) c.res.write(`event: ${evento}\ndata: ${JSON.stringify(d)}\n\n`);
      }
    },
    // Tira as sessões de um morador (removido da casa) e as que não valem mais.
    esquecer(filtro) {
      gravar((l) => Object.fromEntries(Object.entries(l).filter(([, s]) => !filtro(s.sessao))));
      const valem = sessoesAtivas(o.lerSessoes());
      for (const c of clientes) if (!valem[c.resumo]) c.res.end();
    },
    // Atualiza a sessão guardada de quem mudou o próprio nome.
    mudarSessao(antes, mudar) {
      gravar((l) => Object.fromEntries(Object.entries(l).map(([k, s]) => [k, s.sessao.moradorId && s.sessao.moradorId === antes.moradorId ? { ...s, sessao: mudar(s.sessao) } : s])));
    },
    // Desliga: os celulares abertos perdem a conexão (e mostram a cortina) na hora.
    fechar: () =>
      new Promise((r) => {
        for (const c of clientes) c.res.end();
        servidor.close(r);
        for (const sock of conexoes) sock.destroy();
      }),
  };
}
