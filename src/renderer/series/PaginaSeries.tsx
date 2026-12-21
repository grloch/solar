// Séries e filmes, trazida da tela do mordomo: à esquerda as visões (Séries e Cinema), como na Agenda.
// Séries: as que a pessoa acompanha (pôster, o contexto, o próximo episódio e onde assistir), os episódios de hoje e
// as novidades; acompanhar uma nova é procurar pelo nome e escolher (TMDB, com o token de cada um, em Meu perfil).
// Cinema: os filmes com sessão perto de casa (Ingresso.com, sem chave), dia a dia; clicar no filme mostra os horários
// de cada cinema, e clicar no horário abre o checkout do Ingresso no navegador. Sem sessões por perto (fora do Brasil,
// ou o Ingresso fora do ar), os filmes em cartaz no Brasil pelo TMDB. Do mordomo ficaram para depois os streamings
// tocando no notebook e os eventos.
import { useEffect, useState, type FormEvent } from 'react';
import { Carregando, Dialogo, Tela, Topo } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';

const DIA_MS = 86_400_000;
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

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
  if (n === 1) return 'amanhã';
  const data = `${d}/${m}${a === String(new Date().getFullYear()) ? '' : `/${a}`}`;
  if (n < 0) return data;
  const dia = SEMANA[new Date(+a, +m - 1, +d).getDay()];
  return n <= 30 ? `${dia}, ${data} · em ${n} dias` : `${dia}, ${data}`;
}
// O próximo episódio ("T1E9 · hoje às ~23h").
function situacao(e: Serie) {
  if (!e.proximo) return null;
  const h = horaEp(e.proximo);
  return { texto: `${codigo(e.proximo)} · ${quando(e.proximo.data)}${h ? ` às ${h}` : ''}`, perto: diasAte(e.proximo.data) <= 1 };
}
// Próximas datas primeiro; sem data, depois; terminadas e canceladas no fim.
const ordem = (e: Serie) => (e.proximo ? e.proximo.data : e.status === 'Ended' || e.status === 'Canceled' ? '9999-99-99' : '9999-00-00');

