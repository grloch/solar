// Eventos perto de quem usa, trazidos do mordomo (camera-relay/eventos.mjs): shows, teatro, feiras, passeios... das
// próximas 2 semanas, pelo Sympla. Sem chave: a página de busca do site traz os dados no formato "turbo-stream" do React
// Router, que decodificamos aqui.
//
// Local de quem usa (o do tempo, em Meu perfil) ou o da casa -> a cidade dele e as maiores num raio de 50 km
// (OpenStreetMap) -> o endereço de cada uma no Sympla -> os eventos do período (todas as páginas) -> a categoria de cada
// evento (uma busca por categoria). O Sympla não busca por raio: por isso a busca é cidade a cidade. Sem pesquisa: quem
// quer outro lugar muda o local em Meu perfil. A leitura leva alguns minutos e roda por trás, uma de cada vez (o Solar
// relê a cada hora, mesmo com a tela fechada): a tela fica com a última leitura boa, guardada em disco. As cidades em
// volta quase nunca mudam e a consulta delas é lenta (perto de 1 min): ficam guardadas por 30 dias.
import fs from 'node:fs';
import { t, nt } from './traduzir.mjs';

const SITE = 'https://www.sympla.com.br';
export const DIAS = 14;
// O Solar relê sozinho a cada hora (main.mjs); mais velha que isso, a leitura vale ser refeita ao abrir a tela.
export const LEITURA_MS = 50 * 60_000;
const ESPERA_FALHA_MS = 15 * 60_000;
const MAX_PAGINAS = 8; // 24 eventos por página
export const RAIO_KM = 50;
const MAX_CIDADES = 10; // a do local e as maiores em volta: cada cidade custa uma dúzia de buscas no Sympla
const VIZINHAS_MS = 30 * 86_400_000;
const VIZINHAS_FALHA_MS = 30 * 60_000;
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const PHOTON = 'https://photon.komoot.io/reverse';
const FUSO = 'America/Sao_Paulo';
// As categorias do filtro do Sympla (o valor do `cl`) e o nome curto na tela.
export const CATEGORIAS = {
  'musica-e-balada': nt('Música'),
  teatro: nt('Teatro'),
  'arte-e-cultura': nt('Arte e cultura'),
  museu: nt('Museu'),
  gastronomia: nt('Gastronomia'),
  'passeios-e-tours': nt('Passeios'),
  'esporte-e-saude': nt('Esporte'),
  'educacao-e-aprendizado': nt('Cursos'),
  'negocios-e-networking': nt('Negócios'),
  'religiao-e-espiritualidade': nt('Religião'),
  outros: nt('Outros'),
};

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function baixar(url, comoJson, { corpo, prazo = 25_000, agente = 'Mozilla/5.0 (Solar)', tentativas = 3, pausa = 5_000 } = {}) {
  for (let tentativa = 1; ; tentativa++) {
    try {
      const r = await fetch(url, {
        method: corpo ? 'POST' : 'GET',
        body: corpo,
        headers: { 'User-Agent': agente, Accept: comoJson ? 'application/json' : 'text/html' },
        signal: AbortSignal.timeout(prazo),
      });
      if (!r.ok) throw new Error(`${new URL(url).host} respondeu ${r.status}`);
      return comoJson ? await r.json() : await r.text();
    } catch (e) {
      if (tentativa >= tentativas) throw new Error(e.cause?.code ?? e.message);
      await espera(pausa);
    }
  }
}

// Decodifica o "turbo-stream" que o React Router põe na página: uma lista plana em que objetos guardam {"_<i>": <j>}
// (chave = lista[i], valor = lista[j]) e listas guardam índices. Negativos são valores especiais: viram null.
export function turbo(html) {
  const m = /streamController\.enqueue\(("(?:[^"\\]|\\.)*")\)/.exec(html);
  if (!m) throw new Error(t('o Sympla mudou a página (sem dados)'));
  const lista = JSON.parse(JSON.parse(m[1]));
  const feitos = new Map();
  const valor = (i) => {
    if (typeof i !== 'number' || i < 0) return null;
    if (feitos.has(i)) return feitos.get(i);
    const v = lista[i];
    if (Array.isArray(v)) {
      const saida = [];
      feitos.set(i, saida);
      for (const x of v) saida.push(typeof x === 'number' ? valor(x) : x);
      return saida;
    }
    if (v && typeof v === 'object') {
      const saida = {};
      feitos.set(i, saida);
      for (const [k, x] of Object.entries(v)) saida[lista[Number(k.slice(1))]] = valor(x);
      return saida;
    }
    return v;
  };
  return valor(0);
}

// Data no formato do filtro do Sympla (DD/MM/AAAA), no fuso de Brasília (o Sympla é só do Brasil).
const dataSympla = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

