// A página Hoje, trazida da aba Hoje do mordomo: à esquerda, o que fazer no dia (os compromissos de hoje que ainda
// não acabaram, com o tempo somado) e as tarefas abertas do Todoist (criar uma nova no campo de cima, com dia, prazo e
// lembrete; clicar conclui, com 3 s para desfazer; o botão Editar, ou o botão direito, edita tudo nela; os lembretes
// vêm pelo Telegram, da assistente); à
// direita, o que pede atenção (a casa, a chuva das próximas horas e as agendas com problema). Do mordomo ficaram de
// fora as peças da casa dele (remédio); a lição do Duolingo e os episódios das séries entram em "Para fazer".
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Dialogo, Icone, Tela, Topo, type NomeIcone, LinkDoPerfil } from '../comum';
import { chamar, NO_CELULAR, type Resposta } from '../solar';
import { useCasa } from '../casa/loja';
import { useAtencao, type Atencao } from '../casa/atencao';
import { hora, inicioDoDia, maisDias, useAgenda, useAgora, type Evento } from '../agenda/dados';
import { useJanelasDaAgenda } from '../agenda/Lista';
import { t, LOCAL } from '../idioma';
import { ResumoDoDia, type Quando } from './BomDia';
import type { Duolingo } from '../MeuPerfil';

const DESFAZER_MS = 3000;
const LER_MS = 5 * 60e3;

interface Tarefa {
  id: string;
  texto: string;
  descricao?: string;
  vence: string | null;
  data?: string | null;
  hora?: string | null;
  prazo?: string | null; // o "Prazo" (Deadline) do Todoist
  prioridade?: number;
  urgente: boolean;
  lembretes?: string[]; // as horas (ISO) dos lembretes pelo Telegram
}
type Lista = Resposta & { tarefas: Tarefa[]; semToken?: boolean; rede?: boolean; telegram?: boolean };
const PRIORIDADES: [number, string][] = [[4, t('Urgente')], [3, t('Alta')], [2, t('Média')], [1, t('Normal')]];
const todoistDaTarefa = (id: string) => `https://app.todoist.com/app/task/${encodeURIComponent(id)}`;

