// Lazer (era Séries e filmes), trazida da tela do mordomo: à esquerda as visões (Séries e Cinema), como na Agenda.
// Séries: as que a pessoa acompanha (pôster, o contexto, o próximo episódio e onde assistir), os episódios de hoje e
// as novidades; acompanhar uma nova é procurar pelo nome e escolher (TMDB, com o token de cada um, em Meu perfil).
// Cinema: os filmes com sessão perto de casa (Ingresso.com, sem chave), dia a dia; clicar no filme mostra os horários
// de cada cinema, e clicar no horário abre o checkout do Ingresso no navegador. Sem sessões por perto (fora do Brasil,
// ou o Ingresso fora do ar), os filmes em cartaz no Brasil pelo TMDB.
// Eventos: os das próximas 2 semanas na cidade de quem usa (Sympla, sem chave), por dia,
// com filtro de categoria. Streamings: os logos, que abrem o site; os que a pessoa assina vêm primeiro e ficam em
// destaque no "onde assistir" das séries; no celular, só os da pessoa.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Carregando, Dialogo, Tela, Topo, LinkDoPerfil } from '../comum';
import { chamar, limparErro, NO_CELULAR, type Resposta } from '../solar';
import { STREAMINGS, streamingDoTmdb, type Streaming } from './streamings';
import { t, LOCAL, diasDaSemana } from '../idioma';

const DIA_MS = 86_400_000;
const SEMANA = diasDaSemana('short');

interface Episodio {
  data: string;
  temporada: number;
  episodio: number;
  titulo: string | null;
  hora?: string;
  aprox?: boolean;
}
interface Serie {
  id: number;
  nome: string;
  status?: string;
  poster?: string | null;
  sinopse?: string | null;
  ano?: string | null;
  onde?: string[];
  proximo?: Episodio | null;
  ultimo?: Episodio | null;
  links?: { nome: string; url: string }[];
  contexto?: { tipo: string; texto: string } | null;
}
interface Filme {
  id: number;
  titulo: string;
  poster: string;
  estreia: string | null;
  nota: number | null;
  sinopse: string | null;
}
interface Dados {
  rede?: boolean;
  semToken?: boolean;
  erro?: string | null;
  hoje?: (Episodio & { id: number; nome: string })[];
  series?: Serie[];
  novidades?: { id: number; nome: string; texto: string; em: number }[];
  cartaz?: Filme[];
}
interface Achada {
  id: number;
  nome: string;
  ano: string | null;
  poster: string | null;
  sinopse: string | null;
}

const poster = (caminho: string, largura: 92 | 154 | 342 | 780 = 154) => `https://image.tmdb.org/t/p/w${largura}${caminho}`;
const tmdbSerie = (id: number) => `https://www.themoviedb.org/tv/${id}?language=pt-BR`;
const tmdbFilme = (id: number) => `https://www.themoviedb.org/movie/${id}?language=pt-BR`;
const abrirFora = (url: string) => chamar('abrir:externo', url);

// No celular, o streaming abre no computador em que a pessoa está mexendo (o main confere quem e se está em uso);
// sem computador assim, abre no próprio celular. O recado diz onde abriu.
function useAbrirStreaming() {
  const [recado, setRecado] = useState('');
  useEffect(() => {
    if (!recado) return;
    const relogio = setTimeout(() => setRecado(''), 4000);
    return () => clearTimeout(relogio);
  }, [recado]);
  const abrir = useCallback(async (url: string, nome: string) => {
    if (!NO_CELULAR) return void abrirFora(url);
    const r = await chamar<{ ok: boolean; abriu?: boolean }>('abrir:no-computador', url).catch(() => null);
    if (r?.abriu) setRecado(t('{nome} abriu no computador.', { nome }));
    else abrirFora(url);
  }, []);
  const aviso = recado ? <div className="recado-flutuante" role="status">{recado}</div> : null;
  return [abrir, aviso] as const;
}
const codigo = (e: Episodio) => `T${e.temporada}E${e.episodio}`;
const horaEp = (e: Episodio) => {
  if (!e.hora) return '';
  const [h, m] = e.hora.split(':');
  return `${e.aprox ? '~' : ''}${Number(h)}h${m === '00' ? '' : m}`;
};
function diasAte(iso: string) {
  const [a, m, d] = iso.split('-').map(Number);
  const hoje = new Date();
  return Math.round((new Date(a, m - 1, d).getTime() - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime()) / DIA_MS);
}
// "hoje", "amanhã", "qui, 25/12 · em 8 dias", "12/03/2027".
function quando(iso: string) {
  const n = diasAte(iso);
  const [a, m, d] = iso.split('-');
  if (n === 0) return 'hoje';
  if (n === 1) return t('amanhã');
  const data = `${d}/${m}${a === String(new Date().getFullYear()) ? '' : `/${a}`}`;
  if (n < 0) return data;
  const dia = SEMANA[new Date(+a, +m - 1, +d).getDay()];
  return n <= 30 ? t('{dia}, {data} · em {n} dias', { dia, data, n }) : `${dia}, ${data}`;
}
// O próximo episódio ("T1E9 · hoje às ~23h").
function situacao(e: Serie) {
  if (!e.proximo) return null;
  const h = horaEp(e.proximo);
  return { texto: `${codigo(e.proximo)} · ${quando(e.proximo.data)}${h ? t(' às {h}', { h }) : ''}`, perto: diasAte(e.proximo.data) <= 1 };
}
// Próximas datas primeiro; sem data, depois; terminadas e canceladas no fim.
const ordem = (e: Serie) => (e.proximo ? e.proximo.data : e.status === 'Ended' || e.status === 'Canceled' ? '9999-99-99' : '9999-00-00');

