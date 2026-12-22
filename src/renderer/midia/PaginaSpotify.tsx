// Spotify (só no celular), como a tela do painel do mordomo: tela cheia em preto, o palco no alto (a capa grande e a
// música, ou a letra, com a capa desfocada por trás) e a barra de controle embaixo, como a do app ([a música] [controles
// e andamento] [letra, onde tocar, volume]); o ‹ de voltar na borda esquerda. A música é de quem está logado, com a letra
// (lrclib, acompanhando a música). A conta é de cada morador (Meu perfil,
// no computador); o Solar lê o Spotify a cada 2 s com a página aberta e conta o andamento entre uma leitura e outra.
// Tocando num computador, os gráficos do som (Visualizador.tsx) correm atrás da capa ou da letra: o equalizador escolhe
// o estilo (e, no painel, o protetor de tela com a música) e o disco mostra só os gráficos. Quem não quer desliga em
// Meu perfil, e aí nada disso aparece.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Carregando, Chave, Dialogo, Icone, Msg } from '../comum';
import { chamar, useMensagem, type Resposta } from '../solar';
import Visualizador, { ESTILOS, NOME_ESTILO, useSomEscolhido, type Estilo } from './Visualizador';
import { ehPainel } from './Parede';
import { t } from '../idioma';

export interface EstadoSpotify {
  rede?: boolean;
  semChave?: boolean;
  semConta?: boolean;
  conta?: string;
  ativo?: boolean;
  tocando?: boolean;
  musica?: string;
  artistas?: string;
  album?: string;
  capa?: string | null;
  capaPequena?: string | null;
  duracaoMs?: number;
  posicaoMs?: number;
  aleatorio?: boolean;
  repetir?: 'off' | 'context' | 'track';
  aparelho?: { id: string; nome: string; tipo: string; volume: number | null; podeVolume: boolean } | null;
}
type Lido = Resposta & EstadoSpotify;
interface Linha { t: number; texto: string }
interface Letra { linhas: Linha[]; sincronizada: boolean }
interface Aparelho { id: string; nome: string; tipo: string; ativo: boolean }

const LER_MS = 2000;
const ADIANTA_S = 0.4; // a letra adianta um pouco: a posição chega com atraso e é melhor ler antes de ouvir
const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// O andamento de agora: a posição lida e, tocando, o tempo desde a leitura (no relógio deste aparelho).
function useAndamento(e: EstadoSpotify | null, recebido: number) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    if (!e?.tocando) return;
    const relogio = setInterval(() => setAgora(Date.now()), 250);
    return () => clearInterval(relogio);
  }, [e?.tocando]);
  if (!e?.duracaoMs) return 0;
  return Math.min(e.duracaoMs, (e.posicaoMs || 0) + (e.tocando ? Math.max(0, agora - recebido) : 0));
}

// Barra que mexe na tela enquanto arrasta e só manda ao soltar (ou a cada tecla), para não pedir um comando por passo.
// Fina como a do app (4 px, o cheio em --cheio), com a área de toque alta em volta.
function Barra({ valor, max, passo, nome, mandar }: { valor: number; max: number; passo: number; nome: string; mandar: (v: number) => void }) {
  const [arrasto, setArrasto] = useState<number | null>(null);
  const soltar = () => {
    if (arrasto != null) mandar(arrasto);
    setArrasto(null);
  };
  const v = arrasto ?? valor;
  return (
    <input type="range" className="spotify-faixa" min={0} max={max} step={passo} value={v} aria-label={nome} style={{ '--cheio': `${max ? (100 * v) / max : 0}%` } as CSSProperties}
      onChange={(x) => setArrasto(Number(x.target.value))} onPointerUp={soltar} onTouchEnd={soltar} onKeyUp={soltar} onBlur={() => setArrasto(null)} />
  );
}