export const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
// "2026-12-21T14:30" (o campo datetime-local) a partir de um instante, na hora daqui.
const campoDeHora = (iso: string) => {
  const d = new Date(iso);
  return `${diaLocal(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
// O prazo e o próximo lembrete, para a linha: "prazo 15/01 · lembrete 14:30".
function extras(tarefa2: Tarefa) {
  const partes: string[] = [];
  if (tarefa2.prazo) partes.push(`prazo ${tarefa2.prazo === diaLocal(new Date()) ? 'hoje' : diaCurto(tarefa2.prazo)}`);
  const l = (tarefa2.lembretes || [])[0];
  if (l) partes.push(`lembrete ${diaLocal(new Date(l)) === diaLocal(new Date()) ? hora(Date.parse(l)) : `${diaCurto(diaLocal(new Date(l)))} ${hora(Date.parse(l))}`}`);
  return partes.join(' · ');
}
// Vencimento curto: "atrasada", "hoje 10:00", "amanhã", "15/12".
export function vence(due: string): { texto: string; atrasada: boolean } {
  const comHora = due.length > 10;
  const quando = comHora ? new Date(due) : null;
  const dia = quando ? diaLocal(quando) : due;
  const dif = Math.round((Date.parse(dia) - Date.parse(diaLocal(new Date()))) / 86_400_000);
  if (dif < 0 || (quando && quando.getTime() < Date.now())) return { texto: 'atrasada', atrasada: true };
  const nome = dif === 0 ? 'hoje' : dif === 1 ? t('amanhã') : `${dia.slice(8)}/${dia.slice(5, 7)}`;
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
  return lista.length ? t('{duracao} em compromissos ({length})', { duracao: duracao(Math.round(ms / 60e3)), length: lista.length }) : '';
}

// aoEditar: o botão direito na linha também abre a edição (pedido do usuário; o botão Editar fica sempre à vista).
export function Linha({ icone, texto, hora: h, detalhe, urgente, feito, children, onClick, titulo, aoEditar }: { icone: NomeIcone; texto: string; hora?: string; detalhe?: string; urgente?: boolean; feito?: boolean; children?: React.ReactNode; onClick?: () => void; titulo?: string; aoEditar?: () => void }) {
  const corpo = (
    <>
      <Icone nome={icone} />
      <span className="hoje-texto">{texto}</span>
      {detalhe && <span className="hoje-detalhe">{detalhe}</span>}
      {h && <span className="hoje-hora">{h}</span>}
    </>
  );
  return (
    <li className={`hoje-item ${urgente ? 'urgente' : ''} ${feito ? 'feito' : ''}`} onContextMenu={aoEditar && ((e) => (e.preventDefault(), aoEditar()))}>
      {onClick ? <button className="hoje-linha" onClick={onClick} title={titulo}>{corpo}</button> : <div className="hoje-linha">{corpo}</div>}
      {children}
    </li>
  );
}

// Uma tarefa nova no Todoist: o texto, o dia (hoje, amanhã, outro dia ou sem data), o prazo (a data-limite), se é
// urgente e um lembrete pelo Telegram. Enter também adiciona.
function NovaTarefa({ criada, telegram, irPerfil }: { criada: (tarefa: Tarefa | null) => void; telegram: boolean; irPerfil?: () => void }) {
  const [texto, setTexto] = useState('');
  const [quando, setQuando] = useState('hoje');
  const [dia, setDia] = useState('');
  const [prazo, setPrazo] = useState('');
  const [lembrete, setLembrete] = useState('');
  const [urgente, setUrgente] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim() || ocupado) return;
    setOcupado(true);
    setErro('');
    const pedido = { texto, urgente, prazo: prazo || null, lembrete: lembrete || null, ...(quando === 'dia' ? { data: dia || null } : { quando }) };
    const r = await chamar<Resposta & { tarefa?: Tarefa | null }>('hoje:criar', pedido).catch((x) => ({ ok: false, mensagem: String(x?.message || x), tarefa: null }));
    setOcupado(false);
    if (!r.ok) return setErro(r.mensagem || t('Não deu para criar.'));
    setTexto('');
    setUrgente(false);
    setPrazo('');
    setLembrete('');
    criada(r.tarefa || null);
  }
  return (
    <form className="hoje-nova" onSubmit={adicionar}>
      <input data-campo="nova-tarefa" className="hoje-nova-texto" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t('Nova tarefa')} aria-label={t('Nova tarefa')} maxLength={500} disabled={ocupado} />
      <label>{t('Dia')}
        <select value={quando} onChange={(e) => setQuando(e.target.value)} disabled={ocupado}>
          <option value="hoje">{t('Hoje')}</option>
          <option value="amanha">{t('Amanhã')}</option>
          <option value="dia">{t('Outro dia')}</option>
          <option value="">{t('Sem data')}</option>
        </select>
      </label>
      {quando === 'dia' && <label>{t('Qual')}<input type="date" value={dia} onChange={(e) => setDia(e.target.value)} disabled={ocupado} /></label>}
      <label title={t('A data-limite: no Todoist, o Prazo (Deadline)')}>{t('Prazo')}<input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} disabled={ocupado} /></label>
      <label title={t('Vem pelo Telegram, da assistente')}>{t('Lembrete')}<input type="datetime-local" value={lembrete} onChange={(e) => setLembrete(e.target.value)} disabled={ocupado} /></label>
      <label className="hoje-urgente"><input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} disabled={ocupado} />{' '}{t('Urgente')}</label>
      <button type="submit" disabled={ocupado || !texto.trim()}>{ocupado ? t('Adicionando...') : t('Adicionar')}</button>
      {erro && <p className="aviso">{erro}</p>}
      <p className="apagado hoje-dica">
        {t('No app do Todoist: a tarefa aparece na Caixa de entrada (e em Hoje, no dia dela); o prazo fica no detalhe da tarefa, como Prazo (Deadline).')}
        {' '}{telegram ? t('Os lembretes chegam pelo Telegram, da assistente.') : <>{t('Para receber os lembretes, ligue o Telegram em')}{' '}<LinkDoPerfil ir={irPerfil} />.</>}
      </p>
    </form>
  );
}

// Editar tudo numa tarefa: texto, descrição, dia e hora, prazo, prioridade e os lembretes (Telegram).
function EditarTarefa({ t: tarefa, fechar, salva }: { t: Tarefa; fechar: () => void; salva: (tarefa: Tarefa) => void }) {
  const [texto, setTexto] = useState(tarefa.texto);
  const [descricao, setDescricao] = useState(tarefa.descricao || '');
  const [data, setData] = useState(tarefa.data || '');
  const [horaT, setHoraT] = useState(tarefa.hora || '');
  const [prazo, setPrazo] = useState(tarefa.prazo || '');
  const [prioridade, setPrioridade] = useState(tarefa.prioridade || (tarefa.urgente ? 4 : 1));
  const [lembretes, setLembretes] = useState<string[]>((tarefa.lembretes || []).map(campoDeHora));
  const [novo, setNovo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setErro('');
    const todos = novo ? [...lembretes, novo] : lembretes;
    const r = await chamar<Resposta & { tarefa?: Tarefa }>('hoje:editar', { id: tarefa.id, texto, descricao, data: data || null, hora: data && horaT ? horaT : null, prazo: prazo || null, prioridade, lembretes: todos }).catch((x) => ({ ok: false, mensagem: String(x?.message || x) }) as Resposta & { tarefa?: Tarefa });
    setOcupado(false);
    if (!r.ok || !r.tarefa) return setErro(r.mensagem || t('Não deu para salvar.'));
    salva(r.tarefa);
  }
  return (
    <Dialogo id="editar-tarefa" titulo={t('Editar tarefa')} fechar={fechar}>
      <form className="hoje-editar" onSubmit={salvar}>
        <label>{t('Tarefa')}<input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} required disabled={ocupado} /></label>
        <label>{t('Descrição')}<textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} maxLength={4000} disabled={ocupado} /></label>
        <div className="hoje-editar-linha">
          <label>{t('Dia')}<input type="date" value={data} onChange={(e) => setData(e.target.value)} disabled={ocupado} /></label>
          <label>{t('Hora')}<input type="time" value={horaT} onChange={(e) => setHoraT(e.target.value)} disabled={ocupado || !data} /></label>
          <label>{t('Prazo')}<input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} disabled={ocupado} /></label>
          <label>{t('Prioridade')}
            <select value={prioridade} onChange={(e) => setPrioridade(Number(e.target.value))} disabled={ocupado}>
              {PRIORIDADES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="hoje-lembretes" disabled={ocupado}>
          <legend>{t('Lembretes pelo Telegram')}</legend>
          {lembretes.map((l, i) => (
            <div key={l + i} className="hoje-lembrete">
              <span>{t('{diaCurto} às {slice}', { diaCurto: diaCurto(l.slice(0, 10)), slice: l.slice(11, 16) })}</span>
              <button type="button" onClick={() => setLembretes((x) => x.filter((_, j) => j !== i))}>{t('Tirar')}</button>
            </div>
          ))}
          <div className="hoje-lembrete">
            <input type="datetime-local" value={novo} onChange={(e) => setNovo(e.target.value)} aria-label={t('Novo lembrete')} />
            <button type="button" disabled={!novo} onClick={() => (setLembretes((x) => [...x, novo]), setNovo(''))}>{t('Adicionar lembrete')}</button>
          </div>
        </fieldset>
        {erro && <p className="aviso">{erro}</p>}
        <div className="hoje-editar-botoes">
          <button type="submit" className="primario" disabled={ocupado || !texto.trim()}>{ocupado ? t('Salvando...') : t('Salvar')}</button>
          <button type="button" onClick={fechar} disabled={ocupado}>{t('Cancelar')}</button>
          <button type="button" className="link" onClick={() => chamar('abrir:externo', todoistDaTarefa(tarefa.id))}>{t('Abrir no Todoist')}</button>
        </div>
      </form>
    </Dialogo>
  );
}

// A mesma ordem do Todoist daqui: por vencimento (sem data no fim), e as urgentes antes no mesmo dia.
const emOrdem = (l: Tarefa[]) => [...l].sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999') || Number(b.urgente) - Number(a.urgente));

// As tarefas do Todoist: clicar marca, e só depois de 3 s (sem desfazer) vai ao Todoist.
function Tarefas({ irPerfil }: { irPerfil?: () => void }) {
  const [r, setR] = useState<Lista | null>(null);
  const [editando, setEditando] = useState<Tarefa | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState('');
  const esperas = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const ler = () => chamar<Lista>('hoje:tarefas').then(setR, (e) => setR({ ok: false, mensagem: String(e?.message || e), tarefas: [] }));
  useEffect(() => {
    ler();
    const relogio = setInterval(ler, LER_MS);
    const pendentes = esperas.current;
    return () => {
      clearInterval(relogio);
      pendentes.forEach(clearTimeout);
    };
  }, []);
  const tocar = (tarefa: Tarefa) => {
    const ja = esperas.current.get(tarefa.id);
    if (ja) {
      // desfazer antes de ir ao Todoist
      clearTimeout(ja);
      esperas.current.delete(tarefa.id);
      return setMarcadas((s) => new Set([...s].filter((x) => x !== tarefa.id)));
    }
    setMarcadas((s) => new Set([...s, tarefa.id]));
    esperas.current.set(
      tarefa.id,
      setTimeout(async () => {
        esperas.current.delete(tarefa.id);
        const f = await chamar<Resposta>('hoje:concluir', tarefa.id).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }));
        if (!f.ok) {
          setErro(f.mensagem || t('Não deu para concluir.'));
          setMarcadas((s) => new Set([...s].filter((x) => x !== tarefa.id)));
          return;
        }
        setErro('');
        setR((x) => x && { ...x, tarefas: x.tarefas.filter((y) => y.id !== tarefa.id) });
        setMarcadas((s) => new Set([...s].filter((x) => x !== tarefa.id)));
      }, DESFAZER_MS),
    );
  };

  return (
    <section className="hoje-secao">
      <h3>{t('Tarefas')}</h3>
      {!r ? <p className="apagado">{t('Lendo as tarefas...')}</p>
        : !r.ok ? <p className="aviso">{r.mensagem}</p>
        : r.rede ? <p className="apagado">{t('As tarefas aparecem no Solar que cuida da casa.')}</p>
        : r.semToken ? <p className="apagado">{t('Para ver as tarefas do Todoist aqui, coloque o seu token em')}{' '}<LinkDoPerfil ir={irPerfil} />.</p>
        : <NovaTarefa telegram={Boolean(r.telegram)} irPerfil={irPerfil} criada={(tarefa) => (tarefa ? setR((x) => x && { ...x, tarefas: emOrdem([...x.tarefas.filter((y) => y.id !== tarefa.id), tarefa]) }) : ler())} />}
      {r?.ok && !r.rede && !r.semToken && (!r.tarefas.length ? <p className="apagado">{t('Nenhuma tarefa aberta.')}</p>
        : (
          <ul className="hoje-lista">
            {r.tarefas.map((tarefa) => {
              const v = tarefa.vence ? vence(tarefa.vence) : null;
              const marcada = marcadas.has(tarefa.id);
              return (
                <Linha key={tarefa.id} icone={marcada ? 'feito' : 'circulo'} texto={tarefa.texto} hora={v?.texto} detalhe={extras(tarefa) || undefined} urgente={!marcada && (v?.atrasada || tarefa.urgente || (!!tarefa.prazo && tarefa.prazo <= diaLocal(new Date())))} feito={marcada} onClick={() => tocar(tarefa)} titulo={marcada ? t('Desfazer') : t('Concluir')} aoEditar={marcada ? undefined : () => setEditando(tarefa)}>
                  {marcada ? <button className="hoje-desfazer" onClick={() => tocar(tarefa)}>{t('Desfazer')}</button> : <button className="hoje-editar-botao" onClick={() => setEditando(tarefa)} aria-label={t('Editar {texto}', { texto: tarefa.texto })}>{t('Editar')}</button>}
                </Linha>
              );
            })}
          </ul>
        ))}
      {erro && <p className="aviso">{erro}</p>}
      {editando && (
        <EditarTarefa
          t={editando}
          fechar={() => setEditando(null)}
          salva={(tarefa) => (setEditando(null), setR((x) => x && { ...x, tarefas: emOrdem(x.tarefas.map((y) => (y.id === tarefa.id ? tarefa : y))) }))}
        />
      )}
    </section>
  );
}

// Os e-mails não lidos do Gmail de quem usa (só leitura; gmail.mjs): quem mandou e o assunto, os mais novos primeiro.
// Clicar abre o e-mail no Gmail. Sem o Gmail ligado, a seção não aparece.
export interface Email { id: string; de: string; assunto: string; quando: number | null; importante: boolean }
// Os não lidos da caixa de entrada, de todas as guias (o que não foi arquivado).
export type Emails = Resposta & { semConta?: boolean; rede?: boolean; email?: string; naoLidos?: number; mais?: boolean; emails?: Email[] };
// Sem id, abre a caixa de entrada.
export const abrirEmail = (conta: string | undefined, id: string) => {
  const url = `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(conta || '')}#inbox${id ? `/${encodeURIComponent(id)}` : ''}`;
  if (NO_CELULAR) window.open(url, '_blank');
  else void chamar('abrir:externo', url);
};
export const quandoDoEmail = (ms: number | null) => {
  if (!ms) return undefined;
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString() ? hora(ms) : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};
function Emails() {
  const [r, setR] = useState<Emails | null>(null);
  useEffect(() => {
    const ler = () => void chamar<Emails>('gmail:ler').then(setR, () => setR(null));
    ler();
    const relogio = setInterval(ler, LER_MS);
    return () => clearInterval(relogio);
  }, []);
  if (!r || r.rede || r.semConta) return null;
  const n = r.naoLidos || 0;
  return (
    <section className="hoje-secao">
      <h3>{t('E-mails')}{r.ok && <span className="hoje-extra"> · {n === 0 ? t('nenhum não lido') : n === 1 ? t('1 não lido') : t('{n} não lidos', { n: r.mais ? `${n}+` : n })}</span>}</h3>
      {!r.ok ? <p className="aviso">{r.mensagem}</p> : !r.emails?.length ? <p className="apagado">{t('Caixa de entrada em dia.')}</p> : (
        <ul className="hoje-lista">
          {r.emails.map((e) => <Linha key={e.id} icone="email" texto={e.assunto} detalhe={e.de} hora={quandoDoEmail(e.quando)} urgente={e.importante} onClick={() => abrirEmail(r.email, e.id)} titulo={t('Abrir no Gmail')} />)}
        </ul>
      )}
    </section>
  );
}

