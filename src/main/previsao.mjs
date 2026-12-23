// Previsão de 30 dias para a página do Tempo, pelo Open-Meteo (grátis, sem chave), como no mordomo: os 16
// primeiros dias da previsão normal e o resto da previsão de longo prazo do ECMWF (50 simulações: a máxima e a
// mínima são a mediana; a chance de chuva é a fração das simulações com pelo menos 1 mm). Do 17º dia em diante é
// só tendência, e a tela mostra assim. Coordenadas: as da central, arredondadas a 2 casas (~1 km). Renova a cada
// 3 h; falhou, serve a última (guardada num arquivo, sobrevive ao fechar) e só tenta de novo 30 min depois.
import fs from 'node:fs';
import { t } from './traduzir.mjs';

const RENOVA_MS = 3 * 3_600_000;
const REPETE_MS = 30 * 60_000;
const DIAS = 30;

// Código WMO para a condição do HA (a mesma que a tela transforma em ícone).
export function condicao(c) {
  if (c == null) return null;
  if (c === 0) return 'sunny';
  if (c <= 2) return 'partlycloudy';
  if (c === 3) return 'cloudy';
  if (c === 45 || c === 48) return 'fog';
  if (c >= 95) return 'lightning-rainy';
  if (c === 65 || c === 67 || c === 82) return 'pouring';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snowy';
  return 'rainy';
}

export const mediana = (v) => {
  const s = v.filter((x) => x != null).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

async function json(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(t('a previsão respondeu {status}', { status: r.status }));
  return r.json();
}

// O nascer e o pôr do sol de um dia (AAAA-MM-DD) num lugar, pela equação do nascer do sol (a mesma conta dos almanaques,
// com erro de um ou dois minutos): sem serviço de fora, vale para qualquer dia. Devolve os instantes (ISO) ou null nos
// dias sem nascer ou sem pôr (perto dos polos).
export function solDoDia(latitude, longitude, data) {
  const [a, m, d] = String(data).split('-').map(Number);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !a || !m || !d) return { nasce: null, poe: null };
  const rad = Math.PI / 180;
  const n = Date.UTC(a, m - 1, d) / 864e5 - 10957; // dias desde 2000-01-01
  const jMedio = n - longitude / 360; // o meio-dia solar médio, em dias desde J2000 (meio-dia de 2000-01-01)
  const M = (357.5291 + 0.98560028 * jMedio) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const transito = jMedio + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(latitude * rad) * Math.sin(dec)) / (Math.cos(latitude * rad) * Math.cos(dec));
  if (cosH < -1 || cosH > 1) return { nasce: null, poe: null };
  const H = Math.acos(cosH) / rad / 360;
  const iso = (j) => new Date(Date.UTC(2000, 0, 1, 12) + j * 864e5).toISOString();
  return { nasce: iso(transito - H), poe: iso(transito + H) };
}

// Junta a previsão normal (prev.daily) e a de longo prazo (longo.daily, com os membros) em até 30 dias.
export function juntar(prev, longo) {
  const dias = [];
  const p = prev.daily;
  p.time.forEach((data, i) =>
    dias.push({ data, max: r1(p.temperature_2m_max[i]), min: r1(p.temperature_2m_min[i]), chuva: r1(p.precipitation_sum[i]), chance: p.precipitation_probability_max?.[i] ?? null, condicao: condicao(p.weather_code[i]), tendencia: false }),
  );
  if (longo?.daily) {
    const l = longo.daily;
    const membros = (base, i) => Object.keys(l).filter((k) => k.startsWith(base + '_member')).map((k) => l[k][i]);
    l.time.forEach((data, i) => {
      if (dias.length >= DIAS || dias.some((d) => d.data === data)) return;
      const chuvas = membros('precipitation_sum', i).filter((x) => x != null);
      dias.push({
        data,
        max: r1(mediana(membros('temperature_2m_max', i))),
        min: r1(mediana(membros('temperature_2m_min', i))),
        chuva: r1(mediana(chuvas)),
        chance: chuvas.length ? Math.round((chuvas.filter((x) => x >= 1).length / chuvas.length) * 100) : null,
        condicao: null,
        tendencia: true,
      });
    });
  }
  return dias.slice(0, DIAS);
}

