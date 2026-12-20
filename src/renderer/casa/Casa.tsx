// Casa: o painel do mordomo no computador. Relógio, tempo e o que pede atenção; os aparelhos ficam em Dispositivos.
import { useEffect, useState } from 'react';
import { Carregando, Icone, Msg, type NomeIcone } from '../comum';
import { ABERTURAS, ligado, podeComandar, textoEstado, type Item } from './aparelhos';
import { useCasa, type Previsao } from './loja';

const horaMinuto = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function Relogio({ nome }: { nome: string }) {
  const [hora, marcar] = useState(() => horaMinuto(new Date()));
  useEffect(() => {
    const t = setInterval(() => marcar(horaMinuto(new Date())), 1000);
    return () => clearInterval(t);
  }, []);
  const d = new Date();
  const h = d.getHours();
  const data = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <div className="casa-hora">{hora}</div>
      <div className="casa-data">{data[0].toUpperCase() + data.slice(1)}</div>
      <div className="casa-ola">{h < 5 || h >= 18 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde'}{nome && `, ${nome}`}</div>
    </>
  );
}

const CONDICOES: Record<string, [NomeIcone, string]> = {
  sunny: ['sol', 'Ensolarado'], 'clear-night': ['lua', 'Céu limpo'], partlycloudy: ['nuvem', 'Parcialmente nublado'], cloudy: ['nuvem', 'Nublado'],
  fog: ['nuvem', 'Neblina'], rainy: ['chuva', 'Chuva'], pouring: ['chuva', 'Chuva forte'], snowy: ['nuvem', 'Neve'], 'snowy-rainy': ['chuva', 'Chuva com neve'], hail: ['chuva', 'Granizo'],
  lightning: ['tempestade', 'Raios'], 'lightning-rainy': ['tempestade', 'Tempestade'], windy: ['vento', 'Ventando'], 'windy-variant': ['vento', 'Ventando'], exceptional: ['nuvem', 'Tempo severo'],
};
function Tempo({ t }: { t: Previsao }) {
  const [ic, nome] = CONDICOES[t.condicao] || ['nuvem', ''];
  const horas = t.horas.filter((h) => new Date(h.quando).getTime() > Date.now());
  const chuva = horas.slice(0, 12).find((h) => h.chuva >= 0.5); // a partir de 0,5 mm na hora conta como chuva
  return (
    <div className="casa-tempo">
      <div className="tempo-agora"><Icone nome={ic} /><span className="tempo-graus">{Number.isFinite(t.temperatura) && `${Math.round(t.temperatura)}°`}</span><span className="sub">{nome}</span></div>
      {chuva && <p className="aviso">Chuva provável às {horaMinuto(new Date(chuva.quando))}</p>}
      <div className="tempo-horas">
        {horas.slice(0, 6).map((h) => <span key={h.quando}><small>{new Date(h.quando).getHours()}h</small><Icone nome={(CONDICOES[h.condicao] || ['nuvem'])[0]} />{Math.round(h.temperatura)}°</span>)}
      </div>
    </div>
  );
}

type Linha = [Item, NomeIcone, string];
const aberto = (i: Item) => (i.dominio === 'binary_sensor' && ABERTURAS.includes(i.classe) && i.estado === 'on') || (i.dominio === 'cover' && i.estado === 'open') || (i.dominio === 'lock' && i.estado === 'unlocked' && !i.naPorta);
const pilhaFraca = (i: Item) => i.dominio === 'sensor' && i.classe === 'battery' && i.estado !== '' && Number(i.estado) <= 20;

function Agora() {
  const casa = useCasa();
  const itens = [...casa.itens.values()].map(casa.visto).filter((i) => i.disponivel);
  const acesas = itens.filter((i) => i.dominio === 'light' && ligado(i));
  const atencao: Linha[] = [
    ...itens.filter(aberto).map((i): Linha => [i, i.dominio === 'lock' ? 'cadeado' : 'porta', textoEstado(i)]),
    ...itens.filter((i) => i.dominio === 'caixa' && i.pet?.alarmes?.length).map((i): Linha => [i, 'pata', i.pet!.alarmes!.join(', ')]),
    ...itens.filter(pilhaFraca).map((i): Linha => [i, 'bateria', `${i.estado}%`]),
  ];
  // Todas as luzes, não só as que a nuvem diz que estão acesas (o estado dela atrasa).
  const apagarTudo = () => [...casa.itens.values()].forEach((i) => i.dominio === 'light' && podeComandar(i) && casa.comandar(i.id, false));
  return (
    <section className="casa-agora">
      <h3>Agora na casa</h3>
      <div className="quem">{casa.moradores.map((m) => <span key={m.id} className={m.emCasa ? 'em-casa' : ''}>{m.nome} · {m.emCasa ? 'em casa' : 'fora'}</span>)}</div>
      {acesas.length || atencao.length ? (
        <ul>
          {acesas.length > 0 && <li><Icone nome="lampada" /><span>{acesas.length === 1 ? `${acesas[0].nome} acesa` : `${acesas.length} luzes acesas`}</span>{acesas.some(podeComandar) && <button id="casa-apagar" onClick={apagarTudo}>Apagar tudo</button>}</li>}
          {atencao.map(([i, ic, texto]) => <li key={i.id} className="atencao"><Icone nome={ic} /><span>{i.nome}</span><small>{texto}</small></li>)}
        </ul>
      ) : <p className="sub">Tudo em ordem.</p>}
    </section>
  );
}

export default function Casa({ nome }: { nome: string }) {
  const casa = useCasa();
  useEffect(() => {
    const t = setInterval(() => casa.ativa && casa.carregarTempo(), 15 * 60e3);
    return () => clearInterval(t);
  }, [casa]);
  if (casa.lendo) return <div className="tela" data-tela="casa"><Carregando /></div>;
  return (
    <div className="tela" data-tela="casa">
      <div className="casa-painel">
        <div className="casa-topo">
          <div><Relogio nome={nome} />{casa.tempo && <Tempo t={casa.tempo} />}</div>
          {casa.carregada && <Agora />}
        </div>
        <Msg m={casa.msg} />
      </div>
    </div>
  );
}
