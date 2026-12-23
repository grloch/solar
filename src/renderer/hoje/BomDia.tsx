// O resumo do dia, trazido do "Bom dia" do mordomo. De manhã, o de hoje: o tempo, os compromissos que ainda vêm, as
// tarefas para hoje (e as atrasadas), os episódios novos e o que pede atenção na casa. À noite, o de amanhã: o tempo de
// amanhã, os compromissos e as tarefas dele e o que pede atenção agora (uma porta aberta, por exemplo). Cada morador
// escolhe em Meu perfil quais quer e a que horas (padrão: de manhã, às 6h). Abre sozinho uma vez por dia em cada
// aparelho, na primeira vez que alguém usa o Solar nas 6 horas depois da hora escolhida (até a meia-noite): abrir a
// janela, voltar a ela, tocar ou teclar. A página Hoje tem os botões para abrir quando quiser.
import { useEffect, useState } from 'react';
import { Dialogo, Icone } from '../comum';
import { chamar, useEvento, type Resposta } from '../solar';
import { useCasa } from '../casa/loja';
import { useAtencao } from '../casa/atencao';
import { hora, inicioDoDia, maisDias, useAgenda, useAgora } from '../agenda/dados';
import { iconeDe, nomeDe } from '../tempo/condicoes';
import { t, LOCAL } from '../idioma';
import { Linha, abrirEmail, diaLocal, quandoDoEmail, vence, type Emails } from './PaginaHoje';

export type Quando = 'manha' | 'noite';
export interface ResumoEscolhido { manha: string | null; noite: string | null } // a hora (HH:MM) de cada um, ou null
export const RESUMO_PADRAO: ResumoEscolhido = { manha: '06:00', noite: null };
export const RESUMO_MUDOU = 'solar:resumo-mudou'; // Meu perfil avisa a janela quando a pessoa muda a escolha
const JANELA_MS = 6 * 3600e3;
const CHAVE = 'solar:bom-dia:'; // + manha ou noite: o dia e a pessoa da última vez que abriu, neste aparelho

interface Tarefa { id: string; texto: string; vence: string | null; prazo?: string | null; urgente: boolean }
type Tarefas = Resposta & { tarefas?: Tarefa[]; semToken?: boolean; rede?: boolean };
type Episodio = { id: number; nome: string; temporada: number; episodio: number; hora?: string; aprox?: boolean };