type Visao = 'series' | 'cinema' | 'eventos' | 'streamings';
const VISOES: [Visao, string][] = [['series', t('Séries')], ['cinema', t('Cinema')], ['eventos', t('Eventos')], ['streamings', t('Streamings')]];

// Os streamings que a pessoa assina: no moradores.json da casa.
interface Preferencias { streamings: string[]; rede?: boolean }
type RespPrefs = Resposta & Partial<Preferencias>;

interface Sessao {
  hora: string;
  tipos: string[];
  url: string | null;
}
interface FilmeLocal {
  id: string;
  titulo: string;
  poster: string | null;
  classificacao: string | null;
  duracao: number | null;
  cinemas: { id: string; sessoes: Sessao[] }[];
}
interface Cinema {
  foraDoBrasil?: boolean;
  cinemas?: { id: string; nome: string; km: number }[];
  dias?: { data: string; filmes: FilmeLocal[] }[];
  raioKm?: number;
  erro?: string | null;
}
// "Hoje", "Amanhã", "sáb 27".
function rotuloDia(iso: string) {
  const n = diasAte(iso);
  if (n === 0) return t('Hoje');
  if (n === 1) return t('Amanhã');
  const [a, m, d] = iso.split('-').map(Number);
  return `${SEMANA[new Date(a, m - 1, d).getDay()]} ${d}`;
}
const duracao = (min: number) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
// "Cinemark Shopping X - Cidade" vira "Cinemark Shopping X".
const nomeCinema = (nome?: string) => (nome ?? t('Cinema')).replace(/\s+-\s+[^-]+$/, '');

function Capa({ caminho, largura = 154 }: { caminho?: string | null; largura?: 92 | 154 | 342 | 780 }) {
  return caminho ? <img className="series-capa" src={poster(caminho, largura)} alt="" loading="lazy" /> : <span className="series-capa vazia" />;
}

