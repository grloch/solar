import { t, localAgora } from './traduzir.mjs';
// Séries da página Lazer (do mordomo, camera-relay/series.mjs): as séries que cada morador acompanha, com o próximo
// episódio, o contexto (em exibição, estreia, renovada, terminou...), onde assistir no Brasil e as novidades
// (temporada nova com data, renovação); e os filmes em cartaz no Brasil. Dados do TMDB, com o token de cada um
// (Meu perfil); a hora do episódio vem do TVmaze (séries de canal) ou da hora de costume do streaming.
// A lista de cada morador fica na casa (series/<id>.json); a leitura do TMDB se renova a cada 6 h.
const API = 'https://api.themoviedb.org/3';
const RENOVA_MS = 6 * 3_600_000;
const NOVIDADES_MAX = 20;
const CARTAZ_PAGINAS = 3;

// Onde abrir cada serviço (busca pelo nome; o TMDB não dá o endereço do título). Fora da lista: o TMDB.
const BUSCA = [
  [/netflix/i, (q) => `https://www.netflix.com/search?q=${q}`],
  [/apple tv/i, (q) => `https://tv.apple.com/br/search?term=${q}`],
  [/prime video/i, (q) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`],
  [/^(hbo )?max$/i, (q) => `https://play.hbomax.com/search?q=${q}`],
  [/disney/i, (q) => `https://www.disneyplus.com/pt-br/search?q=${q}`],
  [/globoplay/i, (q) => `https://globoplay.globo.com/busca/?q=${q}`],
  [/paramount/i, (q) => `https://www.paramountplus.com/br/search/?q=${q}`],
  [/crunchyroll/i, (q) => `https://www.crunchyroll.com/pt-br/search?q=${q}`],
];
// Hora de costume dos streamings (o TVmaze não tem): Netflix e Disney+ soltam à 0h do Pacífico, a Apple às 21h
// de Nova York da véspera. Em UTC, para valer em qualquer fuso; outros serviços: sem hora, em vez de chutar.
const COSTUME_UTC = [
  [/netflix/i, 8],
  [/disney/i, 8],
  [/apple tv/i, 2],
];

const diaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A data no jeito do idioma de quem pediu (o ano só quando não é o deste ano).
const dataBr = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(localAgora(), { day: '2-digit', month: '2-digit', ...(iso.slice(0, 4) === diaLocal().slice(0, 4) ? {} : { year: 'numeric' }) }) : '?');
const horaLocal = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const horaTxt = (e) => {
  if (!e?.hora) return '';
  const [h, m] = e.hora.split(':');
  return t(' às {hora}', { hora: `${e.aprox ? '~' : ''}${Number(h)}h${m === '00' ? '' : m}` });
};

