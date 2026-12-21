// Casa: o painel do mordomo no computador. Relógio, tempo e o que pede atenção; os aparelhos ficam em Dispositivos.
import { useEffect, useState } from 'react';
import { Carregando, Icone, Msg, Tela, type NomeIcone } from '../comum';
import { ABERTURAS, textoEstado, type Item } from './aparelhos';
import { useCasa, type Previsao } from './loja';
import { inicioDoDia, maisDias, useAgenda, useAgora } from '../agenda/dados';
import { AvisosDaAgenda, BotaoAjuste, ListaAgenda, useJanelasDaAgenda } from '../agenda/Lista';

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
  const atencao: Linha[] = [
    ...itens.filter(aberto).map((i): Linha => [i, i.dominio === 'lock' ? 'cadeado' : 'porta', textoEstado(i)]),
    ...itens.filter((i) => i.dominio === 'caixa' && i.pet?.alarmes?.length).map((i): Linha => [i, 'pata', i.pet!.alarmes!.join(', ')]),
    ...itens.filter(pilhaFraca).map((i): Linha => [i, 'bateria', `${i.estado}%`]),
  ];
  return (
    <section className="casa-agora">
      <h3>Agora na casa</h3>
      <div className="quem">{casa.moradores.map((m) => <span key={m.id} className={m.emCasa ? 'em-casa' : ''}>{m.nome} · {m.emCasa ? 'em casa' : 'fora'}</span>)}</div>
      {atencao.length ? (
        <ul>
          {atencao.map(([i, ic, texto]) => <li key={i.id} className="atencao"><Icone nome={ic} /><span>{i.nome}</span><small>{texto}</small></li>)}
        </ul>
      ) : <p className="sub">Tudo em ordem.</p>}
    </section>
  );
}

// A agenda de quem está usando, nos próximos 3 dias (o resto do ajuste vale também para a página da Agenda).
function AgendaDaCasa({ irAgenda, irPerfil }: { irAgenda: () => void; irPerfil: () => void }) {
  const agora = useAgora();
  const hoje = inicioDoDia(agora);
  const { dados, erro } = useAgenda(hoje, maisDias(hoje, 22));
  const { janelas, ajustar, abrir } = useJanelasDaAgenda(dados, { semDias: true });
  return (
    <section className="casa-agenda">
      <div className="casa-agenda-topo">
        <h3><button className="casa-agenda-link" onClick={irAgenda} title="Abrir a agenda">Agenda</button></h3>
        <BotaoAjuste abrir={ajustar} />
      </div>
      {!dados ? (erro ? <p className="sub">{erro}</p> : <p className="sub">Lendo a agenda...</p>) : (
        <>
          <AvisosDaAgenda dados={dados} irPerfil={irPerfil} />
          {!dados.semLinks && <ListaAgenda dados={dados} agora={agora} abrir={abrir} dias={3} />}
        </>
      )}
      {janelas}
    </section>
  );
}

export default function Casa({ nome, irAgenda, irPerfil }: { nome: string; irAgenda: () => void; irPerfil: () => void }) {
  const casa = useCasa();
  useEffect(() => {
    const t = setInterval(() => casa.ativa && casa.carregarTempo(), 15 * 60e3);
    return () => clearInterval(t);
  }, [casa]);
  if (casa.lendo) return <Tela id="casa"><Carregando /></Tela>;
  return (
    <Tela id="casa">
      <div className="casa-painel">
        <div className="casa-topo">
          <div><Relogio nome={nome} />{casa.tempo && <Tempo t={casa.tempo} />}</div>
          {casa.carregada && <Agora />}
        </div>
        <AgendaDaCasa irAgenda={irAgenda} irPerfil={irPerfil} />
        <Msg m={casa.msg} />
      </div>
    </Tela>
  );
}
