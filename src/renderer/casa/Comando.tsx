// Os comandos de um aparelho, iguais no bloco e na página dele: a chave de ligar, o botão da ação e os ajustes.
import { Chave, Icone } from '../comum';
import { LIGA_DESLIGA, PETS, ligado, podeComandar, type Item } from './aparelhos';
import { useCasa } from './loja';

function acaoDe(i: Item) {
  if (i.dominio === 'lock') return i.estado === 'locked' ? 'Destrancar' : 'Trancar';
  if (i.dominio === 'cover') return i.estado === 'open' ? 'Fechar' : 'Abrir';
  if (i.dominio === 'media_player') return i.estado === 'playing' ? 'Pausar' : 'Tocar';
  if (i.dominio === 'vacuum') return i.estado === 'cleaning' ? 'Voltar à base' : 'Limpar';
  if (i.dominio === 'climate') return i.estado === 'off' ? 'Ligar' : 'Desligar';
  return 'Acionar';
}

export default function Comando({ item, ajustarLuz, abrirPet }: { item: Item; ajustarLuz: () => void; abrirPet: () => void }) {
  const casa = useCasa();
  const i = casa.visto(item);
  // Pote e caixa abrem o painel até para quem só vê: as informações estão lá.
  if (PETS.includes(i.dominio)) return <button data-comando aria-haspopup="dialog" aria-label={`Abrir ${i.nome}`} onClick={abrirPet}>Abrir</button>;
  if (!podeComandar(i)) return null;
  if (LIGA_DESLIGA.includes(i.dominio)) {
    return (
      <>
        {i.luz && (i.luz.regula || i.luz.temp || i.luz.cor) && <button className="bloco-ajustes" title="Brilho e cor" aria-label={`Brilho e cor de ${i.nome}`} onClick={ajustarLuz}><Icone nome="ajustes" /></button>}
        <Chave nome={`Ligar ${i.nome}`} ligada={ligado(i)} mudar={(sim) => casa.comandar(i.id, sim)} />
      </>
    );
  }
  const acionar = () => {
    if (i.dominio === 'lock' && i.estado === 'locked' && !confirm('Destrancar a porta?')) return;
    casa.comandar(i.id);
  };
  const acao = acaoDe(i);
  return <button data-comando aria-label={`${acao}: ${i.nome}`} disabled={casa.esperando.has(i.id)} onClick={acionar}>{acao}</button>;
}
