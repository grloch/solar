// Gráfico de uso do banheiro (visitas) ou do pote (refeições) dos pets, por dia, semana ou mês. Clicar numa barra
// mostra o que aconteceu.
import { useEffect, useState } from 'react';
import { Carregando } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { PERIODOS, barras, barrasPote, numero, plural, rotuloDaBarra, tituloDaBarra, type Barra, type DadosPote, type DadosUso, type Unidade } from './uso';
import { t, LOCAL } from '../idioma';

const POR: Record<Unidade, string> = { day: 'dia', week: 'semana', month: t('mês') };
const hora = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });

type Dados = DadosUso | DadosPote;
const ehPote = (d: Dados): d is DadosPote => 'somas' in d;
const NOMES = {
  banheiro: { valor: [t('visita'), t('visitas')], extra: [t('limpeza'), t('limpezas')], titulo: t('Visitas'), aparelho: t('deste banheiro') },
  pote: { valor: [t('refeição'), t('refeições')], extra: [t('porção'), t('porções')], titulo: t('Refeições'), aparelho: t('deste pote') },
};

// estado: mudou, lê de novo. aoLer: o que a central contou, para o resumo da página.
export default function UsoPet<T extends Dados>({ id, estado, aoLer }: { id: string; estado: string; aoLer: (u: T) => void }) {
  const [periodo, setPeriodo] = useState(PERIODOS[0]);
  const [lido, setLido] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [escolhida, escolher] = useState<number | null>(null); // o começo da barra
  const { unidade, n } = periodo;
  useEffect(() => {
    let saiu = false;
    const buscar = () =>
      chamar<Resposta & T>('casa:pet-uso', id).then(
        (r) => {
          if (saiu) return;
          setErro(r.ok ? '' : r.mensagem || t('Sem resposta da casa.'));
          if (!r.ok) return;
          setLido(r);
          aoLer(r);
        },
        (e) => void (saiu || setErro(limparErro(e))),
      );
    buscar();
    const relogio = setInterval(buscar, 60e3);
    return () => {
      saiu = true;
      clearInterval(relogio);
    };
  }, [id, estado, aoLer]);

  const topo = (
    <div className="uso-topo">
      <h3>{t('Uso')}</h3>
      <div className="agrupar" role="group" aria-label={t('Período')}>{PERIODOS.map((p) => <button key={p.id} data-periodo={p.id} aria-pressed={p === periodo} className={p === periodo ? 'ativo' : ''} onClick={() => { setPeriodo(p); escolher(null); }}>{p.nome}</button>)}</div>
    </div>
  );
  const cartao = (miolo: React.ReactNode, comTopo = true) => <section id="pet-uso" className="perfil-cartao">{comTopo ? topo : <h3>{t('Uso')}</h3>}{miolo}</section>;
  if (erro) return cartao(<p className="sub">{t('Não deu para ler o uso: {erro}', { erro })}</p>);
  if (!lido) return cartao(<Carregando />);
  const pote = ehPote(lido);
  const nomes = NOMES[pote ? 'pote' : 'banheiro'];
  if (!lido.registrando) return cartao(<p className="sub">{t('A casa ainda não registra o uso {aparelho}. O registro começa alguns minutos depois de a casa ser atualizada, e o gráfico aparece aqui.', { aparelho: nomes.aparelho })}</p>, false);

  const r = pote ? barrasPote(lido, unidade, n) : barras(lido, unidade, n);
  const atual = r.barras[n - 1];
  const i = Math.max(0, escolhida === null ? n - 1 : r.barras.findIndex((b) => b.inicio.getTime() === escolhida));
  const b = r.barras[i];
  const max = 2 * Math.ceil(Math.max(4, ...r.barras.map((x) => x.valor), r.mediaAntes ?? 0) / 2); // par: a marca do meio é um número inteiro
  const marcas = [0, max / 2, max];
  const variacao = r.mediaAntes ? Math.round(((r.media - r.mediaAntes) / r.mediaAntes) * 100) : null;
  const visitas = (x: number) => plural(x, nomes.valor[0], nomes.valor[1]);
  // Refeições trazidas de antes do Solar não têm as porções.
  const segundo = (x: Barra) => (pote && x.valor && !x.extra ? t('porções sem registro') : plural(x.extra, nomes.extra[0], nomes.extra[1]));
  const problemas = (x: Barra) => (x.alarmes ? `, ${plural(x.alarmes, t('problema'), t('problemas'))}` : '');
  return cartao(
    <>
      <p>
        {tituloDaBarra(atual, unidade, true)}: {visitas(atual.valor)}. {t('Média de {media} por {unidade}', { media: numero(r.media), unidade: POR[unidade] })}
        {r.mediaAntes === null
          ? '.'
          : variacao === null
            ? t(', contra {numero} no período anterior (linha tracejada).', { numero: numero(r.mediaAntes) })
            : variacao === 0
              ? t(', igual à do período anterior (linha tracejada).')
              : variacao > 0
                ? t(', {p}% a mais que no período anterior (linha tracejada).', { p: Math.abs(variacao) })
                : t(', {p}% a menos que no período anterior (linha tracejada).', { p: Math.abs(variacao) })}
      </p>
      <div className="uso-grafico" role="group" aria-label={t('{titulo} por {v}, {nome}', { titulo: nomes.titulo, v: POR[unidade], nome: periodo.nome })}>
        <div className="uso-eixo" aria-hidden="true">{marcas.map((m) => <span key={m} style={{ bottom: `${(m / max) * 100}%` }}>{m}</span>)}</div>
        <div className="uso-area">
          {marcas.map((m) => <div key={m} className="uso-linha" style={{ bottom: `${(m / max) * 100}%` }} />)}
          {r.mediaAntes !== null && <div className="uso-antes" style={{ bottom: `${(r.mediaAntes / max) * 100}%` }} />}
          <div className="uso-colunas">
            {r.barras.map((x, k) => {
              const titulo = `${tituloDaBarra(x, unidade, x === atual)}: ${visitas(x.valor)}, ${segundo(x)}${problemas(x)}`;
              return (
                <button key={x.inicio.getTime()} className={`${k === i ? 'escolhida' : ''}${x.alarmes ? ' com-alarme' : ''}`} aria-pressed={k === i} aria-label={titulo} onClick={() => escolher(x.inicio.getTime())}>
                  <span className="uso-barra" style={{ height: `${(x.valor / max) * 100}%` }} />
                  <span className={`uso-dica ${k < n / 3 ? 'esq' : k >= (n * 2) / 3 ? 'dir' : ''}`} aria-hidden="true">{titulo}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="uso-rotulos" aria-hidden="true">{r.barras.map((x, k) => <span key={x.inicio.getTime()}>{rotuloDaBarra(x, k, n, unidade)}</span>)}</div>
      </div>
      <div className="uso-detalhe">
        <b>{tituloDaBarra(b, unidade, b === atual)}</b> · {visitas(b.valor)} · {segundo(b)}{b.alarmes > 0 && <> · <span className="aviso">{plural(b.alarmes, t('problema na entrega'), t('problemas na entrega'))}</span></>}
        {b.eventos?.length ? <ul className="uso-eventos">{b.eventos.map((e) => <li key={`${e.em}${e.texto}`} className={e.alarme ? 'aviso' : ''}><time>{hora(e.em)}</time><span>{e.texto}</span></li>)}</ul>
          : <p className="sub">{b.eventos ? t('Nada registrado.') : unidade === 'day' ? t('Os horários ficam guardados por 10 dias; depois, só os totais.') : t('Para ver os horários, escolha 7 ou 30 dias.')}</p>}
      </div>
      <details>
        <summary>{t('Ver em tabela')}</summary>
        <table className="tabela"><thead><tr><th>{t('Período')}</th><th>{nomes.titulo}</th><th>{pote ? t('Porções') : t('Limpezas')}</th>{pote && <th>{t('Problemas')}</th>}</tr></thead><tbody>{[...r.barras].reverse().map((x) => <tr key={x.inicio.getTime()}><td>{tituloDaBarra(x, unidade, x === atual)}</td><td>{x.valor}</td><td>{x.extra}</td>{pote && <td>{x.alarmes}</td>}</tr>)}</tbody></table>
      </details>
    </>,
  );
}