export function ResumoDoDia({ quando = 'manha', nome, fechar, irHoje }: { quando?: Quando; nome?: string; fechar: () => void; irHoje?: () => void }) {
  const noite = quando === 'noite';
  const agora = useAgora();
  const hoje = inicioDoDia(agora);
  const inicio = noite ? maisDias(hoje, 1) : hoje; // o dia do resumo
  const fim = maisDias(inicio, 1);
  const { dados } = useAgenda(inicio, fim);
  const casa = useCasa();
  const atencao = useAtencao();
  const [tarefas, setTarefas] = useState<Tarefas | null>(null);
  const [episodios, setEpisodios] = useState<Episodio[]>([]);
  const [emails, setEmails] = useState<Emails | null>(null);
  useEffect(() => {
    chamar<Tarefas>('hoje:tarefas').then(setTarefas, () => setTarefas({ ok: false }));
    chamar<Emails>('gmail:ler').then(setEmails, () => setEmails(null));
    if (!noite) chamar<Resposta & { hoje?: Episodio[] }>('series:ler').then((r) => setEpisodios((r.ok && r.hoje) || []), () => {});
  }, [noite]);

  const doDia = (dados?.eventos || [])
    .filter((e) => !e.recusado && !e.cancelado && e.fim > Math.max(agora, inicio) && e.inicio < fim)
    .sort((a, b) => Number(b.diaTodo) - Number(a.diaTodo) || a.inicio - b.inicio);
  const dia = diaLocal(new Date(inicio));
  // As do dia do resumo e as que ficaram para trás.
  const doResumo = (tarefas?.tarefas || []).filter((x) => (x.vence && x.vence.slice(0, 10) <= dia) || (x.prazo && x.prazo <= dia));
  const comTarefas = tarefas?.ok && !tarefas.rede && !tarefas.semToken;
  const semData = (tarefas?.tarefas || []).filter((x) => !x.vence && !x.prazo).length;

  // O tempo: de manhã, o de agora; nos dois, a mínima e a máxima do dia e a hora da chuva, se vier.
  const tempo = casa.tempo;
  const horas = (tempo?.horas || []).filter((h) => { const q = new Date(h.quando).getTime(); return q >= Math.max(agora - 3600e3, inicio) && q < fim; });
  const doDiaTempo = (tempo?.dias || []).find((d) => diaLocal(new Date(d.quando)) === dia);
  const temps = horas.map((h) => h.temperatura);
  const min = doDiaTempo ? doDiaTempo.min : temps.length ? Math.min(...temps) : null;
  const max = doDiaTempo ? doDiaTempo.max : temps.length ? Math.max(...temps) : null;
  const chuva = horas.filter((h) => new Date(h.quando).getTime() > agora).find((h) => h.chuva >= 0.5);
  const condicao = noite ? doDiaTempo?.condicao || horas[0]?.condicao : tempo?.condicao;
  const textoChuva = chuva ? t('Chuva perto das {hora}. Leve guarda-chuva.', { hora: hora(new Date(chuva.quando).getTime()) })
    : noite && doDiaTempo && doDiaTempo.chuva >= 0.5 ? t('Chuva prevista para amanhã. Leve guarda-chuva.')
    : noite ? t('Sem chuva prevista para amanhã.') : t('Sem chuva prevista para hoje.');
  const comTempo = Boolean(tempo && (!noite || doDiaTempo || horas.length));

  const data = new Date(inicio).toLocaleDateString(LOCAL, { weekday: 'long', day: 'numeric', month: 'long' });
  const titulo = noite ? (nome ? t('Boa noite, {nome}', { nome }) : t('Boa noite')) : nome ? t('Bom dia, {nome}', { nome }) : t('Bom dia');

  return (
    <Dialogo id="bom-dia" titulo={titulo} fechar={fechar} largo>
      <div className="bom-dia">
        <p className="bom-dia-data">{noite ? t('Amanhã, {data}', { data }) : data.charAt(0).toUpperCase() + data.slice(1)}</p>
        <p className="apagado">{atencao.length ? t('Quase tudo em ordem por aqui.') : t('Tudo em ordem por aqui.')}</p>
        <div className="bom-dia-colunas">
          <div>
            {tempo && comTempo && (
              <section className="hoje-secao">
                <h3>{t('Tempo')}</h3>
                <div className="bom-dia-tempo">
                  <Icone nome={iconeDe(condicao)} />
                  <div>
                    <p>{!noite && <b>{Math.round(tempo.temperatura)}° </b>}{nomeDe(condicao)}{min != null && max != null && <span className="apagado"> · {t('mín. {min}° / máx. {max}°', { min: Math.round(min), max: Math.round(max) })}</span>}</p>
                    <p className="apagado">{textoChuva}</p>
                  </div>
                </div>
              </section>
            )}
            <section className="hoje-secao">
              <h3>{t('Agenda')}</h3>
              {!dados ? <p className="apagado">{t('Lendo a agenda...')}</p>
                : !doDia.length && !episodios.length ? <p className="apagado">{noite ? t('Agenda livre amanhã.') : t('Agenda livre hoje.')}</p>
                : (
                  <ul className="hoje-lista">
                    {doDia.map((e) => <Linha key={e.id} icone="agenda" texto={e.titulo} hora={e.diaTodo ? t('dia todo') : hora(e.inicio)} detalhe={!noite && !e.diaTodo && e.inicio <= agora ? t('agora') : undefined} />)}
                    {episodios.map((x) => <Linha key={`ep-${x.id}`} icone="play" texto={t('Episódio novo: {nome}', { nome: x.nome })} detalhe={`T${x.temporada}E${x.episodio}`} hora={x.hora ? `${x.aprox ? '~' : ''}${x.hora}` : undefined} />)}
                  </ul>
                )}
            </section>
          </div>
          <div>
            {(comTarefas || !tarefas) && (
              <section className="hoje-secao">
                <h3>{t('Tarefas')}</h3>
                {!tarefas ? <p className="apagado">{t('Lendo as tarefas...')}</p>
                  : !doResumo.length ? <p className="apagado">{noite ? t('Nenhuma tarefa para amanhã.') : t('Nenhuma tarefa para hoje.')}</p>
                  : (
                    <ul className="hoje-lista">
                      {doResumo.map((x) => {
                        const v = x.vence ? vence(x.vence) : null;
                        return <Linha key={x.id} icone="circulo" texto={x.texto} hora={v?.texto} urgente={v?.atrasada || x.urgente} />;
                      })}
                    </ul>
                  )}
                {comTarefas && semData > 0 && <p className="apagado">{semData === 1 ? t('E 1 aberta sem data.') : t('E {n} abertas sem data.', { n: semData })}</p>}
              </section>
            )}
            {emails?.ok && !emails.semConta && !emails.rede && (
              <section className="hoje-secao">
                <h3>{t('E-mails')}<span className="hoje-extra"> · {!emails.naoLidos ? t('nenhum não lido') : emails.naoLidos === 1 ? t('1 não lido') : t('{n} não lidos', { n: emails.mais ? `${emails.naoLidos}+` : emails.naoLidos })}</span></h3>
                {emails.emails?.length ? (
                  <ul className="hoje-lista">{emails.emails.slice(0, 5).map((e) => <Linha key={e.id} icone="email" texto={e.assunto} detalhe={e.de} hora={quandoDoEmail(e.quando)} urgente={e.importante} onClick={() => abrirEmail(emails.email, e.id)} titulo={t('Abrir no Gmail')} />)}</ul>
                ) : <p className="apagado">{t('Caixa de entrada em dia.')}</p>}
              </section>
            )}
            {atencao.length > 0 && (
              <section className="hoje-secao">
                <h3>{t('Atenção')}</h3>
                <ul className="hoje-lista">{atencao.map((a) => <Linha key={a.id} icone={a.icone} texto={a.texto} detalhe={a.detalhe} urgente={a.urgente} />)}</ul>
              </section>
            )}
          </div>
        </div>
        <div className="bom-dia-botoes">
          {irHoje && !noite && <button onClick={() => (fechar(), irHoje())}>{t('Ver o dia')}</button>}
          <button className="primario" onClick={fechar}>{t('Valeu, fechar')}</button>
        </div>
      </div>
    </Dialogo>
  );
}

