// A ideia geral dos próximos 30 dias, num calendário por mês (semanas de domingo a sábado), como no mordomo: máxima,
// mínima e ícone, com o fundo no tom da previsão. Os 16 primeiros dias são previsão; depois, só tendência ("≈"
// nas temperaturas, ícone deduzido da chance de chuva). Vem do Open-Meteo pelo processo principal (previsao.mjs).
import { Icone } from '../comum';
import { iconeDe, nomeDe } from './condicoes';
import { t, LOCAL, diasDaSemana } from '../idioma';

export interface Dia30 {
  data: string; // AAAA-MM-DD
  max: number | null;
  min: number | null;
  chuva: number | null;
  chance: number | null;
  condicao: string | null;
  tendencia: boolean;
  nasce?: string | null; // o nascer e o pôr do sol (ISO), calculados no main
  poe?: string | null;
}

const SEMANA = diasDaSemana('narrow');
const ANTIGA_MS = 6 * 3_600_000; // renova a cada 3 h; passou disso com folga, está falhando
const dataLocal = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
};
const horaDe = (iso: string) => new Date(iso).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const graus = (v: number | null) => (v == null ? '–' : `${Math.round(v)}°`);
// Nos dias de tendência não há condição: o ícone sai da chance de chuva.
const condicaoDoDia = (d: Dia30) => d.condicao ?? ((d.chance ?? 0) >= 60 ? 'rainy' : (d.chance ?? 0) >= 30 ? 'partlycloudy' : 'sunny');
// O fundo do dia ganha um tom escuro da previsão.
function tom(c: string) {
  if (c.includes('lightning')) return 'tempestade';
  if (c === 'rainy' || c === 'pouring' || c === 'snowy') return 'chuvoso';
  if (c === 'sunny' || c === 'clear-night') return 'ensolarado';
  if (c === 'partlycloudy') return 'parcial';
  return 'nublado';
}

export default function Calendario30({ dias, em }: { dias: Dia30[] | null; em: number | null }) {
  if (!dias) return <p className="apagado tempo30-vazio">{t('Lendo a previsão de 30 dias...')}</p>;
  if (!dias.length) return <p className="apagado tempo30-vazio">{t('Previsão de 30 dias indisponível agora.')}</p>;
  const antiga = em != null && Date.now() - em > ANTIGA_MS;
  // Um bloco por mês, cada um com a sua grade.
  const meses: Dia30[][] = [];
  for (const d of dias) {
    const ultimo = meses[meses.length - 1]; // sem Array.at: o WebView do Chrome 87 não tem
    if (ultimo && ultimo[0].data.slice(0, 7) === d.data.slice(0, 7)) ultimo.push(d);
    else meses.push([d]);
  }
  const iniTendencia = dias.find((d) => d.tendencia);
  return (
    <section className="tempo30">
      <h3>
        {t('Próximos 30 dias')}
        {antiga && <span className="nota">{t('dados de {quando}, sem conseguir atualizar', { quando: new Date(em!).toLocaleString(LOCAL, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) })}</span>}
        {iniTendencia && <span className="nota">{t('a partir de {data}, só tendência (≈)', { data: dataLocal(iniTendencia.data).toLocaleDateString(LOCAL, { day: 'numeric', month: 'numeric' }) })}</span>}
      </h3>
      {meses.map((mes) => {
        const primeiro = dataLocal(mes[0].data);
        const nome = primeiro.toLocaleDateString(LOCAL, { month: 'long' });
        return (
          <div key={mes[0].data} className="tempo30-mes">
            <h4>{nome[0].toUpperCase() + nome.slice(1)}</h4>
            <div className="tempo30-grade">
              {SEMANA.map((l, i) => <span key={i} className="tempo30-semana">{l}</span>)}
              {Array.from({ length: primeiro.getDay() }, (_, i) => <span key={`v${i}`} />)}
              {mes.map((d) => {
                const c = condicaoDoDia(d);
                const dia = dataLocal(d.data);
                return (
                  <div key={d.data} className={`tempo30-dia ${tom(c)} ${d.tendencia ? 'tendencia' : ''} ${d === dias[0] ? 'dia-de-hoje' : ''}`}
                    title={`${dia.toLocaleDateString(LOCAL, { weekday: 'long', day: 'numeric', month: 'long' })}: ${nomeDe(c) || ''}${d.chance != null ? t(', {chance}% de chance de chuva', { chance: d.chance }) : ''}${d.nasce && d.poe ? `. ${t('Sol: nasce {nasce}, pôr {poe}', { nasce: horaDe(d.nasce), poe: horaDe(d.poe) })}` : ''}`}>
                    <span className="tempo30-topo"><span className="tempo30-numero">{dia.getDate()}</span><Icone nome={iconeDe(c)} /></span>
                    <span className="tempo30-temps"><b>{graus(d.max)}</b> <span className="apagado">{graus(d.min)}</span></span>
                    {d.nasce && d.poe && <span className="tempo30-sol" aria-hidden="true"><Icone nome="sol" />{horaDe(d.nasce)}<Icone nome="lua" />{horaDe(d.poe)}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