type Visao = 'series' | 'cinema';
const VISOES: [Visao, string][] = [['series', 'Séries'], ['cinema', 'Cinema']];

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
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  const [a, m, d] = iso.split('-').map(Number);
  return `${SEMANA[new Date(a, m - 1, d).getDay()]} ${d}`;
}
const duracao = (min: number) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
// "Cinemark Shopping X - Cidade" vira "Cinemark Shopping X".
const nomeCinema = (nome?: string) => (nome ?? 'Cinema').replace(/\s+-\s+[^-]+$/, '');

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
    if (!r.achadas?.length) setMsg('Nenhuma série com esse nome.');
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
        <input data-campo="serie-busca" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Acompanhar uma série: nome" aria-label="Nome da série" autoComplete="off" spellCheck={false} />
        <button type="submit" disabled={ocupado || texto.trim().length < 2}>Procurar</button>
        {achadas && <button type="button" onClick={() => setAchadas(null)}>Fechar</button>}
      </form>
      {msg && <p className="aviso">{msg}</p>}
      {achadas && achadas.length > 0 && (
        <ul className="series-achadas">
          {achadas.map((a) => (
            <li key={a.id}>
              <button disabled={ocupado} onClick={() => seguir(a)} title={a.sinopse || ''}>
                <Capa caminho={a.poster} largura={92} />
                <span><b>{a.nome}</b>{a.ano && <span className="apagado"> ({a.ano})</span>}<small>Acompanhar</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VisaoSeries({ d, mudou }: { d: Dados; mudou: (d: Dados, msg?: string) => void }) {
  const [aberta, setAberta] = useState<Serie | null>(null);
  const [largando, setLargando] = useState(false);
  const lista = [...(d.series || [])].sort((a, b) => ordem(a).localeCompare(ordem(b)));
  const largar = async (s: Serie) => {
    const r = await chamar<Resposta & Dados>('series:largar', s.id).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setAberta(null);
    setLargando(false);
    mudou(r.ok ? (r as Dados) : d, r.ok ? `Parou de acompanhar ${s.nome}.` : r.mensagem);
  };
  return (
    <>
      <Acompanhar seguiu={mudou} />
      {(d.hoje || []).length > 0 && (
        <section className="series-hoje">
          <h3>Hoje</h3>
          {d.hoje!.map((x) => <p key={x.id}><b>{x.nome}</b> {codigo(x)}{horaEp(x) && ` às ${horaEp(x)}`}{x.titulo && x.episodio !== 1 && <span className="apagado"> · "{x.titulo}"</span>}</p>)}
        </section>
      )}
      {!lista.length ? <p className="apagado">Nenhuma série acompanhada ainda. Procure pelo nome acima.</p> : (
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
                  {(e.onde || []).length > 0 && <span className="series-onde">{e.onde!.join(' · ')}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {(d.novidades || []).length > 0 && (
        <section className="series-novidades">
          <h3>Novidades</h3>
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
                {(aberta.links || []).map((l) => <button key={l.url} onClick={() => abrirFora(l.url)}>Abrir: {l.nome}</button>)}
                {!aberta.links?.length && <span className="apagado">{aberta.ultimo ? 'Sem streaming no Brasil por enquanto.' : 'Ainda não estreou.'}</span>}
                <button onClick={() => abrirFora(tmdbSerie(aberta.id))}>Ver no TMDB</button>
              </div>
              {largando ? (
                <div className="agendas-confirmar">
                  <span>Parar de acompanhar {aberta.nome}?</span>
                  <button className="perigo" onClick={() => largar(aberta)}>Parar</button>
                  <button onClick={() => setLargando(false)}>Cancelar</button>
                </div>
              ) : <button className="series-largar" onClick={() => setLargando(true)}>Parar de acompanhar</button>}
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

function VisaoCartaz({ filmes }: { filmes: Filme[] }) {
  const [aberto, setAberto] = useState<Filme | null>(null);
  if (!filmes.length) return <p className="apagado">Sem a lista de filmes em cartaz agora.</p>;
  return (
    <>
      <p className="apagado">Em cartaz nos cinemas do Brasil ({filmes.length}).</p>
      <div className="series-cartaz">
        {[...filmes].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR')).map((f) => (
          <button key={f.id} className="series-filme" onClick={() => setAberto(f)}>
            <Capa caminho={f.poster} />
            <b>{f.titulo}</b>
            {f.nota != null && <small className="apagado">nota {f.nota.toFixed(1).replace('.', ',')}</small>}
          </button>
        ))}
      </div>
      {aberto && (
        <Dialogo id="filme-aberto" titulo={aberto.titulo} largo fundo={aberto.poster ? poster(aberto.poster, 780) : null} fechar={() => setAberto(null)}>
          <div className="series-detalhe">
            <Capa caminho={aberto.poster} largura={342} />
            <div>
              <p>{[aberto.estreia && `Estreou em ${aberto.estreia.split('-').reverse().join('/')}`, aberto.nota != null && `nota ${aberto.nota.toFixed(1).replace('.', ',')}`].filter(Boolean).join(' · ')}</p>
              {aberto.sinopse && <p className="apagado">{aberto.sinopse}</p>}
              <div className="series-botoes"><button onClick={() => abrirFora(tmdbFilme(aberto.id))}>Ver no TMDB</button></div>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

// rodada: sobe a cada "Atualizar" da lateral, que pede as sessões de novo ao Ingresso.
function VisaoCinema({ cartaz, temToken, rodada }: { cartaz: Filme[]; temToken: boolean; rodada: number }) {
  const [c, setC] = useState<(Resposta & Cinema) | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [aberto, setAberto] = useState<FilmeLocal | null>(null);
  const ler = (forcar = false) => chamar<Resposta & Cinema>('cinema:ler', { forcar }).then(setC, (e) => setC({ ok: false, mensagem: limparErro(e) }));
  useEffect(() => {
    const t = setInterval(() => ler(), 30 * 60e3);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    setC(null);
    ler(rodada > 0);
  }, [rodada]);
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
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  const raio = c.raioKm ?? 25;
  // A sinopse vem do Em cartaz do TMDB, quando o título bate (o Ingresso não manda).
  const simples = (t: string) => t.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const sinopse = (f: FilmeLocal) => cartaz.find((x) => simples(x.titulo) === simples(f.titulo))?.sinopse || null;

  // Sem sessões por perto: os filmes em cartaz no Brasil (TMDB), se a pessoa tem o token.
  if (!dias.length) {
    const porque = !c.ok ? `Sessões de perto indisponíveis agora (${c.mensagem}).`
      : c.foraDoBrasil ? 'As sessões de cinema são do Ingresso.com, só no Brasil.'
      : c.erro ? `Sessões de perto indisponíveis agora (${c.erro}).`
      : `Nenhum cinema com sessão a até ${raio} km.`;
    return (
      <>
        <p className="apagado">{porque}</p>
        {temToken && <VisaoCartaz filmes={cartaz} />}
      </>
    );
  }

  return (
    <>
      <div className="cinema-dias" role="group" aria-label="Dia">
        {dias.map((d) => (
          <button key={d.data} className={`agenda-visao ${d.data === escolhido?.data ? 'ativo' : ''}`} aria-pressed={d.data === escolhido?.data} onClick={() => setDia(d.data)}>
            {rotuloDia(d.data)}
          </button>
        ))}
      </div>
      {c.erro && <p className="aviso">A última leitura do Ingresso.com falhou: {c.erro}.</p>}
      {!filmes.length ? <p className="apagado">Nenhuma sessão que ainda não começou. Veja amanhã.</p> : (
        <div key={escolhido?.data} className="series-cartaz troca">
          {filmes.map((f) => {
            const n = f.cinemas.reduce((t, x) => t + x.sessoes.length, 0);
            return (
              <button key={f.id} className="series-filme" onClick={() => setAberto(f)}>
                {f.poster ? <img className="series-capa" src={f.poster} alt="" loading="lazy" /> : <span className="series-capa vazia" />}
                <b>{f.titulo}</b>
                <small className="apagado">{n} {n === 1 ? 'sessão' : 'sessões'} · {f.cinemas.length} {f.cinemas.length === 1 ? 'cinema' : 'cinemas'}</small>
              </button>
            );
          })}
        </div>
      )}
      <p className="apagado cinema-fonte">Sessões do Ingresso.com nos cinemas a até {raio} km (o local do tempo em Meu perfil, ou o da casa).</p>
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
                        <button key={`${se.hora}-${i}`} disabled={!se.url} title={se.url ? 'Comprar no Ingresso.com' : 'Sem venda pelo Ingresso.com'} onClick={() => se.url && abrirFora(se.url)}>
                          {se.hora}
                          {se.tipos.length > 0 && <small>{se.tipos.join(' ')}</small>}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <p className="apagado">Clicar no horário abre a compra no navegador.</p>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

const guardada = (): Visao => (['cinema', 'cartaz'].includes(localStorage.getItem('series.visao') || '') ? 'cinema' : 'series');

export default function PaginaSeries({ irPerfil }: { irPerfil: () => void }) {
  const [d, setD] = useState<(Resposta & Dados) | null>(null);
  const [visao, setVisao] = useState<Visao>(guardada);
  const [msg, setMsg] = useState('');
  const [rodada, setRodada] = useState(0);
  const ler = (forcar = false) => chamar<Resposta & Dados>('series:ler', { forcar }).then(setD, (e) => setD({ ok: false, mensagem: limparErro(e) }));
  useEffect(() => {
    ler();
    const t = setInterval(() => ler(), 30 * 60e3);
    return () => clearInterval(t);
  }, []);
  const escolher = (v: Visao) => (localStorage.setItem('series.visao', v), setVisao(v), setMsg(''));
  const mudou = (nova: Dados, m?: string) => (setD((x) => ({ ...(x as Resposta), ...nova, ok: true })), setMsg(m || ''));

  return (
    <Tela id="series">
      <Topo><h2>Séries e filmes</h2></Topo>
      <div className="agenda-pagina">
        <nav className="agenda-lado" aria-label="Visões">
          {VISOES.map(([v, n]) => <button key={v} className={`agenda-visao ${visao === v ? 'ativo' : ''}`} aria-pressed={visao === v} onClick={() => escolher(v)}>{n}</button>)}
          {(visao === 'cinema' || (d?.ok && !d.semToken && !d.rede)) && <div className="agenda-lado-acoes"><button onClick={() => (visao === 'cinema' ? setRodada((n) => n + 1) : (setD(null), ler(true)))}>Atualizar</button></div>}
        </nav>
        <div key={visao} className="series-conteudo troca">
          {visao === 'cinema' ? <VisaoCinema cartaz={d?.ok && !d.semToken && !d.rede ? d.cartaz || [] : []} temToken={Boolean(d?.ok && !d.semToken && !d.rede)} rodada={rodada} />
            : !d ? <Carregando />
            : !d.ok ? <p className="aviso">{d.mensagem}</p>
            : d.rede ? <p className="apagado">Séries e filmes aparecem no Solar que cuida da casa.</p>
            : d.semToken ? <p className="apagado">Para ver as séries e os filmes, coloque o token de leitura do TMDB (themoviedb.org, gratuito) em <button className="link" onClick={irPerfil}>Meu perfil</button>.</p>
            : (
              <>
                {msg && <p className="ok">{msg}</p>}
                {d.erro && <p className="aviso">A última leitura do TMDB falhou: {d.erro}.</p>}
                <VisaoSeries d={d} mudou={mudou} />
              </>
            )}
        </div>
      </div>
    </Tela>
  );
}
