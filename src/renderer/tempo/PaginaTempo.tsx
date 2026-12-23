// A página do Tempo, trazida da tela do tempo do mordomo: agora (temperatura, umidade, vento, UV, nascer e pôr do
// sol), as próximas 24 horas num gráfico de temperatura, vento e chuva (clicar numa hora mostra os detalhes; as
// camadas ligam e desligam nos botões à direita) e os próximos dias (clicar num dia leva o gráfico até ele).
// Abaixo, o calendário dos próximos 30 dias. A Casa mostra o resumo e abre esta página.
import { useEffect, useMemo, useState } from 'react';
import { Carregando, Icone, Tela, Topo, type NomeIcone } from '../comum';
import { chamar, type Resposta } from '../solar';
import type { Hora, Previsao } from '../casa/loja';
import { iconeDe, nomeDe } from './condicoes';
import Calendario30, { type Dia30 } from './Calendario30';
import { t, LOCAL } from '../idioma';

const RELE_MS = 10 * 60e3; // a central renova a previsão a cada 10 min
const ANTIGO_MS = 60 * 60e3; // 1 h sem chegar nada novo: a previsão não está atualizando
const JANELA = 24; // horas no gráfico

const mesmoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const num = (v: number, casas = 1) => v.toLocaleString(LOCAL, { maximumFractionDigits: casas });
const mm = (v?: number) => `${num(v ?? 0)} mm`;
const hora = (d: Date) => d.toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const diaCurto = (d: Date) => {
  const texto = d.toLocaleDateString(LOCAL, { weekday: 'short' }).replace('.', '');
  return texto[0].toUpperCase() + texto.slice(1);
};
function nomeDia(d: Date, hoje: Date) {
  if (mesmoDia(d, hoje)) return t('Hoje');
  const amanha = new Date(hoje);
  amanha.setDate(hoje.getDate() + 1);
  return mesmoDia(d, amanha) ? t('Amanhã') : diaCurto(d);
}

// Camadas do gráfico, de cima para baixo, cada uma na sua faixa de altura e na sua cor (os valores vão escritos
// nos pontos, sem eixo): temperatura e vento em linha, chuva em barras. As ligadas ficam guardadas.
type Metrica = 'temp' | 'vento' | 'chuva';
const METRICAS: { key: Metrica; nome: string; icone: NomeIcone; cor: string }[] = [
  { key: 'temp', nome: t('Temperatura'), icone: 'sol', cor: '#f0a35e' },
  { key: 'vento', nome: t('Vento'), icone: 'vento', cor: '#b0bec5' },
  { key: 'chuva', nome: t('Chuva'), icone: 'chuva', cor: '#4a8fe0' },
];
const GUARDA = 'tempo.camadas';
const guardadas = (): Metrica[] => {
  try {
    const v = JSON.parse(localStorage.getItem(GUARDA) || '');
    return Array.isArray(v) ? v.filter((x) => METRICAS.some((m) => m.key === x)) : ['temp', 'vento', 'chuva'];
  } catch {
    return ['temp', 'vento', 'chuva'];
  }
};
const valor = (h: Hora, m: Metrica) => (m === 'temp' ? h.temperatura : m === 'chuva' ? h.chuva ?? 0 : h.vento ?? 0);