// lugar(): { latitude, longitude, fuso } da casa; arquivo: onde guardar a última que deu certo.
export function criarPrevisao(lugar, arquivo) {
  let guardada = null; // { em, dias }
  let pedindo = null;
  let falhouEm = 0;
  try {
    guardada = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch {}

  async function buscar() {
    const { latitude, longitude, fuso } = await lugar();
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error(t('a central não sabe onde a casa fica'));
    const q = `latitude=${latitude.toFixed(2)}&longitude=${longitude.toFixed(2)}&timezone=${encodeURIComponent(fuso || 'auto')}`;
    const [prev, longo] = await Promise.all([
      json(`https://api.open-meteo.com/v1/forecast?${q}&forecast_days=16&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max`),
      json(`https://seasonal-api.open-meteo.com/v1/seasonal?${q}&forecast_days=45&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`).catch(() => null),
    ]);
    return juntar(prev, longo);
  }

  // Os 30 dias e quando foram buscados ({ em, dias }), ou null se nunca deu certo.
  return async function dias() {
    if (guardada && Date.now() - guardada.em < RENOVA_MS) return guardada;
    if (Date.now() - falhouEm < REPETE_MS) return guardada;
    pedindo ??= buscar()
      .then((d) => {
        guardada = { em: Date.now(), dias: d };
        try {
          fs.writeFileSync(arquivo, JSON.stringify(guardada));
        } catch {}
        return guardada;
      })
      .catch((e) => {
        falhouEm = Date.now();
        console.error('previsão de 30 dias:', e.message);
        return guardada;
      })
      .finally(() => (pedindo = null));
    return pedindo;
  };
}

// ---------- Local escolhido pelo morador (Meu perfil) ----------
// A previsão da central é a do endereço da casa. Quem escolhe outro local vê o tempo de lá, pelo Open-Meteo, no
// mesmo formato da central (agora, horas e dias), para a Casa e a página do Tempo não mudarem.

// Procura cidade, bairro, rua ou endereço (Nominatim, do OpenStreetMap). Se ele falhar ou não achar, procura só
// cidades pelo Open-Meteo.
export async function buscarLugares(texto) {
  const nome = String(texto || '').trim().slice(0, 200);
  if (nome.length < 2) return [];
  const osm = await buscarNoOsm(nome).catch(() => []);
  if (osm.length) return osm;
  return buscarCidades(nome);
}
async function buscarNoOsm(nome) {
  await vezDoOsm();
  const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(nome)}&format=jsonv2&addressdetails=1&limit=8&accept-language=pt-BR`, {
    headers: { 'User-Agent': 'Solar (programa da casa)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(t('o OpenStreetMap respondeu {status}', { status: r.status }));
  const vistos = new Set();
  return (await r.json())
    .map(lugarDoOsm)
    .filter((l) => l && !vistos.has(`${l.nome}|${l.regiao}`) && vistos.add(`${l.nome}|${l.regiao}`));
}
// Um resultado do Nominatim vira lugar: o nome é o da coisa achada (a rua com o número, o bairro, a cidade) e a
// região, o que vem acima dela (bairro, cidade, estado; o país só quando não for o Brasil).
export function lugarDoOsm(x) {
  const lat = Number(x?.lat);
  const lon = Number(x?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const a = x.address || {};
  const cidade = a.city || a.town || a.village || a.municipality || '';
  const rua = [a.road, a.house_number].filter(Boolean).join(', ');
  const nome = x.name || rua || a.suburb || cidade || String(x.display_name || '').split(',')[0].trim();
  if (!nome) return null;
  const acima = [rua && rua !== nome ? rua : null, a.suburb && a.suburb !== nome ? a.suburb : null, cidade && cidade !== nome ? cidade : null, a.state && a.state !== nome ? a.state : null, a.country_code && a.country_code !== 'br' ? a.country : null];
  return { nome: nome.slice(0, 80), regiao: [...new Set(acima.filter(Boolean))].join(', ').slice(0, 120), latitude: Math.round(lat * 1e4) / 1e4, longitude: Math.round(lon * 1e4) / 1e4, fuso: 'auto' };
}
async function buscarCidades(nome) {
  const r = await json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nome)}&count=8&language=pt&format=json`);
  return (r.results || []).map((x) => ({
    nome: x.name,
    regiao: [x.admin1, x.country].filter(Boolean).join(', '),
    latitude: Math.round(x.latitude * 1e4) / 1e4,
    longitude: Math.round(x.longitude * 1e4) / 1e4,
    fuso: x.timezone || 'auto',
  }));
}