function LetraDaMusica({ e, pos, pular }: { e: EstadoSpotify; pos: number; pular: (ms: number) => void }) {
  const [letra, setLetra] = useState<Letra | null | 'buscando'>('buscando');
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    setLetra('buscando');
    chamar<Resposta & { letra?: Letra | null }>('spotify:letra', { musica: e.musica, artistas: e.artistas, album: e.album, duracaoS: (e.duracaoMs || 0) / 1000 })
      .then((r) => vivo && setLetra(r.letra || null))
      .catch(() => vivo && setLetra(null));
    return () => {
      vivo = false;
    };
  }, [e.musica, e.artistas, e.album, e.duracaoMs]);
  const linhas = letra && letra !== 'buscando' ? letra.linhas : [];
  const sinc = Boolean(letra && letra !== 'buscando' && letra.sincronizada);
  let atual = -1;
  if (sinc) for (let i = 0; i < linhas.length && linhas[i].t <= pos / 1000 + ADIANTA_S; i++) atual = i;
  useEffect(() => {
    const c = caixa.current;
    const el = c?.querySelector<HTMLElement>(`[data-i="${atual}"]`);
    if (el && c) c.scrollTo({ top: el.offsetTop - c.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [atual]);
  if (letra === 'buscando') return <p className="spotify-aviso">{t('Buscando a letra...')}</p>;
  if (!linhas.length) return <p className="spotify-aviso">{t('Sem letra para esta música.')}</p>;
  return (
    <div className="spotify-letra-caixa">
    <div className="spotify-letra" ref={caixa}>
      {linhas.map((l, i) =>
        sinc ? (
          // Tocar numa linha (letra sincronizada) leva a música até ela.
          <button key={i} data-i={i} className={i === atual ? 'atual' : i < atual ? 'passou' : ''} onClick={() => pular(Math.max(0, l.t * 1000 - 200))}>{l.texto || '...'}</button>
        ) : (
          <p key={i} data-i={i}>{l.texto || '\u00a0'}</p>
        ),
      )}
    </div>
    </div>
  );
}

function Aparelhos({ atual, fechar, escolher }: { atual: string | null; fechar: () => void; escolher: (id: string) => void }) {
  const [lista, setLista] = useState<Aparelho[] | null>(null);
  const [erro, setErro] = useState('');
  const ler = useCallback(() => {
    setLista(null);
    setErro('');
    chamar<Resposta & { aparelhos?: Aparelho[] }>('spotify:aparelhos').then((r) => (r.ok ? setLista(r.aparelhos || []) : (setErro(r.mensagem || ''), setLista([]))));
  }, []);
  useEffect(() => {
    ler();
  }, [ler]);
  return (
    <Dialogo id="spotify-aparelhos" titulo={t('Onde tocar')} fechar={fechar}>
      {!lista ? <Carregando /> : (
        <div className="spotify-aparelhos">
          {erro && <p className="erro">{erro}</p>}
          {!erro && !lista.length && <p className="sub">{t('Nenhum aparelho com o Spotify aberto agora. Abra o Spotify no aparelho e atualize.')}</p>}
          {lista.map((a) => (
            <button key={a.id} className={a.id === atual ? 'ativo' : ''} aria-pressed={a.id === atual} onClick={() => escolher(a.id)}>
              <Icone nome={a.tipo === 'Computer' ? 'notebook' : a.tipo === 'Smartphone' ? 'celular' : 'caixa'} />
              <span>{a.nome}</span>
            </button>
          ))}
          <button className="spotify-atualizar" onClick={ler}><Icone nome="recarregar" /><span>{t('Atualizar a lista (o celular só aparece com o app do Spotify aberto)')}</span></button>
        </div>
      )}
    </Dialogo>
  );
}

export default function PaginaSpotify({ irPerfil, voltar }: { irPerfil?: () => void; voltar: () => void }) {
  const [e, setE] = useState<Lido | null>(null);
  const [recebido, setRecebido] = useState(0);
  const [msg, avisar] = useMensagem();
  const [verLetra, setVerLetra] = useState(() => localStorage.getItem('spotify.letra') === '1');
  const [escolher, setEscolher] = useState(false);
  const [verVolume, setVerVolume] = useState(false);
  // Os gráficos do som: a escolha de cada morador (ligados, o estilo, o protetor); a capa fica neste aparelho.
  const { som, mudar: mudarSom } = useSomEscolhido();
  const graficos = Boolean(som?.graficosDoSom);
  const visual = som?.estiloDoSom || 'barras';
  const [verCapa, setVerCapa] = useState(() => localStorage.getItem('spotify.capa') !== '0');
  const [escolherVisual, setEscolherVisual] = useState(false);
  const ler = useCallback(async () => {
    const r = await chamar<Lido>('spotify:ler').catch((x) => ({ ok: false, mensagem: String(x) }) as Lido);
    setE(r);
    setRecebido(Date.now());
  }, []);
  useEffect(() => {
    ler();
    const relogio = setInterval(() => !document.hidden && ler(), LER_MS);
    return () => clearInterval(relogio);
  }, [ler]);
  // O volume fecha sozinho depois de 5 s sem mexer.
  useEffect(() => {
    if (!verVolume) return;
    const relogio = setTimeout(() => setVerVolume(false), 5000);
    return () => clearTimeout(relogio);
  }, [verVolume, e?.aparelho?.volume]);
  const pos = useAndamento(e, recebido);

  const pedir = async (acao: string, valor?: unknown) => {
    // A tela já mostra o que foi pedido; a próxima leitura confirma.
    if (e) {
      const ja: Partial<EstadoSpotify> =
        acao === 'tocar' ? { tocando: true } : acao === 'pausar' ? { tocando: false } : acao === 'aleatorio' ? { aleatorio: Boolean(valor) }
          : acao === 'repetir' ? { repetir: valor as EstadoSpotify['repetir'] } : acao === 'pular' ? { posicaoMs: Number(valor) }
            : acao === 'volume' && e.aparelho ? { aparelho: { ...e.aparelho, volume: Number(valor) } } : {};
      setE({ ...e, ...ja, posicaoMs: acao === 'pular' ? Number(valor) : pos });
      setRecebido(Date.now());
    }
    const r = await chamar('spotify:comando', acao, valor);
    if (!r.ok) avisar(r.mensagem, 'erro');
    else avisar();
    setTimeout(ler, 400);
  };
  const usarVisual = (v: Estilo) => {
    setEscolherVisual(false);
    void mudarSom({ estiloDoSom: v }).then((erro) => erro && avisar(erro, 'erro'));
  };
  const alternarCapa = () => setVerCapa((v) => (localStorage.setItem('spotify.capa', v ? '0' : '1'), !v));
  const alternarLetra = () => setVerLetra((v) => (localStorage.setItem('spotify.letra', v ? '0' : '1'), !v));

  let corpo;
  if (!e) corpo = <Carregando />;
  else if (!e.ok) corpo = <p className="erro">{e.mensagem}</p>;
  else if (e.rede) corpo = <p className="sub">{t('O Spotify aparece no celular ligado ao Solar que cuida da casa.')}</p>;
  else if (e.semConta)
    corpo = <div className="spotify-vazio"><p>{t('Ligue a sua conta do Spotify para ver e controlar a música por aqui.')}</p><p className="sub">{t('No Solar do computador, em Meu perfil, Spotify: um passo a passo guia tudo (uns 5 minutos, uma vez só).')}</p>{irPerfil && <button onClick={irPerfil}>{t('Abrir Meu perfil')}</button>}</div>;
  else {
    const parado = !e.ativo || !e.musica;
    const temLetra = !parado;
    const vol = e.aparelho?.podeVolume ? e.aparelho.volume : null;
    const repetir = e.repetir || 'off';
    const noComputador = graficos && e.aparelho?.tipo === 'Computer';
    const visualizando = Boolean(e.tocando) && noComputador;
    const comLetra = verLetra && temLetra;
    const soGrafico = visualizando && !verCapa && !comLetra;
    const naBarra = comLetra || soGrafico;
    corpo = (
      <div className={`spotify ${verLetra && temLetra ? 'com-letra' : ''}`}>
        <div className="spotify-palco">
          {e.capa && !parado && <img className="spotify-fundo" src={e.capa} alt="" />}
          {noComputador && <Visualizador ligado={visualizando} estilo={visual} forca={comLetra ? 'fraco' : soGrafico ? 'cheio' : 'normal'} />}
          {comLetra ? (
            <LetraDaMusica e={e} pos={pos} pular={(ms) => pedir('pular', Math.round(ms))} />
          ) : soGrafico ? null : (
            <div className="spotify-agora">
              <div className="spotify-capa">{e.capa && !parado ? <img src={e.capa} alt="" /> : <Icone nome="som" />}</div>
              <div className="spotify-info">
                <b>{parado ? t('Nada tocando') : e.musica}</b>
                <span>{parado ? t('Toque no play e escolha onde tocar.') : e.artistas}</span>
                {!parado && e.album && <small>{e.album}</small>}
              </div>
            </div>
          )}
        </div>
        <div className="spotify-barra">
          <div className="spotify-esq">
            {visualizando && !comLetra && (
              <button className={verCapa ? 'ligado' : ''} aria-pressed={verCapa} aria-label={t('Mostrar a capa')} onClick={alternarCapa}><Icone nome="disco" /></button>
            )}
            {naBarra && (
              <>
                {e.capaPequena && <img src={e.capaPequena} alt="" />}
                <span><b>{e.musica}</b><small>{e.artistas}</small></span>
              </>
            )}
          </div>
          <div className="spotify-centro">
            <div className="spotify-controles">
              <button className={e.aleatorio ? 'ligado' : ''} aria-pressed={Boolean(e.aleatorio)} aria-label={t('Aleatório')} onClick={() => pedir('aleatorio', !e.aleatorio)}><Icone nome="aleatorio" /></button>
              <button className="grande" aria-label={t('Anterior')} onClick={() => pedir('anterior')}><Icone nome="anterior" /></button>
              <button className="spotify-tocar" aria-label={e.tocando ? t('Pausar') : t('Tocar')} onClick={() => (!e.aparelho ? setEscolher(true) : pedir(e.tocando ? 'pausar' : 'tocar'))}><Icone nome={e.tocando ? 'pause' : 'play'} /></button>
              <button className="grande" aria-label={t('Próxima')} onClick={() => pedir('proxima')}><Icone nome="proxima" /></button>
              <button className={repetir !== 'off' ? 'ligado' : ''} aria-label={repetir === 'track' ? t('Repetindo esta música') : repetir === 'context' ? t('Repetindo') : t('Repetir')} onClick={() => pedir('repetir', repetir === 'off' ? 'context' : repetir === 'context' ? 'track' : 'off')}><Icone nome={repetir === 'track' ? 'repetirUma' : 'repetir'} /></button>
            </div>
            <div className="spotify-andamento" style={{ visibility: parado || !e.duracaoMs ? 'hidden' : 'visible' }}>
              <span>{mmss(pos)}</span>
              <Barra valor={pos} max={e.duracaoMs || 1} passo={1000} nome={t('Andamento da música')} mandar={(v) => pedir('pular', v)} />
              <span>{mmss(e.duracaoMs || 0)}</span>
            </div>
          </div>
          <div className="spotify-dir">
            {noComputador && (
              <button className="ligado" aria-label={t('Gráficos do som')} onClick={() => setEscolherVisual(true)}><Icone nome="equalizador" /></button>
            )}
            <button className={verLetra && temLetra ? 'ligado' : ''} aria-pressed={verLetra} disabled={!temLetra} aria-label={t('Letra')} onClick={alternarLetra}><Icone nome="letra" /></button>
            <button className={e.aparelho ? 'ligado' : ''} aria-label={e.aparelho ? t('Onde tocar: {nome}', { nome: e.aparelho.nome }) : t('Onde tocar')} onClick={() => setEscolher(true)}><Icone nome="aparelhos" /></button>
            {vol != null && (
              <div className="spotify-volume">
                <button className={verVolume ? 'ligado' : ''} aria-expanded={verVolume} aria-label={t('Volume')} onClick={() => setVerVolume((v) => !v)}><Icone nome={vol === 0 ? 'mudo' : vol < 50 ? 'volMenos' : 'volMais'} /></button>
                {verVolume && (
                  <div className="spotify-volume-barra">
                    <button aria-label={t('Baixar o volume')} onClick={() => pedir('volume', Math.max(0, vol - 10))}><Icone nome="volMenos" /></button>
                    <Barra valor={vol} max={100} passo={5} nome={t('Volume')} mandar={(v) => pedir('volume', v)} />
                    <button aria-label={t('Subir o volume')} onClick={() => pedir('volume', Math.min(100, vol + 10))}><Icone nome="volMais" /></button>
                    <span>{vol}%</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <Msg m={msg} />
        {escolherVisual && (
          <Dialogo id="spotify-visual" titulo={t('Gráficos do som')} fechar={() => setEscolherVisual(false)}>
            <div className="spotify-aparelhos spotify-estilos">
              {ESTILOS.map((v) => (
                <button key={v} className={v === visual ? 'ativo' : ''} aria-pressed={v === visual} onClick={() => usarVisual(v)}>
                  <Icone nome="equalizador" />
                  <span>{NOME_ESTILO[v]}</span>
                </button>
              ))}
            </div>
            {ehPainel() && (
              <label className="spotify-protetor">
                <span>{t('Protetor de tela com a música')}<small>{t('Parado, o painel fica só com os gráficos, a música e os próximos compromissos.')}</small></span>
                <Chave nome={t('Protetor de tela com a música')} ligada={Boolean(som?.somNoProtetor)} travada={Boolean(som?.rede)} mudar={(sim) => void mudarSom({ somNoProtetor: sim }).then((erro) => erro && avisar(erro, 'erro'))} />
              </label>
            )}
            <p className="sub spotify-estilos-nota">{t('Para desligar os gráficos: Meu perfil, Spotify, no Solar do computador.')}</p>
          </Dialogo>
        )}
        {escolher && (
          <Aparelhos
            atual={e.aparelho?.id || null}
            fechar={() => setEscolher(false)}
            escolher={(id) => {
              setEscolher(false);
              pedir('aparelho', id);
            }}
          />
        )}
      </div>
    );
  }
  return (
    <div className="spotify-tela" data-tela="spotify">
      {corpo}
      <button className="spotify-voltar" aria-label={t('Voltar')} onClick={voltar}><Icone nome="voltar" /></button>
    </div>
  );
}
