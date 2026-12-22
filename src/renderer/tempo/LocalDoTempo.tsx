// Meu perfil: Meu local, o lugar de cada um (guardado como local_tempo). Sem escolher, vale o da casa; com um local,
// o tempo (Casa e página do Tempo) e os cinemas perto (Lazer) seguem ele. Procura cidade, bairro, rua ou endereço, ou marca no mapa (clique, ou o centro do mapa
// pelo teclado); o ponto marcado só vale depois de "Usar este local".
import { useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import { t } from '../idioma';
import { tb } from '../rico';

export interface Local {
  nome: string;
  regiao: string;
  latitude: number;
  longitude: number;
  fuso: string;
}

// O mapa cinza-escuro da Esri (fundo e, por cima, os nomes), que combina com o fundo do Solar e não pede chave (a
// CARTO pede, fora de um site). Sem link na atribuição: um clique nele abriria o site dentro da janela.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const MAPA = `${ESRI}/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`;
const NOMES = `${ESRI}/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`;
const ATRIBUICAO = t('© Esri, HERE, Garmin, OpenStreetMap');
const COMECO: [number, number] = [-15, -50]; // sem local escolhido: o mapa começa longe, no meio do continente
const alfinete = (classe: string) => L.divIcon({ className: `local-alfinete ${classe}`, iconSize: [18, 18], iconAnchor: [9, 9] });

export default function LocalDoTempo({ local, rede, mudou }: { local: Local | null; rede: boolean; mudou: () => void }) {
  const [texto, setTexto] = useState('');
  const [achados, setAchados] = useState<Local[] | null>(null);
  const [ponto, setPonto] = useState<Local | null>(null); // marcado, ainda não salvo
  const [nomeando, setNomeando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [msg, avisar] = useMensagem();
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const marca = useRef<L.Marker | null>(null);
  const atual = useRef<L.Marker | null>(null);
  const pedido = useRef(0);

  // Marca um ponto e pergunta o nome dele (o último pedido vence).
  const marcar = async (lat: number, lon: number, lugar?: Local) => {
    const m = mapa.current;
    if (!m) return;
    if (!marca.current) marca.current = L.marker([lat, lon], { icon: alfinete('novo'), keyboard: false }).addTo(m);
    else marca.current.setLatLng([lat, lon]);
    avisar('');
    if (lugar) return setPonto(lugar);
    const n = ++pedido.current;
    setNomeando(true);
    setPonto({ nome: t('Ponto no mapa'), regiao: '', latitude: lat, longitude: lon, fuso: 'auto' });
    const r = await chamar<Resposta & { lugar?: Local }>('perfil:local-ponto', lat, lon).catch(() => null);
    if (n !== pedido.current) return;
    setNomeando(false);
    if (r?.ok && r.lugar) setPonto(r.lugar);
  };
  const marcarRef = useRef(marcar);
  marcarRef.current = marcar;

  useEffect(() => {
    if (rede || !caixa.current) return;
    const m = L.map(caixa.current, { attributionControl: false, zoomSnap: 0.5 }).setView(local ? [local.latitude, local.longitude] : COMECO, local ? 10 : 4);
    L.control.attribution({ prefix: false }).addAttribution(ATRIBUICAO).addTo(m);
    L.tileLayer(MAPA, { maxZoom: 16, minZoom: 2 }).addTo(m);
    L.tileLayer(NOMES, { maxZoom: 16, minZoom: 2 }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => void marcarRef.current(e.latlng.lat, e.latlng.lng));
    mapa.current = m;
    // O mapa nasce às vezes sem tamanho (Meu perfil escondido) e aí calcula o centro errado: a cada mudança de
    // tamanho, refaz as contas e volta ao último centro de verdade.
    const el = caixa.current;
    let centro = m.getCenter();
    m.on('moveend', () => {
      if (el.clientWidth) centro = m.getCenter();
    });
    const vigia = new ResizeObserver(() => {
      if (!el.clientWidth) return;
      m.invalidateSize(false);
      m.setView(centro, m.getZoom(), { animate: false });
    });
    vigia.observe(el);
    return () => {
      vigia.disconnect();
      m.remove();
      mapa.current = marca.current = atual.current = null;
    };
  }, [rede]);
  // O local guardado aparece no mapa (um alfinete apagado).
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    atual.current?.remove();
    atual.current = local ? L.marker([local.latitude, local.longitude], { icon: alfinete('atual'), keyboard: false, interactive: false }).addTo(m) : null;
  }, [local, rede]);

  const procurar = async (e: FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 2) return avisar(t('Escreva pelo menos duas letras do lugar.'), 'erro');
    setOcupado(true);
    avisar('');
    const r = await chamar<Resposta & { lugares?: Local[] }>('perfil:local-buscar', texto).catch((x) => ({ ok: false, mensagem: limparErro(x), lugares: [] }));
    setOcupado(false);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    setAchados(r.lugares || []);
    if (!r.lugares?.length) avisar(t('Nada encontrado com esse nome. Tente a rua com a cidade, ou marque no mapa.'), 'erro');
  };
  // Um lugar da lista: o mapa vai até ele e ela fica marcada (ainda falta "Usar este local").
  const irPara = (l: Local) => {
    mapa.current?.setView([l.latitude, l.longitude], 15);
    marcar(l.latitude, l.longitude, l);
  };
  const escolher = async (l: Local | null) => {
    setOcupado(true);
    const r = await chamar<Resposta>('perfil:local', l).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setOcupado(false);
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      setAchados(null);
      setTexto('');
      setPonto(null);
      marca.current?.remove();
      marca.current = null;
      mudou();
    }
  };
  const centro = () => {
    const c = mapa.current?.getCenter();
    if (c) marcar(c.lat, c.lng);
  };

  return (
    <section className="grupo local-tempo">
      <h3>{t('Meu local')}</h3>
      <p className="sub">{t('O tempo e os cinemas perto seguem o seu local. Sem escolher, vale o da casa.')}</p>
      <div className="local-atual">
        <span>{local ? <>{t('Seu local:')}{' '}<b>{local.nome}</b>{local.regiao && <span className="apagado"> · {local.regiao}</span>}</> : t('Seu local é o da casa.')}</span>
        {local && !rede && <button disabled={ocupado} onClick={() => escolher(null)}>{t('Usar o da casa')}</button>}
      </div>
      {!rede && (
        <>
          <form className="local-busca" onSubmit={procurar}>
            <input data-campo="local-busca" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t('Cidade, bairro, rua ou endereço')} aria-label={t('Procurar cidade, bairro, rua ou endereço')} autoComplete="off" spellCheck={false} />
            <button type="submit" disabled={ocupado || !texto.trim()}>{t('Procurar')}</button>
          </form>
          {achados && achados.length > 0 && (
            <ul className="local-achados">
              {achados.map((l) => (
                <li key={`${l.latitude},${l.longitude}`}>
                  <button disabled={ocupado} onClick={() => irPara(l)}><b>{l.nome}</b><span className="apagado">{l.regiao}</span></button>
                </li>
              ))}
            </ul>
          )}
          <p className="sub local-dica">{tb('Ou clique no mapa para marcar o lugar. Pelo teclado: com o mapa em foco, as setas movem e + e − aproximam; depois, <i>Marcar o centro do mapa</i>.')}</p>
          <div className="local-mapa-caixa">
            <div ref={caixa} className="local-mapa" tabIndex={0} aria-label={t('Mapa para escolher o seu local')} />
            <span className="local-mira" aria-hidden="true" />
          </div>
          <div className="local-ponto">
            <span>
              {ponto ? <>{t('Marcado:')} <b>{ponto.nome}</b>{ponto.regiao && <span className="apagado"> · {ponto.regiao}</span>}<span className="apagado"> · {ponto.latitude.toFixed(4)}, {ponto.longitude.toFixed(4)}</span>{nomeando && <span className="apagado">{' '}{t('(procurando o nome...)')}</span>}</> : <span className="apagado">{t('Nenhum ponto marcado.')}</span>}
            </span>
            <button onClick={centro} disabled={ocupado}>{t('Marcar o centro do mapa')}</button>
            <button className="primario" disabled={!ponto || ocupado} onClick={() => ponto && escolher(ponto)}>{t('Usar este local')}</button>
          </div>
        </>
      )}
      <Msg m={msg} />
    </section>
  );
}
