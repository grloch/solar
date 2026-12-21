// Assistente da casa do Solar: presença dos moradores, bot do Telegram e avisos. Nada de uma casa
// específica: tudo vem do .env (Chaves) e do cadastro de moradores (moradores.json), que o Solar mantém.
//
// A central (HA) manda avisos por aqui: POST http://127.0.0.1:<SOLAR_PORTA_ASSISTENTE>/avisar
// { "para": "admins" | "todos" | <morador> | <grupo do perfil> ou uma lista deles, "texto": "..." } (script.solar_avisar, solar/casa.yaml).
// Só escuta no próprio computador.
import dns from 'node:dns';
import http from 'node:http';
import { registrar, quemEstaEmCasa, AVISAR_ADMINS, moradores } from './casa.mjs';
import { iniciarPets } from './pets.mjs';
import { iniciarPresenca } from './presenca.mjs';
import { iniciarTelegram, avisar } from './telegram.mjs';
import { iniciarLembretes } from './lembretes.mjs';

// A conexão dos contêineres com a internet por IPv6 falha às vezes: IPv4 primeiro.
dns.setDefaultResultOrder('ipv4first');

const PORTA = Number(process.env.SOLAR_PORTA_ASSISTENTE || 8126);

http
  .createServer((req, res) => {
    const responder = (codigo, corpo) => {
      res.writeHead(codigo, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(corpo));
    };
    if (req.method === 'GET' && req.url === '/saude') return responder(200, { ok: true });
    if (req.method !== 'POST' || req.url !== '/avisar') return responder(404, { ok: false });
    let corpo = '';
    req.on('data', (b) => (corpo += b).length > 20000 && req.destroy());
    req.on('end', () => {
      try {
        const { para = 'admins', texto } = JSON.parse(corpo || '{}');
        if (!String(texto || '').trim()) return responder(400, { ok: false, erro: 'sem texto' });
        const quem = (Array.isArray(para) ? para : [para]).map(String).slice(0, 50);
        responder(200, { ok: true, enviados: avisar(quem, String(texto).slice(0, 3500)) });
      } catch {
        responder(400, { ok: false, erro: 'JSON inválido' });
      }
    });
  })
  .listen(PORTA, '127.0.0.1', () => registrar(`avisos: escutando em 127.0.0.1:${PORTA}`));

// Chegou/saiu de quem tem perfil que avisa os administradores (a criança). Olha as Pessoas a cada 30 s.
const ultimo = new Map();
async function vigiarChegadas() {
  try {
    for (const { morador: m, estado } of await quemEstaEmCasa()) {
      const antes = ultimo.get(m.id);
      ultimo.set(m.id, estado);
      if (!antes || antes === estado || !['home', 'not_home'].includes(estado) || !['home', 'not_home'].includes(antes)) continue;
      const evento = estado === 'home' ? 'chegou' : 'saiu';
      if (AVISAR_ADMINS[m.perfil]?.includes(evento)) avisar('admins', `${m.nome} ${evento === 'chegou' ? 'chegou em casa' : 'saiu de casa'}.`);
    }
  } catch (e) {
    registrar('chegadas:', e.message);
  }
}
setInterval(vigiarChegadas, 30000);
vigiarChegadas();

registrar(`assistente ligada: ${moradores().length} morador(es)`);
iniciarPresenca();
iniciarPets();
iniciarTelegram();
iniciarLembretes();