export default function PaginaTempo() {
  const [tempo, setT] = useState<Previsao | null | undefined>(undefined);
  const [trinta, setTrinta] = useState<{ dias: Dia30[] | null; em: number | null }>({ dias: null, em: null });
  useEffect(() => {
    let vivo = true;
    const ler = () => chamar<Resposta & { tempo?: Previsao | null }>('casa:tempo').then((r) => vivo && setT((r.ok && r.tempo) || null), () => vivo && setT(null));
    ler();
    const i = setInterval(ler, RELE_MS);
    chamar<Resposta & { dias: Dia30[]; em: number | null }>('tempo:30').then(
      (r) => vivo && setTrinta(r.ok ? { dias: r.dias, em: r.em } : { dias: [], em: null }),
      () => vivo && setTrinta({ dias: [], em: null }),
    );
    return () => {
      vivo = false;
      clearInterval(i);
    };
  }, []);

  const [ligadas, setLigadas] = useState<Metrica[]>(guardadas);
  const alternar = (m: Metrica) => {
    const novas = ligadas.includes(m) ? ligadas.filter((x) => x !== m) : [...ligadas, m];
    setLigadas(novas);
    localStorage.setItem(GUARDA, JSON.stringify(novas));
  };
  const [inicio, setInicio] = useState(0);
  const [sel, setSel] = useState(0);
  // Só as horas que ainda vêm (a hora corrente entra).
  const futuras = useMemo(() => (tempo?.horas || []).filter((h) => new Date(h.quando).getTime() > Date.now() - 3_600_000), [tempo]);

  if (tempo === undefined) return <Tela id="tempo"><Topo><h2>{t('Tempo')}</h2></Topo><Carregando /></Tela>;
  if (!tempo)
    return (
      <Tela id="tempo">
        <Topo><h2>{t('Tempo')}</h2></Topo>
        <p className="apagado">{t('A central ainda não tem uma previsão do tempo. Ela vem da integração de clima da casa (a Met.no já vem na instalação).')}</p>
      </Tela>
    );

  const agora = new Date();
  const camadas = METRICAS.filter((m) => ligadas.includes(m.key));
  const janela = futuras.slice(inicio, inicio + JANELA);
  const atual = janela[Math.min(sel, janela.length - 1)];
  const dias = tempo.dias || [];
  const unidade = tempo.unidadeVento || 'km/h';
  // O sol do dia da hora escolhida no gráfico (o de hoje fica no topo).
  const solDoAtual = atual ? dias.find((d) => mesmoDia(new Date(d.quando), new Date(atual.quando))) : undefined;
  const antigo = tempo.em != null && Date.now() - tempo.em > ANTIGO_MS;
  const nasce = tempo.nasce ? new Date(tempo.nasce) : null;
  const poe = tempo.poe ? new Date(tempo.poe) : null;

  // Cada camada ligada ganha uma faixa igual da altura (em %). Dentro dela: temperatura entre a mínima e a máxima;
  // chuva e vento a partir de zero, com teto mínimo de 1 mm e 20 km/h, para garoa e brisa não parecerem muito.
  function escala(m: Metrica) {
    const k = camadas.findIndex((c) => c.key === m);
    const topo = (k / camadas.length) * 100;
    const base = ((k + 1) / camadas.length) * 100;
    const vals = janela.map((h) => valor(h, m));
    const lo = m === 'temp' ? Math.min(...vals) : 0;
    const hi = Math.max(...vals, m === 'chuva' ? 1 : m === 'vento' ? 20 : -Infinity);
    // Folga em cima para o número; embaixo, um respiro quando há faixa abaixo (os valores dela ficam acima dos pontos).
    const alto = topo + Math.min(15, (base - topo) * 0.4);
    const baixo = base - (k < camadas.length - 1 ? Math.min(11, (base - topo) * 0.3) : 3);
    return { base: baixo, y: (v: number) => baixo - ((v - lo) / Math.max(hi - lo, 1)) * (baixo - alto) };
  }
  const meio = (i: number) => `${((i + 0.5) / janela.length) * 100}%`;

  function irParaDia(d: Date) {
    const i = futuras.findIndex((h) => mesmoDia(new Date(h.quando), d));
    if (i < 0) return;
    // O gráfico vai até o fim das horas que existem; a seleção cai ao meio-dia, se houver.
    const ini = Math.max(0, Math.min(i, futuras.length - JANELA));
    setInicio(ini);
    const meioDia = futuras.findIndex((h) => {
      const x = new Date(h.quando);
      return mesmoDia(x, d) && x.getHours() === 12;
    });
    setSel(Math.max(0, (meioDia >= 0 ? meioDia : i) - ini));
  }

  return (
    <Tela id="tempo">
      <Topo>
        <div className="tempo-cabecalho">
          <h2>{t('Tempo')}{tempo.lugar && <span className="tempo-lugar"> · {tempo.lugar}</span>}</h2>
          <div className="tempo-bloco">
            <Icone nome={iconeDe(tempo.condicao)} />
            <div className="tempo-linhas"><b className="tempo-temperatura">{Math.round(tempo.temperatura)}°</b><span>{nomeDe(tempo.condicao)}</span></div>
          </div>
          <div className="tempo-linhas apagado">
            {tempo.umidade != null && <span>{t('umidade {round}%', { round: Math.round(tempo.umidade) })}</span>}
            {tempo.vento != null && <span>{t('vento {n} {unidade}', { n: Math.round(tempo.vento), unidade })}{tempo.uv != null && <> · UV {Math.round(tempo.uv)}</>}</span>}
          </div>
          {nasce && poe && (
            <div className="tempo-linhas apagado">
              <span className="tempo-bloco pequeno"><Icone nome="sol" /> {t('nasce {hora}', { hora: hora(nasce) })}</span>
              <span className="tempo-bloco pequeno"><Icone nome="lua" />{' '}{t('pôr {hora}', { hora: hora(poe) })}</span>
            </div>
          )}
          {antigo && <span className="tempo-antigo">{t('previsão de {quando}', { quando: new Date(tempo.em!).toLocaleString(LOCAL, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) })}</span>}
        </div>
      </Topo>

      {/* A previsão ocupa a altura da tela; o calendário de 30 dias fica embaixo. */}
      <div className="tempo-pagina">
        <div className="tempo-barra">
          {atual && (
            <div className="tempo-detalhe">
              <span className="tempo-quando">{nomeDia(new Date(atual.quando), agora)}, {new Date(atual.quando).getHours()}h</span>
              <Icone nome={iconeDe(atual.condicao)} />
              <b>{Math.round(atual.temperatura)}°</b>
              <span className="apagado">{t('chuva {mm} · vento {round} {unidade}', { mm: mm(atual.chuva), round: Math.round(atual.vento ?? 0), unidade })}</span>
              {solDoAtual?.nasce && solDoAtual.poe && <span className="apagado tempo-sol-dia"><Icone nome="sol" /> {t('nasce {hora}', { hora: hora(new Date(solDoAtual.nasce)) })} <Icone nome="lua" /> {t('pôr {hora}', { hora: hora(new Date(solDoAtual.poe)) })}</span>}
            </div>
          )}
          <div className="tempo-camadas" role="group" aria-label={t('Camadas do gráfico')}>
            {METRICAS.map((m) => {
              const on = ligadas.includes(m.key);
              return (
                <button key={m.key} className={`tempo-camada ${on ? 'ativo' : ''}`} style={on ? { color: m.cor } : undefined} onClick={() => alternar(m.key)} aria-label={m.nome} title={m.nome} aria-pressed={on}>
                  <Icone nome={m.icone} />
                </button>
              );
            })}
          </div>
        </div>

        {!janela.length ? <p className="apagado">{t('Sem a previsão por hora agora.')}</p> : (
          <div className="tempo-horas-grafico">
            <div className="tempo-grafico" aria-hidden="true">
              {camadas.map(({ key: m, cor }) => {
                const { y, base } = escala(m);
                if (m === 'chuva')
                  return janela.map((h, i) => {
                    const v = valor(h, m);
                    if (v <= 0) return null;
                    const topo = Math.min(y(v), base - 1.5); // a garoa mínima ganha um traço visível
                    return (
                      <span key={`c${h.quando}`}>
                        <span className={`tempo-barra-chuva ${i === sel ? 'sel' : ''}`} style={{ left: meio(i), top: `${topo}%`, height: `${base - topo}%`, background: cor }} />
                        {v >= 0.1 && (i === sel || i % 2 === 0) && <span className={`tempo-rotulo ${i === sel ? 'sel' : ''}`} style={{ left: meio(i), top: `${topo}%` }}>{num(v)}</span>}
                      </span>
                    );
                  });
                return (
                  <span key={m}>
                    <svg className="tempo-svg" viewBox={`0 0 ${janela.length} 100`} preserveAspectRatio="none">
                      <polyline className="tempo-linha" style={{ stroke: cor }} points={janela.map((h, i) => `${i + 0.5},${y(valor(h, m))}`).join(' ')} />
                    </svg>
                    {janela.map((h, i) => {
                      if (i !== sel && i % 3 !== 0) return null;
                      const v = valor(h, m);
                      return (
                        <span key={h.quando}>
                          <span className={`tempo-ponto ${i === sel ? 'sel' : ''}`} style={{ left: meio(i), top: `${y(v)}%`, background: i === sel ? undefined : cor }} />
                          <span className={`tempo-rotulo ${i === sel ? 'sel' : ''}`} style={{ left: meio(i), top: `${y(v)}%` }}>{m === 'temp' ? `${Math.round(v)}°` : Math.round(v)}</span>
                        </span>
                      );
                    })}
                  </span>
                );
              })}
            </div>
            <div className="tempo-colunas">
              {janela.map((h, i) => {
                const d = new Date(h.quando);
                return (
                  <button key={h.quando} className={`tempo-coluna ${i === sel ? 'sel' : ''}`} onClick={() => setSel(i)} aria-pressed={i === sel} aria-label={t('{nomeDia}, {getHours}h: {round} graus, {nomeDe}', { nomeDia: nomeDia(d, agora), getHours: d.getHours(), round: Math.round(h.temperatura), nomeDe: nomeDe(h.condicao) })}>
                    {/* a meia-noite marca a virada do dia */}
                    <span className={`tempo-hora ${d.getHours() === 0 ? 'virada' : ''}`}>{d.getHours() === 0 ? diaCurto(d) : i % 3 === 0 || i === sel ? `${d.getHours()}h` : ''}</span>
                    <Icone nome={iconeDe(h.condicao)} />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Dias: máxima, mínima, chuva e vento; com horas na previsão, o clique leva o gráfico até o dia. */}
        {dias.length > 0 && (
          <div className="tempo-dias">
            {dias.map((d) => {
              const data = new Date(d.quando);
              const temHoras = futuras.some((h) => mesmoDia(new Date(h.quando), data));
              const ativo = atual && mesmoDia(new Date(atual.quando), data);
              return (
                <button key={d.quando} className={`tempo-dia ${ativo ? 'ativo' : ''} ${temHoras ? '' : 'sem-horas'}`} onClick={() => irParaDia(data)} disabled={!temHoras} title={temHoras ? t('Ver as horas desse dia no gráfico') : t('Sem previsão por hora para esse dia')}>
                  <span className="tempo-linha-dia">
                    <span className="apagado">{nomeDia(data, agora)}</span>
                    <Icone nome={iconeDe(d.condicao)} />
                    <b>{Math.round(d.max)}°</b>
                    <span className="apagado">{Math.round(d.min)}°</span>
                  </span>
                  <small>{(d.chuva ?? 0) >= 0.1 ? mm(d.chuva) : t('sem chuva')} · {Math.round(d.vento ?? 0)} {unidade}</small>
                  {d.nasce && d.poe && <small className="tempo-sol-dia"><Icone nome="sol" /> {hora(new Date(d.nasce))} <Icone nome="lua" /> {hora(new Date(d.poe))}</small>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Calendario30 dias={trinta.dias} em={trinta.em} />
    </Tela>
  );
}
