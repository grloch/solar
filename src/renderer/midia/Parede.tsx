// O celular na parede (o app no modo "Painel da casa"), como no mordomo:
// - Protetor de tela: depois de 10 min sem toque (ajustável em cada aparelho, no menu), de dia, cobre o painel e vai trocando de tela a cada 20 s: o horário,
//   o clima, a agenda e o dia de hoje (o que pede atenção e as tarefas), e uma tela para cada impressora ou robô
//   que pede olho (TelasDeAtencao.tsx). Tela sem nada é pulada. Anda alguns pixels a
//   cada 2 min para não marcar a tela. Um toque fecha e o painel está onde estava. Com a música tocando num computador
//   e o "Protetor de tela com a música" ligado, fica só nos gráficos do som (ProtetorDoSom.tsx), sem trocar.
// - Modo noturno: das 23h às 7h (ajustável, ou desligado), só o relógio, bem apagado. Um toque acorda o painel por 1 minuto (cada toque dá mais
//   um). Com o Spotify aberto não há protetor nem noite: a música manda.
// No app como "Meu celular" e no navegador, nada disso liga.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Icone } from '../comum';
import { AgendaDaCasa, Relogio } from '../casa/Casa';
import { useAtencao } from '../casa/atencao';
import { useCasa, type Previsao } from '../casa/loja';
import { chamar, type Resposta } from '../solar';
import { usaAvatar } from './MenuDoApp'; // e a ponte window.SolarApp
import { iconeDe, nomeDe } from '../tempo/condicoes';
import { chaveDaTela, TelaDoAparelho, useTelasDeAtencao } from './TelasDeAtencao';
import ProtetorDoSom, { useSomNoProtetor } from './ProtetorDoSom';
import { t, LOCAL } from '../idioma';

// Os tempos de cada aparelho (Configurações, Protetor e noite, no menu): guardados nele, porque o painel é do lugar.
export interface AjusteDaParede { protetorMin: number | null; noiteDe: number | null; noiteAte: number }
export const AJUSTE_PADRAO: AjusteDaParede = { protetorMin: 10, noiteDe: 23, noiteAte: 7 };
const CHAVE_AJUSTE = 'parede.ajuste';
export function lerAjusteDaParede(): AjusteDaParede {
  try {
    const a = JSON.parse(localStorage.getItem(CHAVE_AJUSTE) || '{}');
    const hora = (v: unknown, padrao: number | null) => (v === null ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : padrao);
    return {
      protetorMin: a.protetorMin === null ? null : Number.isInteger(a.protetorMin) && a.protetorMin > 0 ? a.protetorMin : AJUSTE_PADRAO.protetorMin,
      noiteDe: hora(a.noiteDe, AJUSTE_PADRAO.noiteDe),
      noiteAte: hora(a.noiteAte, AJUSTE_PADRAO.noiteAte) ?? AJUSTE_PADRAO.noiteAte,
    };
  } catch {
    return AJUSTE_PADRAO;
  }
}
export const gravarAjusteDaParede = (a: AjusteDaParede) => localStorage.setItem(CHAVE_AJUSTE, JSON.stringify(a));
// De noite? Atravessando a meia-noite (23h às 7h) ou não (13h às 15h); noiteDe null: sem modo noturno.
export const ehNoite = (hora: number, a: AjusteDaParede) =>
  a.noiteDe !== null && a.noiteDe !== a.noiteAte && (a.noiteDe < a.noiteAte ? hora >= a.noiteDe && hora < a.noiteAte : hora >= a.noiteDe || hora < a.noiteAte);
const ACORDADO_MS = 60e3;
const PASSO_MS = 15e3;
const TROCA_MS = 20e3; // quanto cada tela do protetor fica
const TAREFAS_MS = 5 * 60e3;
const DESLOCA = [[0, 0], [6, -4], [-5, 5], [4, 6], [-6, -5]];

export const ehPainel = () => {
  try {
    return window.SolarApp?.modo?.() === 'painel';
  } catch {
    return false;
  }
};
const hm = (d: Date) => d.toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });

