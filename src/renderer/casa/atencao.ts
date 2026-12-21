// O que pede atenção na casa, o mesmo na Casa (Agora na casa) e na página Hoje: portas e janelas abertas, fechadura
// destrancada, alarmes da caixa de areia e pilhas fracas.
import type { NomeIcone } from '../comum';
import { ABERTURAS, textoEstado, type Item } from './aparelhos';
import { useCasa } from './loja';

export interface Atencao {
  id: string;
  icone: NomeIcone;
  texto: string;
  detalhe: string;
  urgente?: boolean;
}

const aberto = (i: Item) => (i.dominio === 'binary_sensor' && ABERTURAS.includes(i.classe) && i.estado === 'on') || (i.dominio === 'cover' && i.estado === 'open') || (i.dominio === 'lock' && i.estado === 'unlocked' && !i.naPorta);
const pilhaFraca = (i: Item) => i.dominio === 'sensor' && i.classe === 'battery' && i.estado !== '' && Number(i.estado) <= 20;

export function useAtencao(): Atencao[] {
  const casa = useCasa();
  const itens = [...casa.itens.values()].map(casa.visto).filter((i) => i.disponivel);
  return [
    ...itens.filter(aberto).map((i): Atencao => ({ id: i.id, icone: i.dominio === 'lock' ? 'cadeado' : 'porta', texto: i.nome, detalhe: textoEstado(i) })),
    ...itens.filter((i) => i.dominio === 'caixa' && i.pet?.alarmes?.length).map((i): Atencao => ({ id: i.id, icone: 'pata', texto: i.nome, detalhe: i.pet!.alarmes!.join(', '), urgente: true })),
    ...itens.filter(pilhaFraca).map((i): Atencao => ({ id: i.id, icone: 'bateria', texto: i.nome, detalhe: `${i.estado}%`, urgente: Number(i.estado) <= 10 })),
  ];
}