// A hora de hoje (HH:MM) em milissegundos.
const naHora = (hhmm: string, d: Date) => { const [h, m] = hhmm.split(':').map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime(); };
// Qual resumo cabe agora: o que está nas 6 horas depois da hora escolhida (sem passar da meia-noite).
export function resumoDaVez(escolha: ResumoEscolhido, d = new Date()): Quando | null {
  const agora = d.getTime();
  const fimDoDia = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  for (const q of ['noite', 'manha'] as Quando[]) {
    const h = escolha[q];
    if (h && agora >= naHora(h, d) && agora < Math.min(naHora(h, d) + JANELA_MS, fimDoDia)) return q;
  }
  return null;
}

// Abre o resumo sozinho, na hora que a pessoa escolheu, uma vez por dia (cada um) e por pessoa neste aparelho.
export default function BomDia({ nome, quem, irHoje }: { nome?: string; quem: string; irHoje?: () => void }) {
  const [aberto, setAberto] = useState<Quando | null>(null);
  const [escolha, setEscolha] = useState<ResumoEscolhido | null>(null);
  useEffect(() => {
    // Sem morador (o painel da casa) ou sem resposta: o padrão.
    const ler = () => void chamar<Resposta & { resumoDoDia?: ResumoEscolhido }>('perfil:preferencias').then((r) => setEscolha((r.ok && r.resumoDoDia) || RESUMO_PADRAO), () => setEscolha(RESUMO_PADRAO));
    ler();
    const relogio = setInterval(ler, 15 * 60e3);
    window.addEventListener(RESUMO_MUDOU, ler);
    return () => { clearInterval(relogio); window.removeEventListener(RESUMO_MUDOU, ler); };
  }, [quem]);
  useEffect(() => {
    if (!escolha) return;
    const ver = () => {
      const d = new Date();
      const q = resumoDaVez(escolha, d);
      if (!q || document.visibilityState !== 'visible') return;
      const marca = `${diaLocal(d)}|${quem}`;
      try {
        if (localStorage.getItem(CHAVE + q) === marca) return;
        localStorage.setItem(CHAVE + q, marca);
      } catch { return; }
      setAberto(q);
    };
    // Aberto e à frente na hora escolhida também conta (o Solar já estava na tela).
    const relogio = setInterval(() => void (document.hasFocus() && ver()), 60e3);
    const eventos = ['focus', 'pointerdown', 'keydown'] as const;
    eventos.forEach((e) => window.addEventListener(e, ver));
    document.addEventListener('visibilitychange', ver);
    if (document.hasFocus()) ver();
    return () => {
      clearInterval(relogio);
      eventos.forEach((e) => window.removeEventListener(e, ver));
      document.removeEventListener('visibilitychange', ver);
    };
  }, [quem, escolha]);
  // Clicou na notificação do Windows (o resumo que o Solar mandou na hora): abre esse, e ele não abre de novo sozinho hoje.
  useEvento<Quando>('resumo:abrir', (q) => {
    if (q !== 'manha' && q !== 'noite') return;
    try { localStorage.setItem(CHAVE + q, `${diaLocal(new Date())}|${quem}`); } catch {}
    setAberto(q);
  });
  return aberto ? <ResumoDoDia quando={aberto} nome={nome} fechar={() => setAberto(null)} irHoje={irHoje} /> : null;
}
