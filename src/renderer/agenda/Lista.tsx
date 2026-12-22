// A agenda dos próximos dias, por dia (a mesma na Casa e na visão Compromissos da página): em andamento com
// "agora · até", o que começa em até 1 hora com "em X min" (pulsando nos 10 minutos antes), o convite sem resposta
// com "?" e as recusadas e canceladas riscadas, se o ajuste pedir. O ajuste abre num botão à vista, como o da luz.
import { useState } from 'react';
import { Dialogo, Icone, LinkDoPerfil } from '../comum';
import { DIAS_MAX, DIAS_MIN, coresDe, diasDaAgenda, doDia, emQuanto, hora, inicioDoDia, nomeDoDia, useAjuste, visiveis, type Agenda, type Dados, type Evento, type Fds } from './dados';
import { t, LOCAL } from '../idioma';

const BREVE_MS = 60 * 60e3;
const IMINENTE_MS = 10 * 60e3;

export function BotaoAjuste({ abrir }: { abrir: () => void }) {
  return <button className="bloco-ajustes agenda-ajustar" title={t('Ajustar a agenda')} aria-label={t('Ajustar a agenda')} onClick={abrir}><Icone nome="ajustes" /></button>;
}

const FDS: [Fds, string][] = [['mostrar', t('Mostrar')], ['esconder', t('Esconder')], ['compromisso', t('Só com compromisso')]];
export function AjusteAgenda({ agendas, fechar, semDias }: { agendas: Agenda[]; fechar: () => void; semDias?: boolean }) {
  const [a, mudar] = useAjuste();
  const cores = coresDe(agendas);
  const opcao = (ativo: boolean, texto: string, fazer: () => void, extra = '') => <button key={texto} className={`opcao ${extra} ${ativo ? 'ativo' : ''}`} aria-pressed={ativo} onClick={fazer}>{texto}</button>;
  return (
    <Dialogo id="agenda-ajuste" titulo={t('Ajustar a agenda')} fechar={fechar}>
      <div className="agenda-opcoes">
        {!semDias && (
          <>
            <h4>{t('Quantos dias')}</h4>
            <div className="linha">{Array.from({ length: DIAS_MAX - DIAS_MIN + 1 }, (_, i) => DIAS_MIN + i).map((n) => opcao(a.dias === n, String(n), () => mudar({ ...a, dias: n }), 'numero'))}</div>
          </>
        )}
        <h4>{t('Fins de semana')}</h4>
        <div className="linha">{FDS.map(([k, texto]) => opcao(a.fds === k, texto, () => mudar({ ...a, fds: k })))}</div>
        <h4>{t('Reuniões recusadas e canceladas')}</h4>
        <div className="linha">{opcao(a.fora, t('Mostrar riscadas'), () => mudar({ ...a, fora: true }))}{opcao(!a.fora, t('Esconder'), () => mudar({ ...a, fora: false }))}</div>
        {agendas.length > 0 && (
          <>
            <h4>{t('Agendas')}</h4>
            <div className="linha">
              {agendas.map((g) => {
                const vendo = !a.ocultas.includes(g.id);
                return (
                  <button key={g.id} className={`opcao agenda-chip ${vendo ? 'ativo' : ''}`} aria-pressed={vendo} onClick={() => mudar({ ...a, ocultas: vendo ? [...a.ocultas, g.id] : a.ocultas.filter((x) => x !== g.id) })}>
                    <span className="ponto-agenda" style={{ background: cores[g.id] }} />{g.nome}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Dialogo>
  );
}

export function DetalheEvento({ e, agendas, fechar }: { e: Evento; agendas: Agenda[]; fechar: () => void }) {
  const cor = coresDe(agendas)[e.agenda];
  const dia = new Date(e.inicio).toLocaleDateString(LOCAL, { weekday: 'long', day: 'numeric', month: 'long' });
  const quando = e.diaTodo ? t('{dia}, o dia todo', { dia }) : t('{dia}, das {hora} às {hora2}', { dia, hora: hora(e.inicio), hora2: hora(e.fim) });
  return (
    <Dialogo id="agenda-evento" titulo={e.titulo} fechar={fechar}>
      <div className="agenda-detalhe">
        <p><span className="ponto-agenda" style={{ background: cor }} />{agendas.find((g) => g.id === e.agenda)?.nome}</p>
        <p>{quando[0].toUpperCase() + quando.slice(1)}</p>
        {(e.cancelado || e.recusado || e.provisorio) && <p className="sub">{e.cancelado ? t('Cancelada') : e.recusado ? t('Recusada') : t('Convite sem resposta')}</p>}
        {e.local && <p><b>{t('Onde:')}</b> {e.local}</p>}
        {e.descricao && <pre className="agenda-descricao">{e.descricao}</pre>}
      </div>
    </Dialogo>
  );
}

// Um compromisso na lista. Clicar abre os detalhes.
function Linha({ e, agora, cor, abrir }: { e: Evento; agora: number; cor: string; abrir: () => void }) {
  const fora = e.recusado || e.cancelado;
  const andando = !fora && !e.diaTodo && e.inicio <= agora;
  const falta = e.inicio - agora;
  const breve = !fora && !andando && !e.diaTodo && falta <= BREVE_MS;
  const iminente = (breve && falta <= IMINENTE_MS) || andando;
  return (
    <li className={`agenda-item ${andando ? 'agora' : ''} ${breve ? 'breve' : ''} ${iminente ? 'iminente' : ''} ${fora ? 'fora' : ''}`}>
      <button onClick={abrir} title={e.titulo}>
        <span className="ponto-agenda" style={{ background: cor }} />
        <span className="agenda-hora">{e.diaTodo ? t('dia todo') : hora(e.inicio)}</span>
        <span className="agenda-titulo">{e.titulo}</span>
        {e.provisorio && !fora && <span className="agenda-pendente" title={t('Convite sem resposta')} aria-label={t('convite sem resposta')}>?</span>}
        {(andando || breve) && <span className="agenda-selo">{andando ? t('agora · até {hora}', { hora: hora(e.fim) }) : emQuanto(e.inicio, agora)}</span>}
      </button>
    </li>
  );
}

// "dias" fixa quantos dias (a Casa mostra sempre 3); sem ele, vale o ajuste.
export function ListaAgenda({ dados, agora, abrir, dias: fixos }: { dados: Dados; agora: number; abrir: (e: Evento) => void; dias?: number }) {
  const [ajuste] = useAjuste();
  const a = fixos ? { ...ajuste, dias: fixos } : ajuste;
  const cores = coresDe(dados.agendas);
  const hoje = inicioDoDia(agora);
  const lista = visiveis(dados.eventos, a).filter((e) => e.fim > agora);
  const dias = diasDaAgenda(hoje, a, (d) => doDia(lista, d).length > 0);
  return (
    <div className="agenda-lista">
      {dias.map((dia, i) => {
        // Um compromisso com hora fica só no dia em que começa (o de ontem que ainda vai, hoje).
        const itens = doDia(lista, dia).filter((e) => i === 0 || e.diaTodo || e.inicio >= dia).sort((x, y) => Number(y.diaTodo) - Number(x.diaTodo) || x.inicio - y.inicio);
        if (i > 0 && !itens.length) return null;
        return (
          <section key={dia} className="agenda-dia">
            <h4>{nomeDoDia(dia, hoje)}</h4>
            {itens.length ? <ul>{itens.map((e) => <Linha key={e.id} e={e} agora={agora} cor={cores[e.agenda]} abrir={() => abrir(e)} />)}</ul> : <p className="sub">{t('Nada mais hoje.')}</p>}
          </section>
        );
      })}
    </div>
  );
}

// Avisos de agenda: sem link, link com problema (sem mostrar o link) e o Solar conectado pela rede.
export function AvisosDaAgenda({ dados, irPerfil }: { dados: Dados; irPerfil?: () => void }) {
  if (dados.rede) return <p className="sub">{t('A agenda aparece no Solar que cuida da casa.')}</p>;
  if (dados.semLinks) return <p className="sub">{t('Sem agenda ainda. Coloque os links .ics das suas agendas em')}{' '}<LinkDoPerfil ir={irPerfil} />.</p>;
  const ruins = dados.agendas.filter((g) => g.erro);
  return ruins.length ? <p className="sub aviso">{ruins.map((g) => `${g.nome}: ${g.erro}`).join('; ')}.</p> : null;
}

// O ajuste e os detalhes, abertos a partir de qualquer lista (Casa ou página).
export function useJanelasDaAgenda(dados: Dados | null, { semDias = false } = {}) {
  const [ajustando, ajustar] = useState(false);
  const [aberto, abrir] = useState<Evento | null>(null);
  const janelas = (
    <>
      {ajustando && <AjusteAgenda agendas={dados?.agendas || []} semDias={semDias} fechar={() => ajustar(false)} />}
      {aberto && <DetalheEvento e={aberto} agendas={dados?.agendas || []} fechar={() => abrir(null)} />}
    </>
  );
  return { janelas, ajustar: () => ajustar(true), abrir };
}