export default function PaginaHoje({ irPerfil, irAgenda }: { irPerfil?: () => void; irAgenda: () => void }) {
  const agora = useAgora();
  const hoje = inicioDoDia(agora);
  const { dados } = useAgenda(hoje, maisDias(hoje, 1));
  const { janelas, abrir } = useJanelasDaAgenda(dados);
  const casa = useCasa();
  const daCasa = useAtencao();
  const [resumo, setResumo] = useState<Quando | null>(null);
  // Episódio novo hoje das séries acompanhadas (Lazer), como no mordomo.
  const [episodios, setEpisodios] = useState<{ id: number; nome: string; temporada: number; episodio: number; hora?: string; aprox?: boolean }[]>([]);
  useEffect(() => {
    chamar<Resposta & { hoje?: typeof episodios }>('series:ler').then((r) => setEpisodios((r.ok && r.hoje) || []), () => {});
  }, []);

  // A lição do Duolingo (Meu perfil): até fazer; depois da hora do lembrete, em destaque. Relida a cada 15 min.
  const [duolingo, setDuolingo] = useState<Duolingo | null>(null);
  useEffect(() => {
    const ler = () => void chamar<Duolingo>('duolingo:ler').then(setDuolingo, () => {});
    ler();
    const i = setInterval(ler, 15 * 60e3);
    return () => clearInterval(i);
  }, []);
  const comDuolingo = Boolean(duolingo?.ok && !duolingo.semUsuario && !duolingo.erro);

  const doDia = (dados?.eventos || [])
    .filter((e) => !e.recusado && !e.cancelado && e.fim > agora && e.inicio < maisDias(hoje, 1))
    .sort((a, b) => Number(b.diaTodo) - Number(a.diaTodo) || a.inicio - b.inicio);
  const soma = dados ? somaDoDia(dados.eventos, hoje) : '';

  // Atenção: a casa, a chuva das próximas 12 horas e as agendas que não deu para ler.
  const atencao: Atencao[] = [...daCasa];
  const chuva = (casa.tempo?.horas || []).filter((h) => new Date(h.quando).getTime() > agora).slice(0, 12).find((h) => h.chuva >= 0.5);
  if (chuva) atencao.push({ id: 'chuva', icone: 'chuva', texto: t('Chuva'), detalhe: t('{hora} · {toLocaleString} mm', { hora: hora(new Date(chuva.quando).getTime()), toLocaleString: chuva.chuva.toLocaleString(LOCAL, { maximumFractionDigits: 1 }) }) });
  for (const g of dados?.agendas || []) if (g.erro) atencao.push({ id: `agenda-${g.id}`, icone: 'agenda', texto: t('Agenda {nome}', { nome: g.nome }), detalhe: g.erro });

  return (
    <Tela id="hoje">
      <Topo><h2>{t('Hoje')}</h2></Topo>
      <div className="acoes esquerda"><button onClick={() => setResumo('manha')}>{t('Resumo de hoje')}</button><button onClick={() => setResumo('noite')}>{t('Resumo de amanhã')}</button></div>
      <div className="hoje">
        <div>
          <section className="hoje-secao">
            <h3><button className="hoje-titulo-link" onClick={irAgenda} title={t('Abrir a agenda')}>{t('Para fazer')}</button>{soma && <span className="hoje-extra"> · {soma}</span>}</h3>
            {!dados ? <p className="apagado">{t('Lendo a agenda...')}</p>
              : dados.semLinks && !doDia.length ? <p className="apagado">{t('Sem agenda ainda. Coloque os links das suas agendas em')}{' '}<LinkDoPerfil ir={irPerfil} />.</p>
              : !doDia.length && !episodios.length && !comDuolingo ? <p className="apagado">{t('Nada marcado para o resto do dia.')}</p>
              : (
                <ul className="hoje-lista">
                  {doDia.map((e) => {
                    const andando = !e.diaTodo && e.inicio <= agora;
                    const min = Math.round((e.inicio - agora) / 60e3);
                    return (
                      <Linha key={e.id} icone="agenda" texto={e.titulo} hora={e.diaTodo ? 'dia todo' : hora(e.inicio)}
                        detalhe={andando ? t('agora') : !e.diaTodo && min <= 60 ? t('em {min} min', { min }) : e.provisorio ? t('sem resposta') : undefined}
                        urgente={e.provisorio || (!e.diaTodo && !andando && min <= 10)} onClick={() => abrir(e)} titulo={t('Ver os detalhes')} />
                    );
                  })}
                  {episodios.map((x) => (
                    <Linha key={`ep-${x.id}`} icone="play" texto={t('Episódio novo: {nome}', { nome: x.nome })} detalhe={`T${x.temporada}E${x.episodio}`} hora={x.hora ? `${x.aprox ? '~' : ''}${x.hora}` : undefined} />
                  ))}
                  {comDuolingo && duolingo && (
                    <Linha icone="idioma" texto={duolingo.feitaHoje ? 'Duolingo' : t('Lição do Duolingo')} feito={duolingo.feitaHoje}
                      detalhe={duolingo.sequencia ? (duolingo.sequencia === 1 ? t('1 dia seguido') : t('{dias} dias seguidos', { dias: duolingo.sequencia })) : undefined}
                      urgente={!duolingo.feitaHoje && duolingo.passouDaHora} />
                  )}
                </ul>
              )}
          </section>
          <Tarefas irPerfil={irPerfil} />
        </div>
        <div>
        <section className="hoje-secao">
          <h3>{t('Atenção')}</h3>
          {atencao.length ? <ul className="hoje-lista">{atencao.map((a) => <Linha key={a.id} icone={a.icone} texto={a.texto} detalhe={a.detalhe} urgente={a.urgente} />)}</ul> : <p className="apagado">{t('Tudo em ordem.')}</p>}
        </section>
        <Emails />
        </div>
      </div>
      {janelas}
      {resumo && <ResumoDoDia quando={resumo} fechar={() => setResumo(null)} />}
    </Tela>
  );
}