// Acompanhar uma série: procurar pelo nome e escolher entre as achadas (com ano e pôster, para não errar).
function Acompanhar({ seguiu }: { seguiu: (d: Dados, msg: string) => void }) {
  const [texto, setTexto] = useState('');
  const [achadas, setAchadas] = useState<Achada[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState('');
  const procurar = async (e: FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setMsg('');
    const r: Resposta & { achadas?: Achada[] } = await chamar<Resposta & { achadas?: Achada[] }>('series:procurar', texto).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setOcupado(false);
    if (!r.ok) return setMsg(r.mensagem || '');
    setAchadas(r.achadas || []);
    if (!r.achadas?.length) setMsg(t('Nenhuma série com esse nome.'));
  };
  const seguir = async (a: Achada) => {
    setOcupado(true);
    const r = await chamar<Resposta & Dados>('series:seguir', { id: a.id, nome: a.nome }).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setOcupado(false);
    if (!r.ok) return setMsg(r.mensagem || '');
    setAchadas(null);
    setTexto('');
    seguiu(r as Dados, r.mensagem || '');
  };
  return (
    <section className="series-acompanhar">
      <form className="local-busca" onSubmit={procurar}>
        <input data-campo="serie-busca" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t('Acompanhar uma série: nome')} aria-label={t('Nome da série')} autoComplete="off" spellCheck={false} />
        <button type="submit" disabled={ocupado || texto.trim().length < 2}>{t('Procurar')}</button>
        {achadas && <button type="button" onClick={() => setAchadas(null)}>{t('Fechar')}</button>}
      </form>
      {msg && <p className="aviso">{msg}</p>}
      {achadas && achadas.length > 0 && (
        <ul className="series-achadas">
          {achadas.map((a) => (
            <li key={a.id}>
              <button disabled={ocupado} onClick={() => seguir(a)} title={a.sinopse || ''}>
                <Capa caminho={a.poster} largura={92} />
                <span><b>{a.nome}</b>{a.ano && <span className="apagado"> ({a.ano})</span>}<small>{t('Acompanhar')}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// "Netflix · Max": os que a pessoa assina em destaque e primeiro.
function Onde({ onde, assina }: { onde: string[]; assina: string[] }) {
  const tem = (n: string) => assina.includes(streamingDoTmdb(n) || '');
  const lista = [...onde].sort((a, b) => Number(tem(b)) - Number(tem(a)));
  return <span className="series-onde">{lista.map((n, i) => <span key={n}>{i > 0 && ' · '}<span className={tem(n) ? 'assinado' : undefined}>{n}</span></span>)}</span>;
}

function VisaoSeries({ d, mudou, assina }: { d: Dados; mudou: (d: Dados, msg?: string) => void; assina: string[] }) {
  const [aberta, setAberta] = useState<Serie | null>(null);
  const [largando, setLargando] = useState(false);
  const [abrirStreaming, recado] = useAbrirStreaming();
  const lista = [...(d.series || [])].sort((a, b) => ordem(a).localeCompare(ordem(b)));
  const largar = async (s: Serie) => {
    const r = await chamar<Resposta & Dados>('series:largar', s.id).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setAberta(null);
    setLargando(false);
    mudou(r.ok ? (r as Dados) : d, r.ok ? t('Parou de acompanhar {nome}.', { nome: s.nome }) : r.mensagem);
  };
  return (
    <>
      {recado}
      <Acompanhar seguiu={mudou} />
      {(d.hoje || []).length > 0 && (
        <section className="series-hoje">
          <h3>{t('Hoje')}</h3>
          {d.hoje!.map((x) => <p key={x.id}><b>{x.nome}</b> {codigo(x)}{horaEp(x) && t(' às {horaEp}', { horaEp: horaEp(x) })}{x.titulo && x.episodio !== 1 && <span className="apagado"> · "{x.titulo}"</span>}</p>)}
        </section>
      )}
      {!lista.length ? <p className="apagado">{t('Nenhuma série acompanhada ainda. Procure pelo nome acima.')}</p> : (
        <div className="series-lista">
          {lista.map((e) => {
            const sit = situacao(e);
            return (
              <button key={e.id} className="series-serie" onClick={() => setAberta(e)}>
                <Capa caminho={e.poster} largura={92} />
                <span className="series-info">
                  <b>{e.nome}</b>
                  {e.contexto && <span className={`series-contexto ${e.contexto.tipo}`}>{e.contexto.texto}</span>}
                  {sit && <span className={sit.perto ? 'series-perto' : 'apagado'}>{sit.texto}</span>}
                  {e.proximo?.titulo && e.proximo.episodio !== 1 && <span className="apagado">"{e.proximo.titulo}"</span>}
                  {(e.onde || []).length > 0 && <Onde onde={e.onde!} assina={assina} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {(d.novidades || []).length > 0 && (
        <section className="series-novidades">
          <h3>{t('Novidades')}</h3>
          {d.novidades!.slice(0, 6).map((n) => <p key={`${n.id}-${n.em}`}>{n.texto}</p>)}
        </section>
      )}
      {aberta && (
        <Dialogo id="serie-aberta" titulo={aberta.nome} largo fundo={aberta.poster ? poster(aberta.poster, 780) : null} fechar={() => (setAberta(null), setLargando(false))}>
          <div className="series-detalhe">
            <Capa caminho={aberta.poster} largura={342} />
            <div>
              <p>{[aberta.contexto?.texto, situacao(aberta)?.texto].filter(Boolean).join(' · ')}</p>
              {aberta.sinopse && <p className="apagado">{aberta.sinopse}</p>}
              <div className="series-botoes">
                {(aberta.links || []).map((l) => <button key={l.url} onClick={() => void abrirStreaming(l.url, l.nome)}>{t('Abrir: {nome}', { nome: l.nome })}</button>)}
                {!aberta.links?.length && <span className="apagado">{aberta.ultimo ? t('Sem streaming no Brasil por enquanto.') : t('Ainda não estreou.')}</span>}
                <button onClick={() => abrirFora(tmdbSerie(aberta.id))}>{t('Ver no TMDB')}</button>
              </div>
              {largando ? (
                <div className="agendas-confirmar">
                  <span>{t('Parar de acompanhar {nome}?', { nome: aberta.nome })}</span>
                  <button className="perigo" onClick={() => largar(aberta)}>{t('Parar')}</button>
                  <button onClick={() => setLargando(false)}>{t('Cancelar')}</button>
                </div>
              ) : <button className="series-largar" onClick={() => setLargando(true)}>{t('Parar de acompanhar')}</button>}
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

function VisaoCartaz({ filmes }: { filmes: Filme[] }) {
  const [aberto, setAberto] = useState<Filme | null>(null);
  if (!filmes.length) return <p className="apagado">{t('Sem a lista de filmes em cartaz agora.')}</p>;
  return (
    <>
      <p className="apagado">{t('Em cartaz nos cinemas do Brasil ({length}).', { length: filmes.length })}</p>
      <div className="series-cartaz">
        {[...filmes].sort((a, b) => a.titulo.localeCompare(b.titulo, LOCAL)).map((f) => (
          <button key={f.id} className="series-filme" onClick={() => setAberto(f)}>
            <Capa caminho={f.poster} />
            <b>{f.titulo}</b>
            {f.nota != null && <small className="apagado">{t('nota {n}', { n: f.nota.toLocaleString(LOCAL, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</small>}
          </button>
        ))}
      </div>
      {aberto && (
        <Dialogo id="filme-aberto" titulo={aberto.titulo} largo fundo={aberto.poster ? poster(aberto.poster, 780) : null} fechar={() => setAberto(null)}>
          <div className="series-detalhe">
            <Capa caminho={aberto.poster} largura={342} />
            <div>
              <p>{[aberto.estreia && t('Estreou em {data}', { data: new Date(aberto.estreia + 'T12:00').toLocaleDateString(LOCAL) }), aberto.nota != null && t('nota {nota}', { nota: aberto.nota.toLocaleString(LOCAL, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })].filter(Boolean).join(' · ')}</p>
              {aberto.sinopse && <p className="apagado">{aberto.sinopse}</p>}
              <div className="series-botoes"><button onClick={() => abrirFora(tmdbFilme(aberto.id))}>{t('Ver no TMDB')}</button></div>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

// rodada: sobe a cada "Atualizar" da lateral, que pede as sessões de novo ao Ingresso.
function VisaoCinema({ cartaz, temToken, rodada, terminou }: { cartaz: Filme[]; temToken: boolean; rodada: number; terminou: () => void }) {
  const [c, setC] = useState<(Resposta & Cinema) | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [aberto, setAberto] = useState<FilmeLocal | null>(null);
  const ler = (forcar = false) => chamar<Resposta & Cinema>('cinema:ler', { forcar }).then(setC, (e) => setC({ ok: false, mensagem: limparErro(e) }));
  useEffect(() => {
    const relogio = setInterval(() => ler(), 30 * 60e3);
    return () => clearInterval(relogio);
  }, []);
  useEffect(() => void ler(rodada > 0).finally(terminou), [rodada]);
  if (!c) return <Carregando />;

  const dias = (c.dias || []).filter((d) => diasAte(d.data) >= 0);
  const escolhido = dias.find((d) => d.data === dia) ?? dias[0];
  const nomes = new Map((c.cinemas || []).map((x) => [x.id, x]));
  // Hoje, só as sessões que ainda não começaram.
  const agora = new Date();
  const horaAgora = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  const filmes = (escolhido?.filmes || [])
    .map((f) => ({
      ...f,
      cinemas: f.cinemas
        .map((x) => ({ ...x, sessoes: diasAte(escolhido!.data) === 0 ? x.sessoes.filter((se) => se.hora > horaAgora) : x.sessoes }))
        .filter((x) => x.sessoes.length),
    }))
    .filter((f) => f.cinemas.length)
    .sort((a, b) => a.titulo.localeCompare(b.titulo, LOCAL));
  const raio = c.raioKm ?? 25;
  // A sinopse vem do Em cartaz do TMDB, quando o título bate (o Ingresso não manda).
  const simples = (texto: string) => texto.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const sinopse = (f: FilmeLocal) => cartaz.find((x) => simples(x.titulo) === simples(f.titulo))?.sinopse || null;

  // Sem sessões por perto: os filmes em cartaz no Brasil (TMDB), se a pessoa tem o token.
  if (!dias.length) {
    const porque = !c.ok ? t('Sessões de perto indisponíveis agora ({mensagem}).', { mensagem: c.mensagem })
      : c.foraDoBrasil ? t('As sessões de cinema são do Ingresso.com, só no Brasil.')
      : c.erro ? t('Sessões de perto indisponíveis agora ({erro}).', { erro: c.erro })
      : t('Nenhum cinema com sessão a até {raio} km.', { raio });
    return (
      <>
        <p className="apagado">{porque}</p>
        {temToken && <VisaoCartaz filmes={cartaz} />}
      </>
    );
  }

  return (
    <>
      <div className="cinema-dias" role="group" aria-label={t('Dia')}>
        {dias.map((d) => (
          <button key={d.data} className={`agenda-visao ${d.data === escolhido?.data ? 'ativo' : ''}`} aria-pressed={d.data === escolhido?.data} onClick={() => setDia(d.data)}>
            {rotuloDia(d.data)}
          </button>
        ))}
      </div>
      {c.erro && <p className="aviso">{t('A última leitura do Ingresso.com falhou: {erro}.', { erro: c.erro })}</p>}
      {!filmes.length ? <p className="apagado">{t('Nenhuma sessão que ainda não começou. Veja amanhã.')}</p> : (
        <div key={escolhido?.data} className="series-cartaz troca">
          {filmes.map((f) => {
            const n = f.cinemas.reduce((soma, x) => soma + x.sessoes.length, 0);
            return (
              <button key={f.id} className="series-filme" onClick={() => setAberto(f)}>
                {f.poster ? <img className="series-capa" src={f.poster} alt="" loading="lazy" /> : <span className="series-capa vazia" />}
                <b>{f.titulo}</b>
                <small className="apagado">{n} {n === 1 ? t('sessão') : t('sessões')} · {f.cinemas.length} {f.cinemas.length === 1 ? t('cinema') : t('cinemas')}</small>
              </button>
            );
          })}
        </div>
      )}
      <p className="apagado cinema-fonte">{t('Sessões do Ingresso.com nos cinemas a até {raio} km (o seu local em Meu perfil, ou o da casa).', { raio })}</p>
      {aberto && (
        <Dialogo id="cinema-filme" titulo={aberto.titulo} largo fundo={aberto.poster} fechar={() => setAberto(null)}>
          <div className="series-detalhe">
            {aberto.poster ? <img className="series-capa" src={aberto.poster} alt="" /> : <span className="series-capa vazia" />}
            <div className="cinema-horarios">
              <p className="apagado">{[rotuloDia(escolhido!.data), aberto.classificacao, aberto.duracao ? duracao(aberto.duracao) : null].filter(Boolean).join(' · ')}</p>
              {sinopse(aberto) && <p>{sinopse(aberto)}</p>}
              {aberto.cinemas.map((x) => {
                const cine = nomes.get(x.id);
                return (
                  <div key={x.id} className="cinema-cine">
                    <div className="cinema-cine-nome"><b>{nomeCinema(cine?.nome)}</b>{cine && <small className="apagado">{String(Math.round(cine.km))} km</small>}</div>
                    <div className="cinema-sessoes">
                      {x.sessoes.map((se, i) => (
                        <button key={`${se.hora}-${i}`} disabled={!se.url} title={se.url ? t('Comprar no Ingresso.com') : t('Sem venda pelo Ingresso.com')} onClick={() => se.url && abrirFora(se.url)}>
                          {se.hora}
                          {se.tipos.length > 0 && <small>{se.tipos.join(' ')}</small>}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <p className="apagado">{t('Clicar no horário abre a compra no navegador.')}</p>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

const guardada = (): Visao => {
  const v = localStorage.getItem('series.visao') || '';
  return v === 'cartaz' ? 'cinema' : VISOES.some(([x]) => x === v) ? (v as Visao) : 'series';
};

// Streamings: o logo abre o site no navegador; "Assino" marca os que a pessoa assina (vêm primeiro e em destaque).
// Streamings. No computador, todos: primeiro os da pessoa, depois os outros, cada grupo em ordem alfabética. No celular,
// só os da pessoa (com "Escolher os meus" para mudar). Cada um marca os seus; o logo abre o site.
function VisaoStreamings({ prefs, mudar }: { prefs: Preferencias | null; mudar: (m: Partial<Preferencias>) => Promise<RespPrefs> }) {
  const [erro, setErro] = useState('');
  const [escolhendo, setEscolhendo] = useState(false);
  const [abrirStreaming, recado] = useAbrirStreaming();
  // Os marcados mudam na hora (com a transição) e são salvos por trás; se falhar, voltam.
  const [meus, setMeus] = useState<string[] | null>(null);
  const maisNova = useRef<string[]>([]); // a lista do último clique, já antes de a tela redesenhar
  useEffect(() => {
    setMeus(prefs?.streamings ?? null);
    maisNova.current = prefs?.streamings ?? [];
  }, [prefs?.streamings]);
  if (!prefs || !meus) return <Carregando />;
  const alfabetica = (a: Streaming, b: Streaming) => a.nome.localeCompare(b.nome, LOCAL);
  const daPessoa = STREAMINGS.filter((s) => meus.includes(s.id)).sort(alfabetica);
  const outros = STREAMINGS.filter((s) => !meus.includes(s.id)).sort(alfabetica);
  const soOsMeus = NO_CELULAR && !escolhendo;
  // O cartão desliza até o lugar novo e os outros se acomodam (transição de vista do navegador; sem ela, ou com
  // "reduzir movimento" no sistema, só muda).
  const mostrar = (lista: string[]) => {
    maisNova.current = lista;
    const vt = (document as Document & { startViewTransition?: (f: () => void) => unknown }).startViewTransition;
    if (!vt || matchMedia('(prefers-reduced-motion: reduce)').matches) return setMeus(lista);
    vt.call(document, () => flushSync(() => setMeus(lista)));
  };
  const trocar = async (id: string) => {
    const antes = maisNova.current;
    const novo = antes.includes(id) ? antes.filter((x) => x !== id) : [...antes, id];
    mostrar(novo);
    const r = await mudar({ streamings: novo });
    if (!r.ok) mostrar(antes);
    setErro(r.ok ? '' : r.mensagem || t('Não deu para salvar.'));
  };
  const cartao = (s: Streaming) => {
    const sim = meus.includes(s.id);
    return (
      <div key={s.id} className={`streaming ${sim ? 'assinado' : ''}`} style={{ viewTransitionName: `streaming-${s.id}` }}>
        <button className="streaming-abrir" title={t('Abrir {nome}', { nome: s.nome })} onClick={() => void abrirStreaming(s.url, s.nome)}>
          <img className={[s.largo && 'largo', s.branco && 'branco'].filter(Boolean).join(' ') || undefined} src={s.logo} alt="" />
          <span>{s.nome}</span>
        </button>
        {!soOsMeus && <button className="streaming-assino" aria-pressed={sim} disabled={prefs.rede} onClick={() => trocar(s.id)}>{sim ? t('Assino') : t('Não assino')}</button>}
      </div>
    );
  };
  return (
    <>
      <p className="apagado">
        {soOsMeus ? (daPessoa.length ? t('Os seus streamings.') : t('Você ainda não marcou nenhum streaming.'))
          : prefs.rede ? t('Os que você assina se marcam no Solar que cuida da casa.')
          : t('Marque os que você assina: eles vêm primeiro aqui, aparecem no seu celular e ficam em destaque no onde assistir das séries.')}
      </p>
      {erro && <p className="erro">{erro}</p>}
      {daPessoa.length > 0 && <div className="streamings">{daPessoa.map(cartao)}</div>}
      {!soOsMeus && outros.length > 0 && (
        <>
          {daPessoa.length > 0 && <h3 className="streamings-outros" style={{ viewTransitionName: 'streamings-outros' }}>{t('Outros')}</h3>}
          <div className="streamings">{outros.map(cartao)}</div>
        </>
      )}
      {NO_CELULAR && !prefs.rede && <button className="link" onClick={() => setEscolhendo(!escolhendo)}>{escolhendo ? t('Pronto') : t('Escolher os meus')}</button>}
      {recado}
    </>
  );
}

interface Evento {
  id: string;
  titulo: string;
  url: string | null;
  imagem: string | null;
  lugar: string;
  cidade: string;
  km: number | null;
  inicio: number;
  fim: number | null;
  gratis: boolean;
  esgotado: boolean;
  preco: number | null;
  categorias: string[];
}
type Eventos = Resposta & { cidades?: { nome: string; km: number | null }[]; eventos?: Evento[]; categorias?: Record<string, string>; dias?: number; raio?: number; lendo?: boolean; erro?: string | null; foraDoBrasil?: boolean; em?: number | null };
const isoDe = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const horaDe = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() || d.getMinutes() ? d.toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' }) : null; // meia-noite: o dia todo
};
function precoEvento(e: Pick<Evento, 'esgotado' | 'gratis' | 'preco'>) {
  if (e.esgotado) return t('Esgotado');
  if (e.gratis) return t('Grátis');
  if (e.preco == null) return null;
  return t('a partir de {preco}', { preco: e.preco.toLocaleString(LOCAL, { style: 'currency', currency: 'BRL', minimumFractionDigits: e.preco % 1 ? 2 : 0 }) });
}

// Eventos: por dia, os em andamento no topo; a categoria escolhida fica guardada neste computador.
function VisaoEventos({ rodada, terminou }: { rodada: number; terminou: () => void }) {
  const [d, setD] = useState<Eventos | null>(null);
  const [categoria, setCategoria] = useState(() => localStorage.getItem('eventos.categoria') || '');
  const ler = (forcar = false) => chamar<Eventos>('eventos:ler', { forcar }).then(setD, (e) => setD({ ok: false, mensagem: limparErro(e) }));
  useEffect(() => void ler(rodada > 0), [rodada]);
  useEffect(() => {
    if (d && !d.lendo) terminou();
  }, [d]);
  // Lendo: pergunta de novo a cada 20 s até chegar; depois, a cada 30 min.
  useEffect(() => {
    const relogio = setTimeout(() => ler(), d?.lendo ? 20e3 : 30 * 60e3);
    return () => clearTimeout(relogio);
  }, [d]);
  if (!d) return <Carregando />;
  if (!d.ok) return <p className="aviso">{d.mensagem}</p>;
  if (d.foraDoBrasil) return <p className="apagado">{t('Os eventos são do Sympla, só no Brasil.')}</p>;

  const agora = Date.now();
  const lista = d.eventos || [];
  const contagem = new Map<string, number>();
  for (const e of lista) for (const c of e.categorias) contagem.set(c, (contagem.get(c) || 0) + 1);
  const categorias = [...contagem.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const ativa = categoria && contagem.has(categoria) ? categoria : '';
  const filtrados = ativa ? lista.filter((e) => e.categorias.includes(ativa)) : lista;
  const andamento = filtrados.filter((e) => e.inicio <= agora);
  const porDia = new Map<string, Evento[]>();
  for (const e of filtrados.filter((x) => x.inicio > agora)) {
    const dia = isoDe(e.inicio);
    porDia.set(dia, [...(porDia.get(dia) || []), e]);
  }
  const escolherCategoria = (c: string) => (localStorage.setItem('eventos.categoria', c), setCategoria(c));
  const linha = (e: Evento, jaComecou: boolean) => {
    const hora = horaDe(e.inicio);
    const preco = precoEvento(e);
    return (
      <button key={e.id} className="evento" disabled={!e.url} title={e.url ? t('Abrir no Sympla') : undefined} onClick={() => e.url && chamar('abrir:externo', e.url)}>
        {e.imagem ? <img src={e.imagem} alt="" loading="lazy" /> : <span className="evento-sem-imagem" />}
        <span className="evento-info">
          <b>{e.titulo}</b>
          <span className="apagado">{[jaComecou ? (e.fim ? t('até {data}', { data: new Date(e.fim).toLocaleDateString(LOCAL, { day: 'numeric', month: 'short' }) }) : t('agora')) : hora, e.lugar, e.km != null && e.km >= 5 ? `${e.km} km` : null].filter(Boolean).join(' · ')}</span>
          {preco && <span className={e.esgotado ? 'aviso' : e.gratis ? 'ok' : 'apagado'}>{preco}</span>}
        </span>
      </button>
    );
  };
  // A primeira cidade é a do local; as outras são as maiores em volta, até o raio.
  const [daqui, ...emVolta] = d.cidades || [];
  const dias = d.dias || 14;
  return (
    <>
      <p className="apagado">
        {!daqui
          ? t('Próximos {dias} dias. Clique num evento para abrir no Sympla.', { dias })
          : emVolta.length
            ? t('Próximos {dias} dias até {raio} km de {cidade} (também {outras}). Clique num evento para abrir no Sympla.', { dias, raio: d.raio || 50, cidade: daqui.nome, outras: emVolta.map((c) => c.nome).join(', ') })
            : t('Próximos {dias} dias em {cidade}. Clique num evento para abrir no Sympla.', { dias, cidade: daqui.nome })}
      </p>
      {d.erro && <p className="aviso">{t('A última leitura do Sympla falhou: {erro}.', { erro: d.erro })}</p>}
      {categorias.length > 0 && (
        <div className="robo-comodos eventos-categorias" role="group" aria-label={t('Categoria')}>
          <button aria-pressed={!ativa} className={!ativa ? 'ativo' : ''} onClick={() => escolherCategoria('')}>{t('Todos ({length})', { length: lista.length })}</button>
          {categorias.map((c) => <button key={c} aria-pressed={ativa === c} className={ativa === c ? 'ativo' : ''} onClick={() => escolherCategoria(c)}>{d.categorias?.[c] || c} ({contagem.get(c)})</button>)}
        </div>
      )}
      {!lista.length && (d.lendo ? <Carregando texto={t('Lendo os eventos no Sympla. Isso leva alguns minutos na primeira vez.')} /> : <p className="apagado">{t('Nenhum evento nos próximos dias.')}</p>)}
      {andamento.length > 0 && (
        <section className="eventos-dia">
          <h3>{t('Acontecendo')}</h3>
          <div className="eventos">{andamento.map((e) => linha(e, true))}</div>
        </section>
      )}
      {[...porDia.entries()].map(([dia, evs]) => (
        <section key={dia} className="eventos-dia">
          <h3>{rotuloDia(dia)}</h3>
          <div className="eventos">{evs.map((e) => linha(e, false))}</div>
        </section>
      ))}
      <p className="apagado cinema-fonte">{d.em ? t('Eventos do Sympla, lidos às {hora}. A cidade vem do seu local em Meu perfil, ou do da casa.', { hora: new Date(d.em).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' }) }) : t('Eventos do Sympla. A cidade vem do seu local em Meu perfil, ou do da casa.')}</p>
    </>
  );
}

export default function PaginaSeries({ irPerfil }: { irPerfil?: () => void }) {
  const [d, setD] = useState<(Resposta & Dados) | null>(null);
  const [visao, setVisao] = useState<Visao>(guardada);
  const [msg, setMsg] = useState('');
  const [rodada, setRodada] = useState(0);
  // Atualizar não limpa a tela: o que já está nela fica, com o botão girando até a leitura nova chegar.
  const [atualizando, setAtualizando] = useState(false);
  const terminou = useCallback(() => setAtualizando(false), []);
  const ler = (forcar = false) => chamar<Resposta & Dados>('series:ler', { forcar }).then(setD, (e) => setD({ ok: false, mensagem: limparErro(e) }));
  const atualizar = () => {
    setAtualizando(true);
    if (visao === 'series') ler(true).finally(terminou);
    else setRodada((n) => n + 1);
  };
  useEffect(() => {
    ler();
    const relogio = setInterval(() => ler(), 30 * 60e3);
    return () => clearInterval(relogio);
  }, []);
  const [prefs, setPrefs] = useState<Preferencias | null>(null);
  useEffect(() => void chamar<RespPrefs>('perfil:preferencias').then((r) => r.ok && setPrefs({ streamings: r.streamings || [], rede: r.rede }), () => {}), []);
  // Cliques seguidos: só a resposta do último pedido vale (uma resposta atrasada traria a lista de antes de volta).
  const ultimoPedido = useRef(0);
  const mudarPrefs = async (mudar: Partial<Preferencias>) => {
    const n = ++ultimoPedido.current;
    const r = await chamar<RespPrefs>('perfil:preferencias', mudar).catch((e): RespPrefs => ({ ok: false, mensagem: limparErro(e) }));
    if (n !== ultimoPedido.current) return { ...r, ok: true }; // veio outro clique depois: a tela já mostra o dele
    if (r.ok) setPrefs((p) => ({ ...(p || { streamings: [] }), streamings: r.streamings || [] }));
    return r;
  };
  const escolher = (v: Visao) => (localStorage.setItem('series.visao', v), setVisao(v), setMsg(''), setAtualizando(false));
  const mudou = (nova: Dados, m?: string) => (setD((x) => ({ ...(x as Resposta), ...nova, ok: true })), setMsg(m || ''));

  return (
    <Tela id="series">
      <Topo><h2>{t('Lazer')}</h2></Topo>
      <div className="agenda-pagina">
        <nav className="agenda-lado" aria-label={t('Visões')}>
          {VISOES.map(([v, n]) => <button key={v} className={`agenda-visao ${visao === v ? 'ativo' : ''}`} aria-pressed={visao === v} onClick={() => escolher(v)}>{n}</button>)}
          {(visao === 'cinema' || visao === 'eventos' || (visao === 'series' && d?.ok && !d.semToken && !d.rede)) && <div className="agenda-lado-acoes"><button className="botao-atualizar" disabled={atualizando} aria-busy={atualizando} aria-label={atualizando ? t('Atualizando') : undefined} onClick={atualizar}>{atualizando ? <span className="giro" aria-hidden="true" /> : t('Atualizar')}</button></div>}
        </nav>
        <div key={visao} className="series-conteudo troca">
          {visao === 'streamings' ? <VisaoStreamings prefs={prefs} mudar={mudarPrefs} />
            : visao === 'eventos' ? <VisaoEventos rodada={rodada} terminou={terminou} />
            : visao === 'cinema' ? <VisaoCinema cartaz={d?.ok && !d.semToken && !d.rede ? d.cartaz || [] : []} temToken={Boolean(d?.ok && !d.semToken && !d.rede)} rodada={rodada} terminou={terminou} />
            : !d ? <Carregando />
            : !d.ok ? <p className="aviso">{d.mensagem}</p>
            : d.rede ? <p className="apagado">{t('As séries aparecem no Solar que cuida da casa.')}</p>
            : d.semToken ? <p className="apagado">{t('Para ver as séries e os filmes, coloque o token de leitura do TMDB (themoviedb.org, gratuito) em')}{' '}<LinkDoPerfil ir={irPerfil} />.</p>
            : (
              <>
                {msg && <p className="ok">{msg}</p>}
                {d.erro && <p className="aviso">{t('A última leitura do TMDB falhou: {erro}.', { erro: d.erro })}</p>}
                <VisaoSeries d={d} mudou={mudou} assina={prefs?.streamings || []} />
              </>
            )}
        </div>
      </div>
    </Tela>
  );
}
