// O protetor de tela com a música: tocando o Spotify num computador, com os gráficos do som ligados e o "Protetor de
// tela com a música" marcado (Meu perfil ou o equalizador do Spotify no celular), o protetor deixa de trocar de tela e fica só com os
// gráficos em tela cheia, a música no canto de baixo à esquerda e os dois próximos compromissos à direita.
import { useEffect, useMemo, useState } from 'react';
import { Icone } from '../comum';
import { useAgenda, useAgora } from '../agenda/dados';
import { chamar, type Resposta } from '../solar';
import type { EstadoSpotify } from './PaginaSpotify';
import Visualizador, { useSomEscolhido, type Estilo } from './Visualizador';
import { t, LOCAL } from '../idioma';

const LER_MS = 10e3;
const SEMANA_MS = 7 * 864e5;

const hm = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });
const quando = (ms: number) => {
  const d = new Date(ms);
  const hoje = new Date();
  const amanha = new Date(hoje.getTime() + 864e5);
  const dia = d.toDateString() === hoje.toDateString() ? t('Hoje') : d.toDateString() === amanha.toDateString() ? t('Amanhã') : d.toLocaleDateString(LOCAL, { weekday: 'short', day: 'numeric' }).replace('.', '');
  return `${dia}, ${hm(ms)}`;
};

// O que toca, se for para o protetor mostrar a música: lido a cada 10 s enquanto o protetor está aberto.
export function useSomNoProtetor(): { som: EstadoSpotify; estilo: Estilo } | null {
  const [som, setSom] = useState<(Resposta & EstadoSpotify) | null>(null);
  const escolha = useSomEscolhido().som;
  const querido = Boolean(escolha?.graficosDoSom && escolha.somNoProtetor);
  useEffect(() => {
    if (!querido) return setSom(null);
    let vivo = true;
    const ler = () => void chamar<Resposta & EstadoSpotify>('spotify:ler').then((r) => vivo && setSom(r), () => {});
    ler();
    const relogio = setInterval(ler, LER_MS);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, [querido]);
  return escolha && som?.ok && som.tocando && som.musica && som.aparelho?.tipo === 'Computer' ? { som, estilo: escolha.estiloDoSom } : null;
}

function Proximos() {
  const agora = useAgora();
  const de = useMemo(() => {
    const d = new Date(agora);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, [Math.floor(agora / 864e5)]); // eslint-disable-line react-hooks/exhaustive-deps
  const { dados } = useAgenda(de, de + SEMANA_MS);
  const agoraMs = Date.now();
  const proximos = (dados?.eventos || [])
    .filter((e) => !e.diaTodo && !e.cancelado && !e.recusado && e.fim > agoraMs)
    .sort((a, b) => a.inicio - b.inicio)
    .slice(0, 2);
  if (!proximos.length) return null;
  return (
    <ul className="protetor-som-agenda">
      {proximos.map((e) => (
        <li key={e.id}>
          <small>{e.inicio <= agoraMs ? t('Agora, até {hm}', { hm: hm(e.fim) }) : quando(e.inicio)}</small>
          <b>{e.titulo}</b>
        </li>
      ))}
    </ul>
  );
}

export default function ProtetorDoSom({ som, estilo, agora }: { som: EstadoSpotify; estilo: Estilo; agora: number }) {
  return (
    <div className="protetor-som">
      <Visualizador ligado estilo={estilo} forca="cheio" />
      <div className="protetor-relogio">{hm(agora)}</div>
      <div className="protetor-som-rodape">
        <div className="protetor-som-musica">
          {som.capaPequena || som.capa ? <img src={som.capaPequena || som.capa || ''} alt="" /> : <span className="protetor-som-sem-capa"><Icone nome="som" /></span>}
          <span>
            <b>{som.musica}</b>
            <small>{som.artistas}</small>
          </span>
        </div>
        <Proximos />
      </div>
    </div>
  );
}
