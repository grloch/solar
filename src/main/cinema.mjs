// Cinemas perto de casa, trazidos do mordomo (camera-relay/cinema.mjs): as sessões dos próximos dias nos cinemas a até
// RAIO_KM do local de quem usa (o do tempo, em Meu perfil) ou da casa, pela API pública do Ingresso.com (a do site; sem
// chave). Cada horário traz o link do checkout do Ingresso. Só no Brasil: fora dele, a tela fica com o Em cartaz do TMDB.
//
// Local -> estado (OpenStreetMap, uma vez por local) -> cidades do estado com cinema no Ingresso -> cinemas de cada
// cidade, com coordenadas -> os do raio (guardados por uma semana) -> as sessões de cada um (a cada 3 horas).
import fs from 'node:fs';
import { t, nt } from './traduzir.mjs';

const API = 'https://api-content.ingresso.com/v0';
export const RAIO_KM = 25;
const DIAS = 4; // hoje e os 3 seguintes com sessão
const SESSOES_MS = 3 * 3_600_000;
const CINEMAS_MS = 7 * 86_400_000;
const ESPERA_FALHA_MS = 10 * 60_000;

async function json(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Solar', Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} respondeu ${r.status}`);
  return r.json();
}

// Vários pedidos de uma vez, sem passar de `juntos` (o estado de São Paulo tem dezenas de cidades com cinema).
async function emLotes(itens, juntos, fazer) {
  const saida = [];
  for (let i = 0; i < itens.length; i += juntos) saida.push(...(await Promise.all(itens.slice(i, i + juntos).map(fazer))));
  return saida;
}