export function km(a, b) {
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// A cidade certa entre as do Sympla com o nome: a do estado de casa primeiro, depois a mais perto.
export function escolherCidade(locations, ponto, uf) {
  return (locations || [])
    .filter((l) => l?.slug && l.city)
    .map((l) => ({ nome: l.city, slug: l.slug, km: l.coordinates ? Math.round(km(ponto, l.coordinates)) : null }))
    .sort((x, y) => (uf && y.slug.endsWith(`-${uf}`)) - (uf && x.slug.endsWith(`-${uf}`)) || (x.km ?? 1e9) - (y.km ?? 1e9))[0] || null;
}

// As cidades em volta, da resposta do OpenStreetMap (Overpass): até o raio, sem repetir nome, as maiores primeiro.
// Sem a população (o Photon não traz), as cidades vêm antes das vilas, e as mais perto primeiro.
export function vizinhasDe(elementos, ponto, raio = RAIO_KM) {
  const vistas = new Set();
  return (elementos || [])
    .filter((e) => Number.isFinite(e?.lat) && Number.isFinite(e?.lon) && e.tags?.name)
    .map((e) => ({ nome: String(e.tags.name).trim(), lat: e.lat, lon: e.lon, km: km(ponto, e), populacao: Number(String(e.tags.population ?? '').replace(/\D/g, '')) || 0, cidade: e.tags.place === 'city' }))
    .filter((c) => c.km <= raio)
    .sort((a, b) => b.populacao - a.populacao || b.cidade - a.cidade || a.km - b.km)
    .filter((c) => !vistas.has(c.nome.toLowerCase()) && vistas.add(c.nome.toLowerCase()));
}

// O Sympla completa a busca de uma cidade com poucos eventos com os do Brasil todo: só fica o evento cuja cidade (o
// endereço vem como "Cidade, UF") está no raio, com a distância dela. `perto`: nome sem acento -> km; `ufs`: as dos
// endereços das cidades buscadas.
const semAcento = (item) => String(item ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function noRaio(lugar, perto, ufs) {
  const partes = String(lugar ?? '').split(',').map((x) => x.trim());
  if (partes.length < 2) return null;
  const uf = semAcento(partes.at(-1));
  const nome = semAcento(partes.at(-2));
  if (!ufs.has(uf) || !perto.has(nome)) return null;
  return { cidade: partes.at(-2), km: perto.get(nome) };
}

// A resposta do Photon no formato do Overpass.
export const doPhoton = (features) =>
  (features || []).map((f) => ({ lon: f?.geometry?.coordinates?.[0], lat: f?.geometry?.coordinates?.[1], tags: { name: f?.properties?.name, place: f?.properties?.osm_value } }));

// Um evento do Sympla como a tela usa. Só links do próprio Sympla vão para o navegador.
export function evento(e, cidade) {
  const inicio = Number(e.startsAt) * 1000 || null;
  const fim = Number(e.endsAt) * 1000 || null;
  const url = /^https:\/\/(www\.)?sympla\.com\.br\//.test(String(e.path || '')) ? e.path : null;
  return {
    id: String(e.id),
    titulo: String(e.title ?? '').trim(),
    url,
    imagem: /^https:\/\//.test(String(e.image || '')) ? e.image : null,
    lugar: String(e.location || cidade.nome),
    cidade: cidade.nome,
    km: cidade.km,
    inicio,
    fim: fim && inicio && fim > inicio ? fim : null, // às vezes o fim vem antes do começo
    gratis: Boolean(e.isFree),
    esgotado: Boolean(e.soldOut),
    preco: e.price?.from ? e.price.from / 100 : null,
    categorias: [],
  };
}

// Os que ainda não acabaram (sem fim: três horas depois do começo), por data.
export const vivos = (lista, agora = Date.now()) => lista.filter((e) => e.inicio && (e.fim ?? e.inicio + 3 * 3_600_000) > agora).sort((a, b) => a.inicio - b.inicio);


export function criarEventos(arquivo) {
  let guardado = {}; // chave (lugar e cidades) -> { cidades, eventos, em }
  try {
    guardado = JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {};
  } catch {}
  const arquivoVizinhas = arquivo.replace(/\.json$/, '') + '-cidades.json';
  let guardadoVizinhas = {}; // chave -> { cidades: [{nome, lat, lon}], em, falhou? }
  try {
    guardadoVizinhas = JSON.parse(fs.readFileSync(arquivoVizinhas, 'utf8')) || {};
  } catch {}
  const gravarVizinhas = () => {
    try {
      fs.writeFileSync(arquivoVizinhas, JSON.stringify(guardadoVizinhas));
    } catch {}
  };
  const lendo = new Set();
  let fila = Promise.resolve(); // uma leitura de cada vez, para não encher o Sympla de pedidos
  const falhou = new Map(); // chave -> { em, erro }
  const gravar = () => {
    try {
      fs.writeFileSync(arquivo, JSON.stringify(guardado));
    } catch {}
  };

  // As cidades em volta (nome e coordenadas), guardadas por 30 dias, pelo Overpass (todas, com a população; leva perto de
  // 1 min e às vezes está cheio). Se ele falha, o Photon (rápido, mas traz só algumas) e nova tentativa em 30 min (ou já, no Atualizar).
  // O Overpass recusa (406) quem se apresenta como navegador.
  async function vizinhas(ponto, chave, forcar) {
    const v = guardadoVizinhas[chave];
    if (v && !(forcar && v.falhou) && Date.now() - v.em < (v.falhou ? VIZINHAS_FALHA_MS : VIZINHAS_MS)) return v.cidades;
    const g = RAIO_KM / 111;
    const gl = RAIO_KM / (111 * Math.cos((ponto.lat * Math.PI) / 180));
    const caixa = [ponto.lat - g, ponto.lon - gl, ponto.lat + g, ponto.lon + gl].map((x) => x.toFixed(3)).join(',');
    const consulta = `[out:json][timeout:90];(node[place=city](${caixa});node[place=town](${caixa}););out;`;
    const so = (lista) => vizinhasDe(lista, ponto).map(({ nome, lat, lon }) => ({ nome, lat, lon }));
    try {
      const { elements } = await baixar(OVERPASS, true, { corpo: new URLSearchParams({ data: consulta }), prazo: 120_000, agente: 'Solar', tentativas: 4, pausa: 20_000 });
      guardadoVizinhas[chave] = { cidades: so(elements), em: Date.now() };
    } catch {
      let cidades = v?.cidades ?? [];
      try {
        const q = new URLSearchParams({ lat: String(ponto.lat), lon: String(ponto.lon), radius: String(RAIO_KM), limit: '50' });
        const { features } = await baixar(`${PHOTON}?${q}&osm_tag=place:city&osm_tag=place:town`, true, { agente: 'Solar' });
        if (!cidades.length) cidades = so(doPhoton(features));
      } catch {}
      guardadoVizinhas[chave] = { cidades, em: Date.now(), falhou: true };
    }
    gravarVizinhas();
    return guardadoVizinhas[chave].cidades;
  }

  // A cidade do local e as maiores em volta, cada uma com o endereço dela no Sympla e a distância do local.
  async function cidadesDe(lugar, chave, forcar) {
    const ponto = { lat: lugar.latitude, lon: lugar.longitude };
    const rev = await baixar(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&lat=${ponto.lat.toFixed(3)}&lon=${ponto.lon.toFixed(3)}`, true);
    const a = rev.address ?? {};
    if ((a.country_code ?? '').toLowerCase() !== 'br') return null;
    const uf = String(a['ISO3166-2-lvl4'] ?? '').replace(/^BR-/, '').toLowerCase();
    const cidades = [];
    const juntar = (achada) => achada && !cidades.some((c) => c.slug === achada.slug) && cidades.push(achada);
    const daqui = String(a.city ?? a.town ?? a.municipality ?? a.village ?? '').trim();
    if (daqui) {
      const { locations = [] } = await baixar(`${SITE}/location?q=${encodeURIComponent(daqui)}`, true);
      juntar(escolherCidade(locations, ponto, uf));
    }
    for (const v of await vizinhas(ponto, chave, forcar)) {
      if (cidades.length >= MAX_CIDADES) break;
      if (v.nome.toLowerCase() === daqui.toLowerCase()) continue;
      try {
        await espera(500);
        const { locations = [] } = await baixar(`${SITE}/location?q=${encodeURIComponent(v.nome)}`, true);
        // A do Sympla com esse nome mais perto da cidade do mapa: um nome igual em outro estado fica de fora.
        const achada = escolherCidade(locations, v, null);
        if (achada && achada.km != null && achada.km <= 20) juntar({ ...achada, km: Math.round(km(ponto, v)) });
      } catch {} // uma cidade que o Sympla não achou não derruba as outras
    }
    return cidades;
  }

  async function buscar(params) {
    const itens = [];
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      const dados = turbo(await baixar(`${SITE}/eventos?${new URLSearchParams({ ...params, page: String(pagina) })}`, false));
      const ev = dados?.loaderData?.['routes/search/Search']?.events;
      if (!ev) throw new Error(t('o Sympla mudou a página (sem eventos)'));
      itens.push(...(ev.items ?? []));
      if (pagina >= (ev.totalPages ?? 1)) break;
      await espera(400);
    }
    return itens;
  }

  // Duas fases: primeiro os eventos de cada cidade (uma busca por cidade, e a tela já os mostra, com as categorias da
  // leitura anterior), depois as categorias (11 buscas por cidade, três de cada vez).
  async function ler(lugar, chave, forcar, parcial) {
    const cidades = await cidadesDe(lugar, chave, forcar);
    if (cidades === null) return { foraDoBrasil: true, cidades: [], eventos: [], em: Date.now() };
    if (!cidades.length) throw new Error(t('não achei a cidade no Sympla'));
    const hoje = new Date();
    const dt = `${dataSympla(hoje)} - ${dataSympla(new Date(hoje.getTime() + (DIAS - 1) * 86_400_000))}`;
    const antes = new Map((guardado[chave]?.eventos ?? []).map((e) => [e.id, e.categorias ?? []]));
    const eventos = new Map();
    const falhas = [];
    const comEventos = [];
    const ponto = { lat: lugar.latitude, lon: lugar.longitude };
    const perto = new Map((guardadoVizinhas[chave]?.cidades ?? []).map((v) => [semAcento(v.nome), Math.round(km(ponto, v))]));
    for (const c of cidades) if (!perto.has(semAcento(c.nome))) perto.set(semAcento(c.nome), c.km);
    const ufs = new Set(cidades.map((c) => c.slug.split('-').at(-1)));
    for (const cidade of cidades) {
      let novos = 0;
      try {
        for (const e of await buscar({ city: cidade.slug, dt })) {
          const onde = noRaio(e.location, perto, ufs);
          if (!onde || eventos.has(String(e.id))) continue;
          eventos.set(String(e.id), { ...evento(e, cidade), ...onde });
          novos++;
        }
      } catch (e) {
        falhas.push(`${cidade.nome}: ${e.message}`); // uma cidade que falhou não derruba as outras
        continue;
      }
      if (novos) comEventos.push(cidade); // sem eventos (ou só os que outra cidade já trouxe): sem as buscas por categoria
    }
    if (!eventos.size && falhas.length) throw new Error(falhas[0]);
    const lista = () => vivos([...eventos.values()]);
    parcial?.({ cidades, eventos: lista().map((e) => ({ ...e, categorias: e.categorias.length ? e.categorias : antes.get(e.id) ?? [] })), em: Date.now() });

    const pedidos = comEventos.flatMap((cidade) => Object.keys(CATEGORIAS).map((cl) => ({ cidade, cl })));
    const trabalhador = async () => {
      for (let p; (p = pedidos.shift()); ) {
        try {
          for (const e of await buscar({ city: p.cidade.slug, dt, cl: p.cl })) {
            const ev = eventos.get(String(e.id));
            if (ev && !ev.categorias.includes(p.cl)) ev.categorias.push(p.cl);
          }
        } catch {} // sem a categoria, o evento só não aparece no filtro dela
        await espera(300);
      }
    };
    await Promise.all([trabalhador(), trabalhador(), trabalhador()]);
    return { cidades, eventos: lista(), em: Date.now() };
  }

  return function eventosDe(lugar, { forcar = false } = {}) {
    if (!Number.isFinite(lugar?.latitude) || !Number.isFinite(lugar?.longitude)) return { cidades: [], eventos: [], erro: t('sem o local da casa'), categorias: CATEGORIAS, dias: DIAS };
    const chave = `${lugar.latitude.toFixed(2)},${lugar.longitude.toFixed(2)}`;
    const g = guardado[chave];
    const f = falhou.get(chave);
    const velho = !g || Date.now() - (g.em ?? 0) > LEITURA_MS;
    if ((forcar || velho) && !lendo.has(chave) && (forcar || !f || Date.now() - f.em > ESPERA_FALHA_MS)) {
      lendo.add(chave);
      const parcial = (meio) => {
        guardado[chave] = meio;
        gravar();
      };
      const leitura = fila.then(() => ler(lugar, chave, forcar, parcial));
      fila = leitura.catch(() => {});
      leitura
        .then((novo) => {
          guardado[chave] = novo;
          falhou.delete(chave);
          gravar();
        })
        .catch((e) => falhou.set(chave, { em: Date.now(), erro: e.message }))
        .finally(() => lendo.delete(chave));
    }
    return {
      foraDoBrasil: Boolean(g?.foraDoBrasil),
      cidades: g?.cidades ?? [],
      eventos: vivos(g?.eventos ?? []),
      em: g?.em ?? null,
      lendo: lendo.has(chave),
      erro: falhou.get(chave)?.erro ?? null,
      categorias: CATEGORIAS,
      dias: DIAS,
      raio: RAIO_KM,
    };
  };
}
