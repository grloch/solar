// A página da Agenda: Compromissos (os próximos dias em lista, a mesma da Casa), Dias (hora a hora) e Mês (em
// grade, andando de mês em mês). As agendas em cores, os feriados (nacionais e os das cidades de Meu perfil) numa agenda só, e o ajuste num botão à vista.
import { useEffect, useMemo, useRef, useState, type UIEvent, type WheelEvent } from 'react';
import { Carregando, Tela, Topo } from '../comum';
import { coresDe, diasDaAgenda, doDia, hora, inicioDoDia, maisDias, nomeDoDia, useAgenda, useAgora, useAjuste, visiveis, type Evento } from './dados';
import { AvisosDaAgenda, BotaoAjuste, ListaAgenda, useJanelasDaAgenda } from './Lista';
import { NO_CELULAR } from '../solar';
import { t, LOCAL } from '../idioma';

type Visao = 'lista' | 'dias' | 'mes';
const VISOES: [Visao, string][] = [['lista', t('Compromissos')], ['dias', t('Dias')], ['mes', t('Mês')]];
const SEMANA = [t('Dom'), t('Seg'), t('Ter'), t('Qua'), t('Qui'), t('Sex'), t('Sáb')];
const MAX_CELULA = 3;
// No mês, o atual e o seguinte já aparecem; rolando até perto do fim, vêm mais dois.
const MESES_INICIAIS = 2;
const MESES_PASSO = 2;
const HORA_PX = 44;
const nomeMes = (ms: number) => {
  const texto = new Date(ms).toLocaleDateString(LOCAL, { month: 'long', year: 'numeric' });
  return texto[0].toUpperCase() + texto.slice(1);
};
const guardada = (): Visao => (['lista', 'dias', 'mes'].includes(localStorage.getItem('agenda.visao') || '') ? (localStorage.getItem('agenda.visao') as Visao) : 'lista');