// Distância em km (haversine).
export function km(a, b) {
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// Tipos de sessão que valem mostrar (o resto, "Normal", "2D", "Nacional"..., é ruído).
const TIPO_CURTO = { Dublado: 'dub', Legendado: 'leg', '3D': '3D', IMAX: 'IMAX', 'Macro XE': 'XE', 'Infinity Vision': 'Infinity', VIP: 'VIP', Vip: 'VIP', 'D-BOX': 'D-BOX', '4DX': '4DX', XD: 'XD', Prime: 'Prime' };
// Só links do próprio Ingresso vão para o navegador.
const linkDoIngresso = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && /(^|\.)ingresso\.com$/.test(x.hostname) ? x.href : null;
  } catch {
    return null;
  }
};
// O pôster vem do servidor de imagens do Ingresso (liberado na CSP da tela).
const posterOk = (u) => (/^https:\/\/ingresso-a\.akamaihd\.net\/[^\s"']+$/.test(u ?? '') ? u : null);
const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// cinemas: [{ id, nome, km }]; sessoes: id do cinema -> os dias do Ingresso ([{ date, movies }]).
// Devolve os dias (de hoje em diante, até DIAS), cada um com os filmes (em ordem alfabética) e, em cada filme,
// os cinemas (o mais perto primeiro) com os horários.
export function juntar(cinemas, sessoes, hoje = hojeLocal()) {
  const porDia = new Map();
  for (const cine of cinemas) {
    for (const dia of sessoes[cine.id] ?? []) {
      if (!dia?.date || dia.date < hoje) continue;
      if (!porDia.has(dia.date)) porDia.set(dia.date, new Map());
      const filmes = porDia.get(dia.date);
      for (const m of dia.movies ?? []) {
        const horarios = (m.rooms ?? [])
          .flatMap((r) => r.sessions ?? [])
          .filter((s) => /^\d{2}:\d{2}$/.test(s.time ?? ''))
          .map((s) => ({ hora: s.time, tipos: [...new Set((s.types ?? []).map((item) => TIPO_CURTO[item.name]).filter(Boolean))], url: linkDoIngresso(s.siteURL) }))
          .sort((a, b) => a.hora.localeCompare(b.hora));
        if (!horarios.length) continue;
        if (!filmes.has(m.id)) {
          const poster = posterOk((m.images ?? []).find((i) => i.type === 'PosterPortrait')?.url);
          filmes.set(m.id, { id: String(m.id), titulo: m.title, poster, classificacao: m.contentRating ?? null, duracao: Number(m.duration) || null, cinemas: [] });
        }
        filmes.get(m.id).cinemas.push({ id: cine.id, sessoes: horarios });
      }
    }
  }
  const perto = new Map(cinemas.map((c) => [c.id, c.km]));
  return [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, DIAS)
    .map(([data, filmes]) => ({
      data,
      filmes: [...filmes.values()]
        .map((f) => ({ ...f, cinemas: f.cinemas.sort((a, b) => (perto.get(a.id) ?? 99) - (perto.get(b.id) ?? 99)) }))
        .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')),
    }));
}

// O estado (sigla) de um ponto, pelo OpenStreetMap; null fora do Brasil.
async function estadoDe(lugar) {
  const r = await json(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=5&lat=${lugar.latitude.toFixed(2)}&lon=${lugar.longitude.toFixed(2)}`);
  if ((r.address?.country_code ?? '').toLowerCase() !== 'br') return null;
  const uf = (r.address?.['ISO3166-2-lvl4'] ?? '').replace(/^BR-/, '');
  return /^[A-Z]{2}$/.test(uf) ? uf : null;
}

// Os cinemas do estado a até RAIO_KM, o mais perto primeiro.
async function cinemasPerto(lugar, uf) {
  const { cities = [] } = await json(`${API}/states/${uf}`);
  const ponto = { lat: lugar.latitude, lng: lugar.longitude };
  const listas = await emLotes(cities, 6, async (cidade) => {
    const l = await json(`${API}/theaters/city/${encodeURIComponent(cidade.id)}?partnership=home`).catch(() => []);
    return (Array.isArray(l) ? l : l.items ?? []).map((item) => ({ ...item, cidade: String(cidade.id) }));
  });
  return listas
    .flat()
    .filter((item) => Number.isFinite(item.geolocation?.lat) && Number.isFinite(item.geolocation?.lng))
    .map((item2) => ({ id: String(item2.id), cidade: item2.cidade, nome: String(item2.name ?? 'Cinema'), km: Math.round(km(ponto, item2.geolocation) * 10) / 10 }))
    .filter((item3) => item3.km <= RAIO_KM)
    .sort((a, b) => a.km - b.km);
}

// arquivo: onde guardar a última leitura boa (uma queda de rede não esvazia a tela).
// Devolve ler(lugar, { forcar }) -> { foraDoBrasil?, cinemas, dias, em, raioKm, erro }.
export function criarCinema(arquivo) {
  let guardado = {}; // chave do lugar -> { uf, cinemas, cinemasEm, dias, em }
  try {
    guardado = JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {};
  } catch {}
  const pedindo = new Map();
  const falhou = new Map();
  const gravar = () => {
    try {
      fs.writeFileSync(arquivo, JSON.stringify(guardado));
    } catch {}
  };
  const paraTela = (g, erro = null) => ({
    foraDoBrasil: g?.uf === '',
    cinemas: (g?.cinemas ?? []).map(({ cidade, ...resto }) => resto),
    dias: (g?.dias ?? []).filter((d) => d.data >= hojeLocal()),
    em: g?.em ?? null,
    raioKm: RAIO_KM,
    erro,
  });

  async function buscar(chave, lugar) {
    const g = { ...guardado[chave] };
    if (g.uf === undefined) g.uf = (await estadoDe(lugar)) ?? '';
    if (!g.uf) return g;
    if (!g.cinemas || Date.now() - (g.cinemasEm ?? 0) > CINEMAS_MS) {
      g.cinemas = await cinemasPerto(lugar, g.uf);
      g.cinemasEm = Date.now();
    }
    const sessoes = Object.fromEntries(
      await emLotes(g.cinemas, 6, async (c) => [c.id, await json(`${API}/sessions/city/${encodeURIComponent(c.cidade)}/theater/${encodeURIComponent(c.id)}?partnership=home`).catch(() => [])]),
    );
    g.dias = juntar(g.cinemas, sessoes);
    g.em = Date.now();
    return g;
  }

  return async function ler(lugar, { forcar = false } = {}) {
    if (!Number.isFinite(lugar?.latitude) || !Number.isFinite(lugar?.longitude)) return paraTela(null, t('a central não sabe onde a casa fica'));
    const chave = `${lugar.latitude.toFixed(2)},${lugar.longitude.toFixed(2)}`;
    const g = guardado[chave];
    const velho = !g || g.uf === undefined || (g.uf && Date.now() - (g.em ?? 0) > SESSOES_MS);
    const esperar = Date.now() - (falhou.get(chave) ?? 0) < ESPERA_FALHA_MS;
    if (!(forcar || (velho && !esperar))) return paraTela(g);
    if (!pedindo.has(chave)) {
      pedindo.set(
        chave,
        buscar(chave, lugar)
          .then((novo) => {
            guardado[chave] = novo;
            falhou.delete(chave);
            gravar();
            return paraTela(novo);
          })
          .catch((e) => {
            falhou.set(chave, Date.now());
            return paraTela(g, e.message);
          })
          .finally(() => pedindo.delete(chave)),
      );
    }
    return pedindo.get(chave);
  };
}
