// Casa: o painel do mordomo no computador. Relógio, tempo e o que pede atenção; os aparelhos ficam em Dispositivos.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Carregando, Icone, Msg, Tela } from '../comum';
import { chamar, NO_CELULAR, type Resposta } from '../solar';
import { iconeDe, nomeDe } from '../tempo/condicoes';
import { useAtencao } from './atencao';
import { useCasa, type Previsao } from './loja';
import { inicioDoDia, maisDias, useAgenda, useAgora } from '../agenda/dados';
import { AvisosDaAgenda, BotaoAjuste, ListaAgenda, useJanelasDaAgenda } from '../agenda/Lista';
import { t, LOCAL } from '../idioma';
import { abrirEmail, type Emails } from '../hoje/PaginaHoje';

const horaMinuto = (d: Date) => d.toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });

export function Relogio({ nome }: { nome: string }) {
  const [hora, marcar] = useState(() => horaMinuto(new Date()));
  useEffect(() => {
    const relogio = setInterval(() => marcar(horaMinuto(new Date())), 1000);
    return () => clearInterval(relogio);
  }, []);
  const d = new Date();
  const h = d.getHours();
  const data = d.toLocaleDateString(LOCAL, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <div className="casa-hora">{hora}</div>
      <div className="casa-data">{data[0].toUpperCase() + data.slice(1)}</div>
      <div className="casa-ola">{h < 5 || h >= 18 ? t('Boa noite') : h < 12 ? t('Bom dia') : t('Boa tarde')}{nome && `, ${nome}`}</div>
    </>
  );
}

// O tempo de agora e das próximas horas; clicar abre a página do Tempo.
export function Tempo({ t: tempo, abrir }: { t: Previsao; abrir: () => void }) {
  const [ic, nome] = [iconeDe(tempo.condicao), nomeDe(tempo.condicao)];
  const horas = tempo.horas.filter((h) => new Date(h.quando).getTime() > Date.now());
  const chuva = horas.slice(0, 12).find((h) => h.chuva >= 0.5); // a partir de 0,5 mm na hora conta como chuva
  return (
    <button className="casa-tempo" onClick={abrir} title={t('Abrir o Tempo')} aria-label={t('Tempo: {nome}, {round} graus. Abrir o Tempo', { nome, round: Math.round(tempo.temperatura) })}>
      <div className="tempo-agora"><Icone nome={ic} /><span className="tempo-graus">{Number.isFinite(tempo.temperatura) && `${Math.round(tempo.temperatura)}°`}</span><span className="sub">{nome}{tempo.lugar && ` · ${tempo.lugar}`}</span></div>
      {chuva && <span className="aviso">{t('Chuva provável às {horaMinuto}', { horaMinuto: horaMinuto(new Date(chuva.quando)) })}</span>}
      <div className="tempo-horas">
        {horas.slice(0, 6).map((h) => <span key={h.quando}><small>{new Date(h.quando).getHours()}h</small><Icone nome={iconeDe(h.condicao)} />{Math.round(h.temperatura)}°</span>)}
      </div>
    </button>
  );
}

// Impressão em andamento, como no Início do mordomo: só aparece imprimindo, preparando ou pausada. O estado vem
// ao vivo da loja (o sensor de status); a peça, as camadas e o término, do impressora:ler enquanto houver impressão.
const IMPRIMINDO = ['running', 'prepare', 'pause'];
interface Impressao { vigia: string; nome: string; status: string; ativa: boolean; peca: string; progresso: number; fim: number | null; camada: number | null; camadas: number | null }
const hm = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });

