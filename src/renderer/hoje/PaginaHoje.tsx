// A página Hoje, trazida da aba Hoje do mordomo: à esquerda, o que fazer no dia (os compromissos de hoje que ainda
// não acabaram, com o tempo somado) e as tarefas abertas do Todoist (clicar conclui, com 3 s para desfazer); à
// direita, o que pede atenção (a casa, a chuva das próximas horas e as agendas com problema). Do mordomo ficaram de
// fora as peças da casa dele (remédio, robô, Duolingo, séries); entram quando o Solar tiver cada uma.
import { useEffect, useRef, useState } from 'react';
import { Icone, Tela, Topo, type NomeIcone } from '../comum';
import { chamar, type Resposta } from '../solar';
import { useCasa } from '../casa/loja';
import { useAtencao, type Atencao } from '../casa/atencao';
import { hora, inicioDoDia, maisDias, useAgenda, useAgora, type Evento } from '../agenda/dados';
import { useJanelasDaAgenda } from '../agenda/Lista';

const DESFAZER_MS = 3000;
const LER_MS = 5 * 60e3;

interface Tarefa {
  id: string;
  texto: string;
  vence: string | null;
  urgente: boolean;
}

const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Vencimento curto: "atrasada", "hoje 10:00", "amanhã", "15/12".
function vence(due: string): { texto: string; atrasada: boolean } {
  const comHora = due.length > 10;
  const quando = comHora ? new Date(due) : null;
  const dia = quando ? diaLocal(quando) : due;
  const dif = Math.round((Date.parse(dia) - Date.parse(diaLocal(new Date()))) / 86_400_000);
  if (dif < 0 || (quando && quando.getTime() < Date.now())) return { texto: 'atrasada', atrasada: true };
  const nome = dif === 0 ? 'hoje' : dif === 1 ? 'amanhã' : `${dia.slice(8)}/${dia.slice(5, 7)}`;
  return { texto: nome + (quando ? ` ${hora(quando.getTime())}` : ''), atrasada: false };
}

// "3h20", "45 min", "2h".
function duracao(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}
// Quanto tempo somam os compromissos com hora de hoje (sem recusados, cancelados e sem resposta; os que se cruzam
// contam o tempo uma vez só).
function somaDoDia(eventos: Evento[], dia: number) {
  const fim = maisDias(dia, 1);
  const lista = eventos
    .filter((e) => !e.diaTodo && !e.recusado && !e.cancelado && !e.provisorio && e.agenda !== 'feriados' && e.inicio < fim && e.fim > dia)
    .map((e) => [Math.max(e.inicio, dia), Math.min(e.fim, fim)] as const)
    .sort((a, b) => a[0] - b[0]);
  let ms = 0;
  let ate = -Infinity;
  for (const [a, b] of lista) {
    if (b <= ate) continue;
    ms += b - Math.max(a, ate);
    ate = b;
  }
  return lista.length ? `${duracao(Math.round(ms / 60e3))} em compromissos (${lista.length})` : '';
}

function Linha({ icone, texto, hora: h, detalhe, urgente, feito, children, onClick, titulo }: { icone: NomeIcone; texto: string; hora?: string; detalhe?: string; urgente?: boolean; feito?: boolean; children?: React.ReactNode; onClick?: () => void; titulo?: string }) {
  const corpo = (
    <>
      <Icone nome={icone} />
      <span className="hoje-texto">{texto}</span>
      {detalhe && <span className="hoje-detalhe">{detalhe}</span>}
      {h && <span className="hoje-hora">{h}</span>}
    </>
  );
  return (
    <li className={`hoje-item ${urgente ? 'urgente' : ''} ${feito ? 'feito' : ''}`}>
      {onClick ? <button className="hoje-linha" onClick={onClick} title={titulo}>{corpo}</button> : <div className="hoje-linha">{corpo}</div>}
      {children}
    </li>
  );
}

// As tarefas do Todoist: clicar marca, e só depois de 3 s (sem desfazer) vai ao Todoist.
function Tarefas({ irPerfil }: { irPerfil: () => void }) {
  const [r, setR] = useState<(Resposta & { tarefas: Tarefa[]; semToken?: boolean; rede?: boolean }) | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState('');
  const esperas = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const ler = () => chamar<Resposta & { tarefas: Tarefa[]; semToken?: boolean; rede?: boolean }>('hoje:tarefas').then(setR, (e) => setR({ ok: false, mensagem: String(e?.message || e), tarefas: [] }));
  useEffect(() => {
    ler();
    const t = setInterval(ler, LER_MS);
    const pendentes = esperas.current;
    return () => {
      clearInterval(t);
      pendentes.forEach(clearTimeout);
    };
  }, []);
  const tocar = (t: Tarefa) => {
    const ja = esperas.current.get(t.id);
    if (ja) {
      // desfazer antes de ir ao Todoist
      clearTimeout(ja);
      esperas.current.delete(t.id);
      return setMarcadas((s) => new Set([...s].filter((x) => x !== t.id)));
    }
    setMarcadas((s) => new Set([...s, t.id]));
    esperas.current.set(
      t.id,
      setTimeout(async () => {
        esperas.current.delete(t.id);
        const f = await chamar<Resposta>('hoje:concluir', t.id).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }));
        if (!f.ok) {
          setErro(f.mensagem || 'Não deu para concluir.');
          setMarcadas((s) => new Set([...s].filter((x) => x !== t.id)));
          return;
        }
        setErro('');
        setR((x) => x && { ...x, tarefas: x.tarefas.filter((y) => y.id !== t.id) });
        setMarcadas((s) => new Set([...s].filter((x) => x !== t.id)));
      }, DESFAZER_MS),
    );
  };

  return (
    <section className="hoje-secao">
      <h3>Tarefas</h3>
      {!r ? <p className="apagado">Lendo as tarefas...</p>
        : !r.ok ? <p className="aviso">{r.mensagem}</p>
        : r.rede ? <p className="apagado">As tarefas aparecem no Solar que cuida da casa.</p>
        : r.semToken ? <p className="apagado">Para ver as tarefas do Todoist aqui, coloque o seu token em <button className="link" onClick={irPerfil}>Meu perfil</button>.</p>
        : !r.tarefas.length ? <p className="apagado">Nenhuma tarefa aberta.</p>
        : (
          <ul className="hoje-lista">
            {r.tarefas.map((t) => {
              const v = t.vence ? vence(t.vence) : null;
              const marcada = marcadas.has(t.id);
              return (
                <Linha key={t.id} icone={marcada ? 'feito' : 'circulo'} texto={t.texto} hora={v?.texto} urgente={!marcada && (v?.atrasada || t.urgente)} feito={marcada} onClick={() => tocar(t)} titulo={marcada ? 'Desfazer' : 'Concluir'}>
                  {marcada && <button className="hoje-desfazer" onClick={() => tocar(t)}>Desfazer</button>}
                </Linha>
              );
            })}
          </ul>
        )}
      {erro && <p className="aviso">{erro}</p>}
    </section>
  );
}