async function tmdb(token, caminho) {
  // A "API Key" curta vai na URL; o token longo, no cabeçalho.
  const curta = /^[0-9a-f]{32}$/i.test(token);
  const url = `${API}${caminho}${caminho.includes('?') ? '&' : '?'}language=${localAgora()}${curta ? `&api_key=${token}` : ''}`;
  const r = await fetch(url, { headers: { ...(curta ? {} : { Authorization: `Bearer ${token}` }), Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  if (r.status === 401) throw new Error(t('o TMDB recusou o token (confira em Meu perfil)'));
  if (!r.ok) throw new Error(t('o TMDB respondeu {status}', { status: r.status }));
  return r.json();
}

const episodio = (e) => (e?.air_date ? { data: e.air_date, temporada: e.season_number, episodio: e.episode_number, titulo: e.name || null } : null);

// O que importa de uma série para comparar e mostrar.
export function retrato(item) {
  const temporadas = (item.seasons ?? []).filter((s) => s.season_number > 0); // a 0 é a de especiais
  return {
    nome: item.name,
    status: item.status, // Returning Series, Ended, Canceled, In Production, Planned
    poster: item.poster_path ?? null,
    sinopse: item.overview || null,
    linkTmdb: item['watch/providers']?.results?.BR?.link ?? null,
    ano: (item.first_air_date ?? '').slice(0, 4) || null,
    onde: (item['watch/providers']?.results?.BR?.flatrate ?? []).map((p) => p.provider_name),
    temporadas: temporadas.length,
    temps: temporadas.map((s) => ({ numero: s.season_number, data: s.air_date || null, episodios: s.episode_count || null })),
    proximo: episodio(item.next_episode_to_air),
    ultimo: episodio(item.last_episode_to_air),
    em: Date.now(),
  };
}

// O contexto da série: exibindo | estreia | confirmada | producao | aguardando | cancelada | terminou.
export function contexto(e, hoje = diaLocal()) {
  const temps = e.temps ?? [];
  const n = e.temporadas ?? temps.length;
  const plural = (k) => (k === 1 ? t('1 temporada') : t('{k} temporadas', { k }));
  if (e.status === 'Canceled') return { tipo: 'cancelada', texto: t('Cancelada após {temporadas}', { temporadas: plural(n) }) };
  if (e.status === 'Ended') return { tipo: 'terminou', texto: t('Terminou · {temporadas}', { temporadas: plural(n) }) };
  const p = e.proximo;
  if (p) {
    if (p.episodio === 1) return { tipo: 'estreia', texto: t('Temporada {temporada} estreia em {data}', { temporada: p.temporada, data: dataBr(p.data) }) };
    const total = temps.find((s) => s.numero === p.temporada)?.episodios;
    const final = total && p.episodio === total;
    return { tipo: 'exibindo', texto: final ? t('Temporada {temporada}: vem o final da temporada', { temporada: p.temporada }) : total ? t('Temporada {temporada} em exibição · episódio {episodio} de {total}', { temporada: p.temporada, episodio: p.episodio, total }) : t('Temporada {temporada} em exibição · episódio {episodio}', { temporada: p.temporada, episodio: p.episodio }) };
  }
  const ultima = e.ultimo?.temporada ?? 0;
  const futura = temps.filter((s) => s.numero > ultima).sort((a, b) => a.numero - b.numero)[0];
  if (futura) {
    if (futura.data && futura.data >= hoje) return { tipo: 'estreia', texto: t('Temporada {numero} estreia em {data}', { numero: futura.numero, data: dataBr(futura.data) }) };
    return { tipo: 'confirmada', texto: t('Temporada {numero} confirmada, ainda sem data', { numero: futura.numero }) };
  }
  if (e.status === 'In Production') return { tipo: 'producao', texto: t('Temporada {numero} em produção', { numero: ultima + 1 }) };
  if (e.status === 'Planned') return { tipo: 'confirmada', texto: t('Anunciada, ainda sem data') };
  return { tipo: 'aguardando', texto: ultima ? t('Temporada {ultima} terminou · aguardando renovação', { ultima }) : t('Aguardando notícias') };
}

// Novidades entre a leitura anterior e a nova (só estreia de temporada e renovação).
export function comparar(antes, agora) {
  if (!antes) return []; // primeira leitura: só guarda
  const p = agora.proximo;
  if (p && p.episodio === 1 && (antes.proximo?.temporada !== p.temporada || antes.proximo?.data !== p.data)) return [t('{nome}: temporada {temporada} estreia em {data}{hora}', { nome: agora.nome, temporada: p.temporada, data: dataBr(p.data), hora: horaTxt(p) })];
  if (agora.temporadas > antes.temporadas) return [p ? t('{nome} renovada: vem a temporada {temporada} ({data})', { nome: agora.nome, temporada: agora.temporadas, data: dataBr(p.data) }) : t('{nome} renovada: vem a temporada {temporada}, ainda sem data', { nome: agora.nome, temporada: agora.temporadas })];
  return [];
}

// A hora dos episódios: do TVmaze (achado pelo IMDb ou TVDB que o TMDB dá), convertida para a hora daqui (o que pode
// mudar o dia); senão, a hora de costume do streaming, aproximada.
async function comHora(r, id, ext, tvmazeIds) {
  try {
    const tvmaze = async (caminho) => {
      const res = await fetch(`https://api.tvmaze.com${caminho}`, { signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(t('TVmaze {status}', { status: res.status }));
      return res.json();
    };
    if (tvmazeIds[id] === undefined) {
      let achado = null;
      for (const q of [ext?.imdb_id && `imdb=${ext.imdb_id}`, ext?.tvdb_id && `thetvdb=${ext.tvdb_id}`].filter(Boolean)) {
        achado = await tvmaze(`/lookup/shows?${q}`);
        if (achado) break;
      }
      tvmazeIds[id] = achado?.id ?? null; // null: o TVmaze não conhece (não procura de novo)
    }
    if (tvmazeIds[id]) {
      const s = await tvmaze(`/shows/${tvmazeIds[id]}?embed[]=nextepisode&embed[]=previousepisode`);
      for (const [chave, e] of [['proximo', s?._embedded?.nextepisode], ['ultimo', s?._embedded?.previousepisode]]) {
        const x = r[chave];
        if (!x || !e?.airtime || !e.airstamp || e.season !== x.temporada || e.number !== x.episodio) continue;
        const d = new Date(e.airstamp);
        Object.assign(x, { data: diaLocal(d), hora: horaLocal(d), aprox: false });
      }
    }
  } catch {} // sem TVmaze agora: fica a hora de costume
  const costume = COSTUME_UTC.find(([re]) => (r.onde ?? []).some((n) => re.test(n)))?.[1];
  for (const chave of ['proximo', 'ultimo']) {
    const x = r[chave];
    if (!x || x.hora || costume == null) continue;
    const [a, m, d] = x.data.split('-').map(Number);
    const quando = new Date(Date.UTC(a, m - 1, d, costume));
    Object.assign(x, { data: diaLocal(quando), hora: horaLocal(quando), aprox: true });
  }
}

const ondeLimpo = (onde) => (onde ?? []).filter((n) => !/channel/i.test(n)).slice(0, 3); // "X Amazon Channel" repete X
// Onde assistir uma série já lançada: um link por serviço, ou o TMDB.
export function links(e) {
  if (!e.ultimo) return [];
  const q = encodeURIComponent(e.nome);
  const lista = ondeLimpo(e.onde)
    .map((nome) => {
      const b = BUSCA.find(([re]) => re.test(nome));
      return b ? { nome, url: b[1](q) } : e.linkTmdb ? { nome, url: e.linkTmdb } : null;
    })
    .filter(Boolean)
    .filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i);
  return lista.length ? lista : e.linkTmdb ? [{ nome: 'Onde assistir (TMDB)', url: e.linkTmdb }] : [];
}

// ---------- A lista de cada morador ----------
// guardar: { ler(): dados | null, gravar(dados) } (na casa); dados: { series: [{id, nome}], estado, novidades, tvmaze, cartaz, cartazEm }
const vazio = () => ({ series: [], estado: {}, novidades: [], tvmaze: {}, cartaz: [], cartazEm: 0 });

async function lerCartaz(token) {
  const filmes = [];
  for (let pagina = 1; pagina <= CARTAZ_PAGINAS; pagina++) {
    const r = await tmdb(token, `/movie/now_playing?region=BR&page=${pagina}`);
    filmes.push(...(r.results ?? []));
    if (pagina >= (r.total_pages ?? 1)) break;
  }
  return filmes
    .filter((f, i, a) => f.poster_path && a.findIndex((g) => g.id === f.id) === i)
    .sort((a, b) => b.popularity - a.popularity)
    .map((f) => ({ id: f.id, titulo: f.title, poster: f.poster_path, estreia: f.release_date || null, nota: f.vote_count >= 20 ? Math.round(f.vote_average * 10) / 10 : null, sinopse: f.overview || null }));
}

async function lerUma(token, d, id) {
  const item = await tmdb(token, `/tv/${id}?append_to_response=watch/providers,external_ids`);
  const agora = retrato(item);
  await comHora(agora, id, item.external_ids, d.tvmaze);
  for (const texto of comparar(d.estado[id], agora)) d.novidades.unshift({ id, nome: agora.nome, texto, em: Date.now() });
  d.novidades = d.novidades.slice(0, NOVIDADES_MAX);
  d.estado[id] = agora;
}

// Lê do TMDB o que passou de 6 h (ou tudo, com forcar). Falhando, fica o que já estava, com o erro.
export async function atualizar(token, d, { forcar = false } = {}) {
  d = { ...vazio(), ...d };
  let erro = null;
  try {
    if (forcar || Date.now() - (d.cartazEm || 0) > RENOVA_MS) {
      d.cartaz = await lerCartaz(token);
      d.cartazEm = Date.now();
    }
    for (const s of d.series) if (forcar || !d.estado[s.id] || Date.now() - d.estado[s.id].em > RENOVA_MS) await lerUma(token, d, s.id);
  } catch (e) {
    erro = e.name === 'TimeoutError' ? t('o TMDB não respondeu a tempo') : String(e.message || e).replace(/api_key=\w+/g, '');
  }
  return { dados: d, erro };
}

// Os episódios que saem hoje (o próximo marcado para hoje ou o último, se saiu hoje).
export function deHoje(d, hoje = diaLocal()) {
  const lista = [];
  for (const s of d.series) {
    const e = d.estado[s.id];
    const x = e && (e.proximo?.data === hoje ? e.proximo : e.ultimo?.data === hoje ? e.ultimo : null);
    if (x) lista.push({ id: s.id, nome: e.nome, ...x });
  }
  return lista;
}

// O que vai para a tela.
export function paraTela(d, erro) {
  return {
    erro,
    hoje: deHoje(d),
    series: d.series.map((s) => {
      const e = d.estado[s.id] ?? { nome: s.nome };
      return { id: s.id, ...e, onde: ondeLimpo(e.onde), links: links(e), contexto: e.status ? contexto(e) : null };
    }),
    novidades: d.novidades.filter((n) => Date.now() - n.em < 30 * 86_400_000),
    cartaz: d.cartaz ?? [],
  };
}

// Procurar uma série pelo nome (para escolher na tela).
export async function procurar(token, nome) {
  const r = await tmdb(token, `/search/tv?query=${encodeURIComponent(String(nome || '').trim())}`);
  return (r.results ?? []).slice(0, 8).map((item) => ({ id: item.id, nome: item.name, ano: (item.first_air_date ?? '').slice(0, 4) || null, poster: item.poster_path ?? null, sinopse: item.overview || null }));
}

export const comSerie = (d, s) => {
  d = { ...vazio(), ...d };
  const id = Number(s?.id);
  if (!Number.isInteger(id) || id <= 0) throw new Error(t('Série desconhecida.'));
  if (d.series.some((x) => x.id === id)) throw new Error(s.nome ? t('{nome} já está na lista.', { nome: s.nome }) : t('Essa série já está na lista.'));
  return { ...d, series: [...d.series, { id, nome: String(s.nome || '').slice(0, 120) }] };
};
export const semSerie = (d, id) => {
  d = { ...vazio(), ...d };
  const n = Number(id);
  const estado = { ...d.estado };
  delete estado[n];
  return { ...d, series: d.series.filter((x) => x.id !== n), estado, novidades: d.novidades.filter((x) => x.id !== n) };
};
export const arquivoDe = (moradorId) => `series/${String(moradorId).replace(/[^a-z0-9]/gi, '')}.json`;