function Impressoes({ irImpressora }: { irImpressora: (vigia: string) => void }) {
  const casa = useCasa();
  // Só o texto das que imprimem (id e estado), para não redesenhar a cada mudança de outro aparelho.
  const chave = useSyncExternalStore(casa.assinar, () => [...casa.itens.values()].filter((i) => i.dominio === 'impressora' && IMPRIMINDO.includes(i.estado)).map((i) => `${i.id}=${i.estado}`).sort().join(' '));
  const [dados, setDados] = useState<Impressao[]>([]);
  useEffect(() => {
    if (!chave) return setDados([]);
    let vivo = true;
    const ler = () => chamar<Resposta & { impressoras?: Impressao[] }>('impressora:ler').then((r) => vivo && r.ok && setDados(r.impressoras || [])).catch(() => {});
    ler();
    const relogio = setInterval(ler, 30e3);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, [chave]);
  const ativas = dados.filter((i) => i.ativa && chave.includes(i.vigia + '='));
  if (!ativas.length) return null;
  return (
    <div className="casa-impressoes">
      {ativas.map((i) => {
        const pausada = i.status === 'pause';
        const detalhe = [
          pausada ? 'pausada' : i.status === 'prepare' ? 'preparando' : null,
          i.fim && !pausada ? t('termina às {hm}', { hm: hm(i.fim) }) : null,
          i.camada != null && i.camadas ? t('camada {camada} de {camadas}', { camada: i.camada, camadas: i.camadas }) : null,
        ].filter(Boolean).join(' · ');
        return (
          <button key={i.vigia} className={`casa-impressao ${pausada ? 'pausada' : ''}`} onClick={() => irImpressora(i.vigia)} aria-label={t('{nome}: {peca}, {progresso}%. Abrir a impressora', { nome: i.nome, peca: i.peca || t('imprimindo'), progresso: i.progresso })}>
            <span className="casa-impressao-linha"><Icone nome="impressora" /><span>{i.peca || i.nome}</span><b>{i.progresso}%</b></span>
            <span className={`impressora-barra ${pausada ? 'pausada' : ''}`}><span style={{ width: `${i.progresso}%` }} /></span>
            {detalhe && <small>{detalhe}</small>}
          </button>
        );
      })}
    </div>
  );
}

// Os e-mails não lidos de quem usa (o Gmail ligado em Meu perfil), o que está na caixa de entrada: uma linha só, quando
// há algum, com quem mandou o mais novo. Clicar abre esse e-mail no Gmail. O painel da casa não vê (o e-mail é pessoal).
const EMAILS_MS = 2 * 60e3;
function EmailsDaCasa() {
  const [r, setR] = useState<Emails | null>(null);
  useEffect(() => {
    let vivo = true;
    const ler = (forcar = false) => void (!document.hidden && chamar<Emails>('gmail:ler', { forcar }).then((x) => vivo && setR(x), () => {}));
    ler();
    const relogio = setInterval(ler, EMAILS_MS);
    // quem abriu o e-mail no navegador e voltou vê a caixa como ficou, sem esperar a próxima volta
    const voltou = () => ler(true);
    window.addEventListener('focus', voltou);
    return () => {
      vivo = false;
      clearInterval(relogio);
      window.removeEventListener('focus', voltou);
    };
  }, []);
  if (!r?.ok || r.semConta || r.rede) return null;
  const n = r.naoLidos || 0;
  if (!n) return null;
  const novo = r.emails?.[0];
  const total = r.mais ? `${n}+` : n;
  return (
    <button className="casa-email" onClick={() => abrirEmail(r.email, novo?.id || '')} title={t('Abrir no Gmail')}>
      <Icone nome="email" />
      <span>{n === 1 ? t('1 e-mail não lido') : t('{n} e-mails não lidos', { n: total })}</span>
      {novo && <small>{novo.de}</small>}
    </button>
  );
}

function Agora({ irImpressora }: { irImpressora: (vigia: string) => void }) {
  const casa = useCasa();
  const atencao = useAtencao();
  return (
    <section className="casa-agora">
      <h3>{t('Agora na casa')}</h3>
      <div className="quem">{casa.moradores.map((m) => <span key={m.id} className={m.emCasa ? 'em-casa' : ''}>{m.nome} · {m.emCasa ? t('em casa') : t('fora')}</span>)}</div>
      <Impressoes irImpressora={irImpressora} />
      <EmailsDaCasa />
      {atencao.length ? (
        <ul>
          {atencao.map((a) => <li key={a.id} className="atencao"><Icone nome={a.icone} /><span>{a.texto}</span><small>{a.detalhe}</small></li>)}
        </ul>
      ) : <p className="sub">{t('Tudo em ordem.')}</p>}
    </section>
  );
}

// A agenda de quem está usando, nos próximos 3 dias (o resto do ajuste vale também para a página da Agenda).
export function AgendaDaCasa({ irAgenda, irPerfil }: { irAgenda: () => void; irPerfil?: () => void }) {
  const agora = useAgora();
  const hoje = inicioDoDia(agora);
  const { dados, erro } = useAgenda(hoje, maisDias(hoje, 22));
  const { janelas, ajustar, abrir } = useJanelasDaAgenda(dados, { semDias: true });
  return (
    <section className="casa-agenda">
      <div className="casa-agenda-topo">
        <h3><button className="casa-agenda-link" onClick={irAgenda} title={t('Abrir a agenda')}>{t('Agenda')}</button></h3>
        <BotaoAjuste abrir={ajustar} />
      </div>
      {!dados ? (erro ? <p className="sub">{erro}</p> : <p className="sub">{t('Lendo a agenda...')}</p>) : (
        <>
          <AvisosDaAgenda dados={dados} irPerfil={irPerfil} />
          {!dados.semLinks && <ListaAgenda dados={dados} agora={agora} abrir={abrir} dias={3} />}
        </>
      )}
      {janelas}
    </section>
  );
}

// O logo do Spotify (o círculo com as três ondas), na cor dele quando toca.
export function LogoDoSpotify() {
  return (
    <svg className="logo-spotify" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" />
      <g fill="none" strokeLinecap="round">
        <path d="M6.2 9.1c3.9-1.2 8.3-.8 11.6 1.1" strokeWidth="1.9" />
        <path d="M7 12.4c3.2-.9 6.6-.6 9.4.9" strokeWidth="1.6" />
        <path d="M7.6 15.5c2.6-.7 5.2-.4 7.4.8" strokeWidth="1.3" />
      </g>
    </svg>
  );
}

// A faixa da esquerda no celular: o computador em cima (administrador) e o Spotify embaixo, só com a conta ligada. Tocando,
// o logo acende e um equalizador se mexe atrás dele; parou, o equalizador baixa por 5 s antes de sumir.
const SPOTIFY_MS = 15e3;
// O último estado lido: ao voltar para a Casa, a faixa nasce como estava (sem ele, o Spotify sumia e voltava, piscando).
let spotifyVisto = { ligado: false, tocando: false, daqui: true };
function FaixaDaCasa({ admin, irSpotify, irComputador, mostrou }: { admin: boolean; irSpotify: () => void; irComputador: () => void; mostrou: (sim: boolean) => void }) {
  // ligado: a pessoa ligou a conta do Spotify; sem isso o logo não aparece (liga-se em Meu perfil).
  const [spotify, setSpotify] = useState<{ ligado: boolean; tocando: boolean; daqui: boolean }>(spotifyVisto);
  const [parando, setParando] = useState(false);
  const antes = useRef(spotifyVisto.tocando);
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      !document.hidden &&
      chamar<Resposta & { semChave?: boolean; semConta?: boolean; rede?: boolean; tocando?: boolean }>('spotify:ler')
        .then((r) => {
          if (!vivo) return;
          const novo = { ligado: Boolean(r.ok && !r.semChave && !r.semConta && !r.rede), tocando: Boolean(r.ok && r.tocando), daqui: !r.rede };
          if (novo.ligado === spotifyVisto.ligado && novo.tocando === spotifyVisto.tocando && novo.daqui === spotifyVisto.daqui) return;
          spotifyVisto = novo;
          setSpotify(novo);
        })
        .catch(() => {});
    ler();
    const relogio = setInterval(ler, SPOTIFY_MS);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, []);
  useEffect(() => {
    const parou = antes.current && !spotify.tocando;
    antes.current = spotify.tocando;
    if (!parou) return setParando(false);
    setParando(true);
    const relogio = setTimeout(() => setParando(false), 5000);
    return () => clearTimeout(relogio);
  }, [spotify.tocando]);
  const comSpotify = spotify.daqui && spotify.ligado;
  const aparece = admin || comSpotify;
  useEffect(() => {
    mostrou(aparece);
  }, [aparece, mostrou]);
  if (!aparece) return null;
  return (
    <nav className="casa-faixa" aria-label={t('Atalhos')}>
      {admin && <button onClick={irComputador} aria-label={t('Computador')}><Icone nome="notebook" /></button>}
      {comSpotify && (
        <button onClick={irSpotify} aria-label={spotify.tocando ? t('Spotify, tocando') : t('Spotify')} className={spotify.tocando ? 'tocando' : ''}>
          <span className="casa-faixa-empilha">
            {(spotify.tocando || parando) && <span className={`equalizador ${spotify.tocando ? '' : 'parando'}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>}
            <LogoDoSpotify />
          </span>
        </button>
      )}
    </nav>
  );
}

export default function Casa({ nome, admin, irAgenda, irPerfil, irTempo, irImpressora, irSpotify, irComputador }: { nome: string; admin: boolean; irAgenda: () => void; irPerfil?: () => void; irTempo: () => void; irImpressora: (vigia: string) => void; irSpotify: () => void; irComputador: () => void }) {
  const casa = useCasa();
  useEffect(() => {
    const relogio = setInterval(() => casa.ativa && casa.carregarTempo(), 15 * 60e3);
    return () => clearInterval(relogio);
  }, [casa]);
  const [comFaixa, setComFaixa] = useState(() => NO_CELULAR && (admin || (spotifyVisto.daqui && spotifyVisto.ligado)));
  if (casa.lendo) return <Tela id="casa"><Carregando /></Tela>;
  return (
    <Tela id="casa">
      <div className={`casa-painel ${comFaixa ? 'com-faixa' : ''}`}>
        <div className="casa-topo">
          <div><Relogio nome={nome} />{casa.tempo && <Tempo t={casa.tempo} abrir={irTempo} />}</div>
          {casa.carregada && <Agora irImpressora={irImpressora} />}
        </div>
        <AgendaDaCasa irAgenda={irAgenda} irPerfil={irPerfil} />
        {NO_CELULAR && <FaixaDaCasa admin={admin} irSpotify={irSpotify} irComputador={irComputador} mostrou={setComFaixa} />}
        <Msg m={casa.msg} />
      </div>
    </Tela>
  );
}