interface Tarefa { id: string; texto: string; vence: string | null; urgente: boolean }
const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const diaDaSemana = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00`);
  return diaLocal(d) === diaLocal(new Date()) ? t('Hoje') : d.toLocaleDateString(LOCAL, { weekday: 'short' }).replace('.', '');
};

// As tarefas de hoje e as atrasadas (Todoist de quem está usando), relidas a cada 5 min com o protetor aberto.
function useTarefasDeHoje() {
  const [lista, setLista] = useState<Tarefa[]>([]);
  useEffect(() => {
    const ler = () =>
      chamar<Resposta & { tarefas?: Tarefa[] }>('hoje:tarefas')
        .then((r) => {
          const hoje = diaLocal(new Date());
          const dia = (tarefa: Tarefa) => (tarefa.vence ? (tarefa.vence.length > 10 ? diaLocal(new Date(tarefa.vence)) : tarefa.vence) : '9999');
          // As de hoje e as atrasadas primeiro; as sem data no fim, como na página Hoje; as que vencem depois, fora.
          const lista = (r.ok && r.tarefas ? r.tarefas : []).filter((tarefa) => dia(tarefa) <= hoje || !tarefa.vence);
          setLista(lista.sort((a, b) => dia(a).localeCompare(dia(b))));
        })
        .catch(() => {});
    ler();
    const relogio = setInterval(ler, TAREFAS_MS);
    return () => clearInterval(relogio);
  }, []);
  return lista;
}

function TelaClima({ t: tempo }: { t: Previsao }) {
  const horas = tempo.horas.filter((h) => new Date(h.quando).getTime() > Date.now()).slice(0, 8);
  const dias = (tempo.dias || []).slice(0, 5);
  return (
    <div className="protetor-clima">
      <div className="protetor-clima-agora">
        <Icone nome={iconeDe(tempo.condicao)} />
        <span className="protetor-graus">{Math.round(tempo.temperatura)}°</span>
        <span><b>{nomeDe(tempo.condicao)}</b>{tempo.lugar && <small>{tempo.lugar}</small>}</span>
      </div>
      <div className="protetor-horas">
        {horas.map((h) => <span key={h.quando}><small>{new Date(h.quando).getHours()}h</small><Icone nome={iconeDe(h.condicao)} />{Math.round(h.temperatura)}°{h.chuva >= 0.5 && <small className="chuva">{h.chuva.toLocaleString(LOCAL, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mm</small>}</span>)}
      </div>
      {dias.length > 0 && (
        <div className="protetor-dias">
          {dias.map((d) => <span key={d.quando}><small>{diaDaSemana(d.quando)}</small><Icone nome={iconeDe(d.condicao)} /><b>{Math.round(d.max)}°</b><small>{Math.round(d.min)}°</small></span>)}
        </div>
      )}
    </div>
  );
}

function TelaHoje({ tarefas }: { tarefas: Tarefa[] }) {
  const atencao = useAtencao();
  return (
    <div className="protetor-hoje">
      {atencao.length > 0 && (
        <section>
          <h3>{t('Pede atenção')}</h3>
          <ul>{atencao.slice(0, 5).map((a) => <li key={a.id} className={a.urgente ? 'urgente' : ''}><Icone nome={a.icone} /><span>{a.texto}</span><small>{a.detalhe}</small></li>)}</ul>
        </section>
      )}
      {tarefas.length > 0 && (
        <section>
          <h3>{t('Tarefas')}</h3>
          <ul>{tarefas.slice(0, 7).map((tarefa) => <li key={tarefa.id} className={tarefa.urgente ? 'urgente' : ''}><Icone nome="circulo" /><span>{tarefa.texto}</span>{tarefa.vence && tarefa.vence.length > 10 && <small>{hm(new Date(tarefa.vence))}</small>}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

// O protetor: uma tela de cada vez, trocando sozinho; as bolinhas embaixo dizem em qual está.
function Protetor({ nome, agora, dx, dy }: { nome: string; agora: number; dx: number; dy: number }) {
  const casa = useCasa();
  const atencao = useAtencao();
  const tarefas = useTarefasDeHoje();
  const aparelhos = useTelasDeAtencao();
  // Os aparelhos que pedem olho (impressora, robô) logo depois do horário, um por tela.
  const telas = [
    'hora',
    ...aparelhos.map(chaveDaTela),
    ...(casa.tempo ? ['clima'] : []),
    'agenda',
    ...(atencao.length || tarefas.length ? ['hoje'] : []),
  ];
  const [vez, setVez] = useState(0);
  useEffect(() => {
    const relogio = setInterval(() => setVez((v) => v + 1), TROCA_MS);
    return () => clearInterval(relogio);
  }, []);
  const tela = telas[vez % telas.length];
  const musica = useSomNoProtetor();
  if (musica) return <ProtetorDoSom som={musica.som} estilo={musica.estilo} agora={agora} />;
  return (
    <div className="parede-conteudo" style={{ transform: `translate(${dx}px, ${dy}px)` }}>
      {tela !== 'hora' && <div className="protetor-relogio">{hm(new Date(agora))}</div>}
      <div key={tela} className={`protetor-tela protetor-${tela.split(':')[0]}-tela`}>
        {tela === 'hora' && <div className="protetor-hora"><Relogio nome={nome} /></div>}
        {tela === 'clima' && casa.tempo && <TelaClima t={casa.tempo} />}
        {tela === 'agenda' && <AgendaDaCasa irAgenda={() => {}} irPerfil={() => {}} />}
        {tela === 'hoje' && <TelaHoje tarefas={tarefas} />}
        {aparelhos.filter((a) => chaveDaTela(a) === tela).map((a) => <TelaDoAparelho key={tela} t={a} />)}
      </div>
      <div className="protetor-pontos" aria-hidden="true">{telas.map((texto) => <i key={texto} className={texto === tela ? 'atual' : ''} />)}</div>
    </div>
  );
}

export default function Parede({ nome, aba }: { nome: string; aba: string }) {
  const [agora, setAgora] = useState(Date.now());
  const [painel, setPainel] = useState(ehPainel);
  const toque = useRef(Date.now());
  const acordado = useRef(0);
  // Aviso novo (o que pede atenção cresceu): o protetor sai para ele aparecer, como no mordomo.
  const atencao = useAtencao().length;
  const atencaoAntes = useRef(atencao);
  useEffect(() => {
    if (atencao > atencaoAntes.current) {
      toque.current = Date.now();
      setAgora(Date.now());
    }
    atencaoAntes.current = atencao;
  }, [atencao]);
  useEffect(() => {
    const relogio = setInterval(() => {
      setAgora(Date.now());
      setPainel(ehPainel()); // trocou o modo no menu do app
    }, PASSO_MS);
    // Qualquer toque ou tecla no painel conta como gente perto.
    const tocou = () => {
      toque.current = Date.now();
      if (acordado.current > Date.now()) acordado.current = Date.now() + ACORDADO_MS; // acordado de noite: cada toque dá mais 1 min
    };
    window.addEventListener('pointerdown', tocou, { capture: true, passive: true });
    window.addEventListener('keydown', tocou, { capture: true });
    // Um aviso ou uma pergunta da casa (Avisos.tsx) acorda o protetor e a noite, por um minuto.
    const acordar = () => {
      toque.current = Date.now();
      acordado.current = Date.now() + ACORDADO_MS;
      setAgora(Date.now());
    };
    window.addEventListener('solar:acordar', acordar);
    return () => {
      window.removeEventListener('solar:acordar', acordar);
      clearInterval(relogio);
      window.removeEventListener('pointerdown', tocou, { capture: true });
      window.removeEventListener('keydown', tocou, { capture: true });
    };
  }, []);
  if (!painel || aba === 'm:spotify' || aba === 'm:avatar' || usaAvatar()) return null; // o avatar tem a própria noite; usado como avatar, o descanso é ele
  const d = new Date(agora);
  const hora = d.getHours();
  // Para ver sem esperar (teste): localStorage['parede.ver'] = 'noite' ou 'protetor'.
  const ver = localStorage.getItem('parede.ver');
  const ajuste = lerAjusteDaParede();
  const noite = (ver === 'noite' || ehNoite(hora, ajuste)) && agora > acordado.current;
  const protetor = !noite && (ver === 'protetor' || (ajuste.protetorMin !== null && agora - toque.current > ajuste.protetorMin * 60e3));
  if (!noite && !protetor) return null;
  const [dx, dy] = DESLOCA[Math.floor(agora / 120e3) % DESLOCA.length];
  // O toque que fecha não chega ao painel embaixo.
  const fechar = (e: PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    toque.current = Date.now();
    if (noite) acordado.current = Date.now() + ACORDADO_MS;
    setAgora(Date.now());
  };
  if (noite)
    return (
      <div className="parede-noite" onPointerDown={fechar} role="button" aria-label={t('Acordar o painel por um minuto')}>
        <span style={{ transform: `translate(${dx * 4}px, ${dy * 4}px)` }}>{hm(d)}</span>
      </div>
    );
  return (
    <div className="parede-protetor" onPointerDown={fechar} role="button" aria-label={t('Voltar ao painel')}>
      <Protetor nome={nome} agora={agora} dx={dx} dy={dy} />
    </div>
  );
}