// O nome de um ponto escolhido no mapa (Nominatim, do OpenStreetMap: pede um nome de programa e no máximo um pedido
// por segundo). Sem nome (mar, mato), fica "Ponto no mapa"; o tempo vem das coordenadas de qualquer jeito.
let ultimoOsm = 0;
async function vezDoOsm() {
  const espera = ultimoOsm + 1100 - Date.now();
  ultimoOsm = Math.max(Date.now(), ultimoOsm + 1100);
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
}
export async function nomeDoPonto(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error(t('Ponto fora do mapa.'));
  await vezDoOsm();
  const base = { latitude: Math.round(lat * 1e4) / 1e4, longitude: Math.round(lon * 1e4) / 1e4, fuso: 'auto' };
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&format=jsonv2&zoom=12&accept-language=pt-BR`, {
      headers: { 'User-Agent': 'Solar (programa da casa)' },
      signal: AbortSignal.timeout(15_000),
    });
    const j = r.ok ? await r.json() : {};
    return { ...base, ...nomeDoEndereco(j.address) };
  } catch {
    return { ...base, ...nomeDoEndereco(null) };
  }
}
// O endereço do Nominatim vira nome (a cidade, ou o mais perto disso) e região (estado e país).
export function nomeDoEndereco(a) {
  const nome = a?.city || a?.town || a?.village || a?.municipality || a?.suburb || a?.county || a?.state || '';
  return { nome: String(nome || t('Ponto no mapa')).slice(0, 80), regiao: [nome && nome !== a?.state ? a?.state : null, a?.country].filter(Boolean).join(', ').slice(0, 120) };
}

// Um local guardado é só nome, região, coordenadas (4 casas, cerca de 10 m) e fuso: nada além disso entra no cadastro.
export function localLimpo(l) {
  if (!l) return null;
  const latitude = Number(l.latitude);
  const longitude = Number(l.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new Error(t('Esse local não tem coordenadas válidas.'));
  return { nome: String(l.nome || '').slice(0, 80), regiao: String(l.regiao || '').slice(0, 120), latitude: Math.round(latitude * 1e4) / 1e4, longitude: Math.round(longitude * 1e4) / 1e4, fuso: String(l.fuso || 'auto').slice(0, 60) };
}

// O que o Open-Meteo devolve, no formato da central (central.tempo()). De noite, céu limpo vira "clear-night".
export function comoDaCentral(r, lugar) {
  const noite = (c, dia) => (c === 'sunny' && dia === 0 ? 'clear-night' : c);
  const h = r.hourly || {};
  const d = r.daily || {};
  const c = r.current || {};
  const agoraMs = Date.now() - 3_600_000;
  // As horas chegam aqui já em UTC (tempoDoLugar acerta o fuso); o dia vira o meio-dia dele, na hora de quem vê.
  const meioDia = (item) => {
    const [a, m, dd] = item.split('-').map(Number);
    return new Date(a, m - 1, dd, 12).toISOString();
  };
  const horas = (h.time || [])
    .map((item, i) => ({ quando: item, condicao: noite(condicao(h.weather_code[i]), h.is_day?.[i]), temperatura: h.temperature_2m[i], chuva: h.precipitation?.[i] || 0, vento: h.wind_speed_10m?.[i] ?? 0 }))
    .filter((x) => new Date(x.quando).getTime() > agoraMs)
    .slice(0, 72);
  const dias = (d.time || []).map((item, i) => ({ quando: meioDia(item), condicao: condicao(d.weather_code[i]), max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], chuva: d.precipitation_sum?.[i] || 0, vento: d.wind_speed_10m_max?.[i] ?? 0 }));
  const prox = (lista) => (lista || []).find((item) => new Date(item).getTime() > Date.now()) || null;
  return {
    condicao: noite(condicao(c.weather_code), c.is_day),
    temperatura: c.temperature_2m,
    umidade: c.relative_humidity_2m ?? null,
    vento: c.wind_speed_10m ?? null,
    unidadeVento: 'km/h',
    uv: c.uv_index ?? null,
    nasce: prox(d.sunrise),
    poe: prox(d.sunset),
    noite: c.is_day === 0,
    horas,
    dias,
    em: Date.now(),
    lugar: lugar.nome,
  };
}

// As horas do Open-Meteo vêm na hora do lugar, sem o fuso ("2026-12-20T13:00"): o deslocamento acerta para UTC.
export function emUtc(r) {
  const ajuste = (item) => new Date(Date.parse(item + 'Z') - (r.utc_offset_seconds || 0) * 1000).toISOString();
  return {
    ...r,
    hourly: r.hourly && { ...r.hourly, time: (r.hourly.time || []).map(ajuste) },
    daily: r.daily && { ...r.daily, sunrise: (r.daily.sunrise || []).map(ajuste), sunset: (r.daily.sunset || []).map(ajuste) },
  };
}

const doLugar = new Map(); // "lat,lon" -> { em, tempo }
export async function tempoDoLugar(lugar) {
  const chave = `${lugar.latitude},${lugar.longitude}`;
  const g = doLugar.get(chave);
  if (g && Date.now() - g.em < 10 * 60e3) return g.tempo;
  const q = `latitude=${lugar.latitude}&longitude=${lugar.longitude}&timezone=${encodeURIComponent(lugar.fuso || 'auto')}&timeformat=iso8601`;
  try {
    const r = await json(
      `https://api.open-meteo.com/v1/forecast?${q}&forecast_days=7&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day,uv_index&hourly=temperature_2m,weather_code,precipitation,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,sunrise,sunset`,
    );
    // As horas vêm na hora do lugar, sem o fuso: o deslocamento (utc_offset_seconds) acerta.
    const tempo = comoDaCentral(emUtc(r), lugar);
    doLugar.set(chave, { em: Date.now(), tempo });
    return tempo;
  } catch (e) {
    if (g) return g.tempo; // falhou: a última que deu certo
    throw e;
  }
}
