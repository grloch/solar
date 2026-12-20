// Gráfico de uso do banheiro dos pets: as visitas por dia, semana ou mês. Clicar numa barra mostra o que aconteceu.
import { useEffect, useState } from 'react';
import { Carregando } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { PERIODOS, barras, numero, plural, rotuloDaBarra, tituloDaBarra, type DadosUso, type Unidade } from './uso';

const POR: Record<Unidade, string> = { day: 'dia', week: 'semana', month: 'mês' };
const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// estado: mudou, lê de novo. aoLer: a última visita e as de hoje, para o resumo da página.
export default function UsoBanheiro({ id, estado, aoLer }: { id: string; estado: string; aoLer: (u: DadosUso) => void }) {
  const [periodo, setPeriodo] = useState(PERIODOS[0]);
  const [lido, setLido] = useState<DadosUso | null>(null);
  const [erro, setErro] = useState('');
  const [escolhida, escolher] = useState<number | null>(null); // o começo da barra
  const { unidade, n } = periodo;
  useEffect(() => {
    let saiu = false;
    const buscar = () =>
      chamar<Resposta & DadosUso>('casa:pet-uso', id).then(
        (r) => {
          if (saiu) return;
          setErro(r.ok ? '' : r.mensagem || 'Sem resposta da casa.');
          if (!r.ok) return;
          setLido(r);
          aoLer(r);
        },
        (e) => void (saiu || setErro(limparErro(e))),
      );
    buscar();
    const t = setInterval(buscar, 60e3);
    return () => {
      saiu = true;
      clearInterval(t);
    };
  }, [id, estado, aoLer]);

  const topo = (
    <div className="uso-topo">
      <h3>Uso</h3>
      <div className="agrupar" role="group" aria-label="Período">{PERIODOS.map((p) => <button key={p.id} data-periodo={p.id} aria-pressed={p === periodo} className={p === periodo ? 'ativo' : ''} onClick={() => { setPeriodo(p); escolher(null); }}>{p.nome}</button>)}</div>
    </div>
  );
  const cartao = (miolo: React.ReactNode, comTopo = true) => <section id="pet-uso" className="perfil-cartao">{comTopo ? topo : <h3>Uso</h3>}{miolo}</section>;
  if (erro) return cartao(<p className="sub">Não deu para ler o uso: {erro}</p>);
  if (!lido) return cartao(<Carregando />);
  if (!lido.registrando) return cartao(<p className="sub">A casa ainda não registra o uso deste banheiro. O registro começa alguns minutos depois de a casa ser atualizada, e o gráfico aparece aqui.</p>, false);

  const r = barras(lido, unidade, n);
  const atual = r.barras[n - 1];
  const i = Math.max(0, escolhida === null ? n - 1 : r.barras.findIndex((b) => b.inicio.getTime() === escolhida));
  const b = r.barras[i];
  const max = 2 * Math.ceil(Math.max(4, ...r.barras.map((x) => x.visitas), r.mediaAntes ?? 0) / 2); // par: a marca do meio é um número inteiro
  const marcas = [0, max / 2, max];
  const variacao = r.mediaAntes ? Math.round(((r.media - r.mediaAntes) / r.mediaAntes) * 100) : null;
  const visitas = (x: number) => plural(x, 'visita', 'visitas');
  const limpezas = (x: number) => plural(x, 'limpeza', 'limpezas');
  return cartao(
    <>
      <p>
        {tituloDaBarra(atual, unidade, true)}: {visitas(atual.visitas)}. Média de {numero(r.media)} por {POR[unidade]}
        {r.mediaAntes === null ? '.' : `, ${variacao === null ? `contra ${numero(r.mediaAntes)} no` : variacao === 0 ? 'igual à do' : `${Math.abs(variacao)}% ${variacao > 0 ? 'a mais' : 'a menos'} que no`} período anterior (linha tracejada).`}
      </p>
      <div className="uso-grafico" role="group" aria-label={`Visitas por ${POR[unidade]}, ${periodo.nome}`}>
        <div className="uso-eixo" aria-hidden="true">{marcas.map((m) => <span key={m} style={{ bottom: `${(m / max) * 100}%` }}>{m}</span>)}</div>
        <div className="uso-area">
          {marcas.map((m) => <div key={m} className="uso-linha" style={{ bottom: `${(m / max) * 100}%` }} />)}
          {r.mediaAntes !== null && <div className="uso-antes" style={{ bottom: `${(r.mediaAntes / max) * 100}%` }} />}
          <div className="uso-colunas">
            {r.barras.map((x, k) => {
              const titulo = `${tituloDaBarra(x, unidade, x === atual)}: ${visitas(x.visitas)}, ${limpezas(x.limpezas)}`;
              return (
                <button key={x.inicio.getTime()} className={k === i ? 'escolhida' : ''} aria-pressed={k === i} aria-label={titulo} onClick={() => escolher(x.inicio.getTime())}>
                  <span className="uso-barra" style={{ height: `${(x.visitas / max) * 100}%` }} />
                  <span className={`uso-dica ${k < n / 3 ? 'esq' : k >= (n * 2) / 3 ? 'dir' : ''}`} aria-hidden="true">{titulo}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="uso-rotulos" aria-hidden="true">{r.barras.map((x, k) => <span key={x.inicio.getTime()}>{rotuloDaBarra(x, k, n, unidade)}</span>)}</div>
      </div>
      <div className="uso-detalhe">
        <b>{tituloDaBarra(b, unidade, b === atual)}</b> · {visitas(b.visitas)} · {limpezas(b.limpezas)}
        {b.eventos?.length ? <ul className="uso-eventos">{b.eventos.map((e) => <li key={`${e.em}${e.texto}`} className={e.alarme ? 'aviso' : ''}><time>{hora(e.em)}</time><span>{e.texto}</span></li>)}</ul>
          : <p className="sub">{b.eventos ? 'Nada registrado.' : unidade === 'day' ? 'Os horários ficam guardados por 10 dias; depois, só os totais.' : 'Para ver os horários, escolha 7 ou 30 dias.'}</p>}
      </div>
      <details>
        <summary>Ver em tabela</summary>
        <table className="tabela"><thead><tr><th>Período</th><th>Visitas</th><th>Limpezas</th></tr></thead><tbody>{[...r.barras].reverse().map((x) => <tr key={x.inicio.getTime()}><td>{tituloDaBarra(x, unidade, x === atual)}</td><td>{x.visitas}</td><td>{x.limpezas}</td></tr>)}</tbody></table>
      </details>
    </>,
  );
}