export default function PaginaHoje({ irPerfil, irAgenda }: { irPerfil: () => void; irAgenda: () => void }) {
  const agora = useAgora();
  const hoje = inicioDoDia(agora);
  const { dados } = useAgenda(hoje, maisDias(hoje, 1));
  const { janelas, abrir } = useJanelasDaAgenda(dados);
  const casa = useCasa();
  const daCasa = useAtencao();
  // Episódio novo hoje das séries acompanhadas (Séries e filmes), como no mordomo.
  const [episodios, setEpisodios] = useState<{ id: number; nome: string; temporada: number; episodio: number; hora?: string; aprox?: boolean }[]>([]);
  useEffect(() => {
    chamar<Resposta & { hoje?: typeof episodios }>('series:ler').then((r) => setEpisodios((r.ok && r.hoje) || []), () => {});
  }, []);

  const doDia = (dados?.eventos || [])
    .filter((e) => !e.recusado && !e.cancelado && e.fim > agora && e.inicio < maisDias(hoje, 1))
    .sort((a, b) => Number(b.diaTodo) - Number(a.diaTodo) || a.inicio - b.inicio);
  const soma = dados ? somaDoDia(dados.eventos, hoje) : '';

  // Atenção: a casa, a chuva das próximas 12 horas e as agendas que não deu para ler.
  const atencao: Atencao[] = [...daCasa];
  const chuva = (casa.tempo?.horas || []).filter((h) => new Date(h.quando).getTime() > agora).slice(0, 12).find((h) => h.chuva >= 0.5);
  if (chuva) atencao.push({ id: 'chuva', icone: 'chuva', texto: 'Chuva', detalhe: `${hora(new Date(chuva.quando).getTime())} · ${chuva.chuva.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm` });
  for (const g of dados?.agendas || []) if (g.erro) atencao.push({ id: `agenda-${g.id}`, icone: 'agenda', texto: `Agenda ${g.nome}`, detalhe: g.erro });

  return (
    <Tela id="hoje">
      <Topo><h2>Hoje</h2></Topo>
      <div className="hoje">
        <div>
          <section className="hoje-secao">
            <h3><button className="hoje-titulo-link" onClick={irAgenda} title="Abrir a agenda">Para fazer</button>{soma && <span className="hoje-extra"> · {soma}</span>}</h3>
            {!dados ? <p className="apagado">Lendo a agenda...</p>
              : dados.semLinks && !doDia.length ? <p className="apagado">Sem agenda ainda. Coloque os links das suas agendas em <button className="link" onClick={irPerfil}>Meu perfil</button>.</p>
              : !doDia.length && !episodios.length ? <p className="apagado">Nada marcado para o resto do dia.</p>
              : (
                <ul className="hoje-lista">
                  {doDia.map((e) => {
                    const andando = !e.diaTodo && e.inicio <= agora;
                    const min = Math.round((e.inicio - agora) / 60e3);
                    return (
                      <Linha key={e.id} icone="agenda" texto={e.titulo} hora={e.diaTodo ? 'dia todo' : hora(e.inicio)}
                        detalhe={andando ? 'agora' : !e.diaTodo && min <= 60 ? `em ${min} min` : e.provisorio ? 'sem resposta' : undefined}
                        urgente={e.provisorio || (!e.diaTodo && !andando && min <= 10)} onClick={() => abrir(e)} titulo="Ver os detalhes" />
                    );
                  })}
                  {episodios.map((x) => (
                    <Linha key={`ep-${x.id}`} icone="play" texto={`Episódio novo: ${x.nome}`} detalhe={`T${x.temporada}E${x.episodio}`} hora={x.hora ? `${x.aprox ? '~' : ''}${x.hora}` : undefined} />
                  ))}
                </ul>
              )}
          </section>
          <Tarefas irPerfil={irPerfil} />
        </div>
        <section className="hoje-secao">
          <h3>Atenção</h3>
          {atencao.length ? <ul className="hoje-lista">{atencao.map((a) => <Linha key={a.id} icone={a.icone} texto={a.texto} detalhe={a.detalhe} urgente={a.urgente} />)}</ul> : <p className="apagado">Tudo em ordem.</p>}
        </section>
      </div>
      {janelas}
    </Tela>
  );
}