// Um mês em grade, como no mordomo: os dias de fora do mês ficam vazios, hoje tem contorno e os próximos dias da
// agenda (o mesmo ajuste da lista e da visão Dias) ficam em destaque; hoje só mostra o que ainda não acabou.
function Mes({ mes, eventos, cores, hoje, agora, destaque, abrir }: { mes: number; eventos: Evento[]; cores: Record<string, string>; hoje: number; agora: number; destaque: Set<number>; abrir: (e: Evento) => void }) {
  const primeiro = new Date(mes);
  const total = new Date(primeiro.getFullYear(), primeiro.getMonth() + 1, 0).getDate();
  const celulas: (number | null)[] = [...Array(primeiro.getDay()).fill(null), ...Array.from({ length: total }, (_, i) => maisDias(mes, i))];
  while (celulas.length % 7) celulas.push(null);
  // Ao abrir, a semana de hoje fica à vista: se ela está abaixo da dobra, a rolagem a põe no alto (só a da agenda).
  const celulaDeHoje = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = celulaDeHoje.current;
    const caixa = c?.closest('.agenda-conteudo');
    if (!c || !caixa) return;
    const r = c.getBoundingClientRect();
    const s = caixa.getBoundingClientRect();
    if (r.bottom > s.bottom) caixa.scrollTop += r.top - s.top - 8;
  }, []);
  return (
    <section className="agenda-mes-bloco">
      <h3>{nomeMes(mes)}</h3>
      <div className="agenda-mes">
        {SEMANA.map((d) => <div key={d} className="agenda-mes-cab">{d}</div>)}
        {celulas.map((dia, i) => {
          if (dia === null) return <div key={'v' + i} className="agenda-celula vazia" />;
          const todos = doDia(eventos, dia).sort((x, y) => Number(y.diaTodo) - Number(x.diaTodo) || x.inicio - y.inicio);
          const itens = dia === hoje ? todos.filter((e) => e.diaTodo || e.fim > agora) : todos;
          return (
            <div key={dia} ref={dia === hoje ? celulaDeHoje : undefined} className={`agenda-celula ${dia === hoje ? 'hoje' : destaque.has(dia) ? 'proximo' : ''}`}>
              <span className="agenda-num">{new Date(dia).getDate()}</span>
              {itens.slice(0, MAX_CELULA).map((e) => (
                <button key={e.id} className={`agenda-mini ${e.recusado || e.cancelado ? 'fora' : ''}`} onClick={() => abrir(e)} title={e.titulo} style={{ borderLeftColor: cores[e.agenda] }}>
                  {!e.diaTodo && <small>{hora(e.inicio)}</small>}<span>{e.titulo}</span>
                </button>
              ))}
              {itens.length > MAX_CELULA && <small className="agenda-mais">+{itens.length - MAX_CELULA}</small>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Os que se cruzam no mesmo dia ficam lado a lado: cada um ganha uma faixa e o grupo divide a largura.
function faixas(eventos: Evento[]) {
  const ord = [...eventos].sort((x, y) => x.inicio - y.inicio || y.fim - x.fim);
  const r = new Map<string, { faixa: number; de: number }>();
  let grupo: Evento[] = [];
  let fimDoGrupo = 0;
  let fins: number[] = [];
  const fechar = () => grupo.forEach((e) => (r.get(e.id)!.de = fins.length));
  for (const e of ord) {
    if (grupo.length && e.inicio >= fimDoGrupo) (fechar(), (grupo = []), (fins = []));
    let f = fins.findIndex((fim) => fim <= e.inicio);
    if (f < 0) f = fins.push(0) - 1;
    fins[f] = e.fim;
    r.set(e.id, { faixa: f, de: 0 });
    grupo.push(e);
    fimDoGrupo = Math.max(fimDoGrupo, e.fim);
  }
  fechar();
  return r;
}

// Os dias do ajuste lado a lado, hora a hora, com a linha de agora.
function Dias({ dias, eventos, cores, agora, hoje, abrir }: { dias: number[]; eventos: Evento[]; cores: Record<string, string>; agora: number; hoje: number; abrir: (e: Evento) => void }) {
  const comHora = eventos.filter((e) => !e.diaTodo);
  const horas = comHora.flatMap((e) => [new Date(e.inicio).getHours(), new Date(e.fim - 1).getHours()]);
  const de = Math.min(8, ...horas.filter((h) => h >= 0));
  const ate = Math.max(19, ...horas) + 1;
  // Abre perto de agora (a linha vermelha no meio da tela), uma vez.
  const linha = useRef<HTMLElement>(null);
  const lados = new Map<number, ReturnType<typeof faixas>>();
  // Com chaves: nos Chrome novos o scrollIntoView devolve uma Promise, e o React a chamaria como limpeza.
  useEffect(() => { linha.current?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <div className="agenda-dias" style={{ gridTemplateColumns: `48px repeat(${dias.length}, 1fr)` }}>
      <div className="agenda-dias-canto" />
      {dias.map((d) => (
        <div key={d} className={`agenda-dias-cab ${d === hoje ? 'hoje' : ''}`}>
          {nomeDoDia(d, hoje, NO_CELULAR)}
          {doDia(eventos, d).filter((e) => e.diaTodo).map((e) => <button key={e.id} className="agenda-mini" onClick={() => abrir(e)}><span className="ponto-agenda" style={{ background: cores[e.agenda] }} />{e.titulo}</button>)}
        </div>
      ))}
      <div className="agenda-horas" style={{ height: (ate - de) * HORA_PX }}>{Array.from({ length: ate - de }, (_, i) => <span key={i} style={{ top: i * HORA_PX }}>{String(de + i).padStart(2, '0')}h</span>)}</div>
      {dias.map((d) => (
        <div key={d} className="agenda-coluna" style={{ height: (ate - de) * HORA_PX }}>
          {Array.from({ length: ate - de }, (_, i) => <i key={i} style={{ top: i * HORA_PX }} />)}
          {d === hoje && agora < maisDias(d, 1) && <b ref={linha} className="agenda-agora" style={{ top: ((agora - d) / 36e5 - de) * HORA_PX }} />}
          {doDia(comHora, d).map((e, _, todos) => {
            const { faixa, de: n } = (lados.get(d) || lados.set(d, faixas(todos)).get(d)!).get(e.id)!;
            const ini = Math.max(e.inicio, d + de * 36e5);
            const fim = Math.min(e.fim, d + ate * 36e5);
            return (
              <button key={e.id} className={`agenda-bloco ${e.recusado || e.cancelado ? 'fora' : ''}`} onClick={() => abrir(e)} title={e.titulo}
                style={{ top: ((ini - d) / 36e5 - de) * HORA_PX, height: Math.max(22, ((fim - ini) / 36e5) * HORA_PX - 2), borderLeftColor: cores[e.agenda], left: `calc(${(faixa / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, right: 'auto' }}>
                <small>{hora(e.inicio)}</small><span>{e.titulo}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// "21 a 23 de dezembro" ou "30 de dez. a 2 de jan."
function intervalo(dias: number[]) {
  const [p, u] = [new Date(dias[0]), new Date(dias[dias.length - 1])];
  if (dias.length === 1) return p.toLocaleDateString(LOCAL, { day: 'numeric', month: 'long' });
  if (p.getMonth() === u.getMonth()) return `${p.getDate()} a ${u.toLocaleDateString(LOCAL, { day: 'numeric', month: 'long' })}`;
  const curto = (d: Date) => d.toLocaleDateString(LOCAL, { day: 'numeric', month: 'short' });
  return `${curto(p)} a ${curto(u)}`;
}

// A rolagem horizontal do mouse (ou do touchpad) passa ao intervalo seguinte ou anterior: um passo por gesto.
function useRolagemDeLado(andar: (n: 1 | -1) => void) {
  const soma = useRef(0);
  const ate = useRef(0);
  return (e: WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const agora = Date.now();
    if (agora < ate.current) return void (ate.current = agora + 350); // o mesmo gesto ainda chegando
    soma.current += e.deltaX;
    if (Math.abs(soma.current) < 60) return;
    andar(soma.current > 0 ? 1 : -1);
    soma.current = 0;
    ate.current = agora + 350;
  };
}

export default function PaginaAgenda({ irPerfil }: { irPerfil?: () => void }) {
  const agora = useAgora();
  const hoje = inicioDoDia(agora);
  const [visao, setVisao] = useState<Visao>(guardada);
  const mesDeHoje = new Date(new Date(hoje).getFullYear(), new Date(hoje).getMonth(), 1).getTime();
  const [meses, setMeses] = useState(MESES_INICIAIS);
  const [inicio, setInicio] = useState(hoje); // o primeiro dia da visão Dias
  const [a] = useAjuste();
  // O que pedir: o mês inteiro (com as pontas das semanas) ou 3 semanas a partir do intervalo.
  const [de, ate] = useMemo(() => (visao === 'mes' ? [mesDeHoje, new Date(new Date(mesDeHoje).getFullYear(), new Date(mesDeHoje).getMonth() + meses, 1).getTime()] : visao === 'dias' ? [maisDias(inicio, -21), maisDias(inicio, 22)] : [hoje, maisDias(hoje, 22)]), [visao, meses, mesDeHoje, hoje, inicio]);
  const { dados, erro, recarregar } = useAgenda(de, ate);
  const { janelas, ajustar, abrir } = useJanelasDaAgenda(dados);
  const escolher = (v: Visao) => (localStorage.setItem('agenda.visao', v), setVisao(v));
  const aoRolar = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (visao === 'mes' && el.scrollTop + el.clientHeight > el.scrollHeight - 200) setMeses((m) => Math.min(12, m + MESES_PASSO));
  };
  const cores = dados ? coresDe(dados.agendas) : {};
  const lista = dados ? visiveis(dados.eventos, a) : [];
  const tem = (d: number) => doDia(lista, d).length > 0;
  const dias = diasDaAgenda(inicio, a, tem);
  const andarDias = (n: 1 | -1) => setInicio(n === 1 ? maisDias(dias[dias.length - 1], 1) : diasDaAgenda(maisDias(inicio, -1), a, tem, -1)[0]);
  const rolar = useRolagemDeLado(andarDias);
  const cabeca = (nome: string, voltar: () => void, seguir: () => void, emHoje: boolean, irHoje: () => void, rotulo: string) => (
    <div className="agenda-cabeca">
      <button onClick={voltar} aria-label={t('{rotulo} anterior', { rotulo })}>‹</button>
      <span className="agenda-mes-nome">{nome}</span>
      <button onClick={seguir} aria-label={t('{rotulo} seguinte', { rotulo })}>›</button>
      {!emHoje && <button className="agenda-hoje" onClick={irHoje}>{t('Hoje')}</button>}
    </div>
  );
  return (
    <Tela id="agenda">
      <Topo>
        <h2>{t('Agenda')}</h2>
      </Topo>
      <div className="agenda-pagina">
        <nav className="agenda-lado" aria-label={t('Visões da agenda')}>
          {VISOES.map(([v, n]) => <button key={v} className={`agenda-visao ${visao === v ? 'ativo' : ''}`} aria-pressed={visao === v} onClick={() => escolher(v)}>{n}</button>)}
          <div className="agenda-lado-acoes">
            <button onClick={recarregar}>{t('Atualizar')}</button>
            <BotaoAjuste abrir={ajustar} />
          </div>
          {dados && dados.agendas.length > 1 && <div className="agenda-legenda">{dados.agendas.filter((g) => !a.ocultas.includes(g.id)).map((g) => <span key={g.id}><span className="ponto-agenda" style={{ background: cores[g.id] }} />{g.nome}</span>)}</div>}
        </nav>
        <div key={visao} className={`agenda-conteudo troca ${visao}`} onScroll={aoRolar} tabIndex={visao === 'mes' ? 0 : undefined} aria-label={visao === 'mes' ? t('Meses') : undefined}>
          {!dados ? (erro ? <p className="erro">{erro}</p> : <Carregando />) : (
            <>
              <AvisosDaAgenda dados={dados} irPerfil={irPerfil} />
              {visao === 'lista' && <ListaAgenda dados={dados} agora={agora} abrir={abrir} />}
              {visao === 'dias' && (
                <div className="agenda-dias-caixa" onWheel={rolar}>
                  {cabeca(intervalo(dias), () => andarDias(-1), () => andarDias(1), dias.includes(hoje), () => setInicio(hoje), t('Intervalo'))}
                  <Dias key={inicio} dias={dias} eventos={lista} cores={cores} agora={agora} hoje={hoje} abrir={abrir} />
                </div>
              )}
              {visao === 'mes' && (() => {
                const destaque = new Set(diasDaAgenda(hoje, a, tem));
                return Array.from({ length: meses }, (_, k) => new Date(new Date(mesDeHoje).getFullYear(), new Date(mesDeHoje).getMonth() + k, 1).getTime()).map((m) => (
                  <Mes key={m} mes={m} eventos={lista} cores={cores} hoje={hoje} agora={agora} destaque={destaque} abrir={abrir} />
                ));
              })()}
            </>
          )}
        </div>
      </div>
      {janelas}
    </Tela>
  );
}
