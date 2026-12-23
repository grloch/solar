// Assistente da casa do Solar: presença dos moradores, bot do Telegram e avisos. Nada de uma casa
// específica: tudo vem do .env (Chaves) e do cadastro de moradores (moradores.json), que o Solar mantém.
//
// A central (HA) manda avisos por aqui: POST http://127.0.0.1:<SOLAR_PORTA_ASSISTENTE>/avisar
// { "para": "admins" | "todos" | <morador> | <grupo do perfil> ou uma lista deles, "texto": "..." } (script.solar_avisar, solar/casa.yaml).
// E as perguntas com botões (script.solar_perguntar): POST /pergunta { id, texto, opcoes: [{rotulo, valor}], para },
// /pergunta/responder { id, resposta, origem, quem } (200 na primeira resposta, 409 depois) e /pergunta/fechar { id }.
// Só escuta no próprio computador.
import './chaves.mjs'; // antes de todos: abre os segredos do ambiente
import dns from 'node:dns';
import http from 'node:http';
import { registrar, quemEstaEmCasa, AVISAR_ADMINS, moradores } from './casa.mjs';
import { iniciarPets } from './pets.mjs';
import { iniciarPresenca } from './presenca.mjs';
import { iniciarTelegram, avisar, perguntar, responderPergunta, fecharPergunta } from './telegram.mjs';
import { iniciarLembretes } from './lembretes.mjs';
import { t, nt } from './traduzir.mjs';

// As frases das rotinas da casa (pacote/homeassistant/blueprints), que chegam como modelo e valores: aqui só para o
// dicionário as conhecer.
export const DAS_ROTINAS = [
  nt('O gato não usa o banheiro há {horas} h. {conselho}'),
  nt('O banheiro está sem conexão, então pode ser só isso. Confira os dois.'),
  nt('Veja se ele está bem. Se tentar e não conseguir fazer xixi, é caso de veterinário com urgência.'),
  nt('O pote{pote} não soltou a ração das {hora}. {conselho}'),
  nt('Ele está sem conexão: veja se está ligado e no Wi-Fi.'),
  nt('Veja se a ração acabou ou se travou.'),
  nt('O pote não serve ração há {horas} h. {conselho}'),
  nt('Veja se a ração acabou, se travou ou se a programação está desligada.'),
];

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
    const rotas = ['/avisar', '/pergunta', '/pergunta/responder', '/pergunta/fechar'];
    if (req.method !== 'POST' || !rotas.includes(req.url)) return responder(404, { ok: false });
    // Só programas deste computador (a central, o Solar): um site aberto no navegador também alcança o 127.0.0.1, mas
    // manda o Origin e não consegue mandar JSON sem a permissão (CORS) que este servidor nunca dá.
    if (req.headers.origin || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return responder(403, { ok: false });
    let corpo = '';
    req.on('data', (b) => (corpo += b).length > 20000 && req.destroy());
    req.on('end', async () => {
      let d;
      try {
        d = JSON.parse(corpo || '{}');
      } catch {
        return responder(400, { ok: false, erro: 'JSON inválido' });
      }
      const listaDe = (para) => (Array.isArray(para) ? para : [para ?? 'admins']).map(String).slice(0, 50);
      if (req.url === '/avisar') {
        if (!String(d.texto || '').trim()) return responder(400, { ok: false, erro: 'sem texto' });
        // Com o modelo (as rotinas da casa), cada um recebe no idioma dele; sem ele, o texto como veio.
        const modelo = typeof d.modelo === 'string' ? d.modelo.trim().slice(0, 3500) : '';
        const valores = d.valores && typeof d.valores === 'object' && !Array.isArray(d.valores) ? d.valores : {};
        const titulo = String(d.titulo || '').trim();
        const texto = modelo
          ? () => `${titulo ? t(titulo) + '\n' : ''}${t(modelo, Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, typeof v === 'string' ? t(v.trim()) : v])))}`
          : String(d.texto).slice(0, 3500);
        return responder(200, { ok: true, enviados: avisar(listaDe(d.para), texto) });
      }
      const id = idDaPergunta(d.id);
      if (!id) return responder(400, { ok: false, erro: 'sem id' });
      if (req.url === '/pergunta') {
        const opcoes = opcoesDaPergunta(d.opcoes);
        if (!opcoes.length || !String(d.texto || '').trim()) return responder(400, { ok: false, erro: 'sem texto ou opções' });
        responder(202, { ok: true });
        return perguntar({ id, texto: String(d.texto).slice(0, 3500), opcoes, para: listaDe(d.para) }).catch((e) => registrar('pergunta:', e.message));
      }
      if (req.url === '/pergunta/responder') {
        try {
          const r = await responderPergunta(id, String(d.resposta ?? '').slice(0, 20), String(d.origem || 'celular').slice(0, 40), String(d.quem || '').slice(0, 60));
          return responder(r === 'ok' ? 200 : 409, { ok: r === 'ok' });
        } catch (e) {
          return responder(502, { ok: false, erro: e.message });
        }
      }
      fecharPergunta(id);
      return responder(200, { ok: true });
    });
  })
  .listen(PORTA, '127.0.0.1', () => registrar(`avisos: escutando em 127.0.0.1:${PORTA}`));

// O id de uma pergunta (letras, números e _) e as opções dela, como a central mandou.
export const idDaPergunta = (id) => (typeof id === 'string' ? id.replace(/[^a-z0-9_]/gi, '').slice(0, 40) : '');
export const opcoesDaPergunta = (lista) =>
  (Array.isArray(lista) ? lista : []).filter((o) => o && o.rotulo != null && o.valor != null).slice(0, 9).map((o) => ({ rotulo: String(o.rotulo).slice(0, 40), valor: String(o.valor).replace(/[^a-z0-9_-]/gi, '').slice(0, 20) })).filter((o) => o.valor);

// Chegou/saiu de quem tem perfil que avisa os administradores (a criança). Olha as Pessoas a cada 30 s.
const ultimo = new Map();
async function vigiarChegadas() {
  try {
    for (const { morador: m, estado } of await quemEstaEmCasa()) {
      const antes = ultimo.get(m.id);
      ultimo.set(m.id, estado);
      if (!antes || antes === estado || !['home', 'not_home'].includes(estado) || !['home', 'not_home'].includes(antes)) continue;
      const evento = estado === 'home' ? 'chegou' : 'saiu';
      if (AVISAR_ADMINS[m.perfil]?.includes(evento)) avisar('admins', () => (evento === 'chegou' ? t('{nome} chegou em casa.', { nome: m.nome }) : t('{nome} saiu de casa.', { nome: m.nome })));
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
