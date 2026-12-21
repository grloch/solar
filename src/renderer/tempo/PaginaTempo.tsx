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

const RELE_MS = 10 * 60e3; // a central renova a previsão a cada 10 min
const ANTIGO_MS = 60 * 60e3; // 1 h sem chegar nada novo: a previsão não está atualizando
const JANELA = 24; // horas no gráfico

const mesmoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const num = (v: number, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const mm = (v?: number) => `${num(v ?? 0)} mm`;
const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaCurto = (d: Date) => {
  const t = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  return t[0].toUpperCase() + t.slice(1);
};
function nomeDia(d: Date, hoje: Date) {
  if (mesmoDia(d, hoje)) return 'Hoje';
  const amanha = new Date(hoje);
  amanha.setDate(hoje.getDate() + 1);
  return mesmoDia(d, amanha) ? 'Amanhã' : diaCurto(d);
}

// Camadas do gráfico, de cima para baixo, cada uma na sua faixa de altura e na sua cor (os valores vão escritos
// nos pontos, sem eixo): temperatura e vento em linha, chuva em barras. As ligadas ficam guardadas.
type Metrica = 'temp' | 'vento' | 'chuva';
const METRICAS: { key: Metrica; nome: string; icone: NomeIcone; cor: string }[] = [
  { key: 'temp', nome: 'Temperatura', icone: 'sol', cor: '#f0a35e' },
  { key: 'vento', nome: 'Vento', icone: 'vento', cor: '#b0bec5' },
  { key: 'chuva', nome: 'Chuva', icone: 'chuva', cor: '#4a8fe0' },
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
  const [t, setT] = useState<Previsao | null | undefined>(undefined);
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
  const futuras = useMemo(() => (t?.horas || []).filter((h) => new Date(h.quando).getTime() > Date.now() - 3_600_000), [t]);

  if (t === undefined) return <Tela id="tempo"><Topo><h2>Tempo</h2></Topo><Carregando /></Tela>;
  if (!t)
    return (
      <Tela id="tempo">
        <Topo><h2>Tempo</h2></Topo>
        <p className="apagado">A central ainda não tem uma previsão do tempo. Ela vem da integração de clima da casa (a Met.no já vem na instalação).</p>
      </Tela>
    );

  const agora = new Date();
  const camadas = METRICAS.filter((m) => ligadas.includes(m.key));
  const janela = futuras.slice(inicio, inicio + JANELA);
  const atual = janela[Math.min(sel, janela.length - 1)];
  const dias = t.dias || [];
  const unidade = t.unidadeVento || 'km/h';
  const antigo = t.em != null && Date.now() - t.em > ANTIGO_MS;
  const nasce = t.nasce ? new Date(t.nasce) : null;
  const poe = t.poe ? new Date(t.poe) : null;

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
          <h2>Tempo{t.lugar && <span className="tempo-lugar"> · {t.lugar}</span>}</h2>
          <div className="tempo-bloco">
            <Icone nome={iconeDe(t.condicao)} />
            <div className="tempo-linhas"><b className="tempo-temperatura">{Math.round(t.temperatura)}°</b><span>{nomeDe(t.condicao)}</span></div>
          </div>
          <div className="tempo-linhas apagado">
            {t.umidade != null && <span>umidade {Math.round(t.umidade)}%</span>}
            {t.vento != null && <span>vento {Math.round(t.vento)} {unidade}{t.uv != null && <> · UV {Math.round(t.uv)}</>}</span>}
          </div>
          {nasce && poe && (
            <div className="tempo-linhas apagado">
              <span className="tempo-bloco pequeno"><Icone nome="sol" /> nasce {hora(nasce)}</span>
              <span className="tempo-bloco pequeno"><Icone nome="lua" /> pôr {hora(poe)}</span>
            </div>
          )}
          {antigo && <span className="tempo-antigo">previsão de {new Date(t.em!).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>}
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
              <span className="apagado">chuva {mm(atual.chuva)} · vento {Math.round(atual.vento ?? 0)} {unidade}</span>
            </div>
          )}
          <div className="tempo-camadas" role="group" aria-label="Camadas do gráfico">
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

        {!janela.length ? <p className="apagado">Sem a previsão por hora agora.</p> : (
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
                  <button key={h.quando} className={`tempo-coluna ${i === sel ? 'sel' : ''}`} onClick={() => setSel(i)} aria-pressed={i === sel} aria-label={`${nomeDia(d, agora)}, ${d.getHours()}h: ${Math.round(h.temperatura)} graus, ${nomeDe(h.condicao)}`}>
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
                <button key={d.quando} className={`tempo-dia ${ativo ? 'ativo' : ''} ${temHoras ? '' : 'sem-horas'}`} onClick={() => irParaDia(data)} disabled={!temHoras} title={temHoras ? 'Ver as horas desse dia no gráfico' : 'Sem previsão por hora para esse dia'}>
                  <span className="tempo-linha-dia">
                    <span className="apagado">{nomeDia(data, agora)}</span>
                    <Icone nome={iconeDe(d.condicao)} />
                    <b>{Math.round(d.max)}°</b>
                    <span className="apagado">{Math.round(d.min)}°</span>
                  </span>
                  <small>{(d.chuva ?? 0) >= 0.1 ? mm(d.chuva) : 'sem chuva'} · {Math.round(d.vento ?? 0)} {unidade}</small>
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
