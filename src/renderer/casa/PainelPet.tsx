// Pote de ração e caixa de areia: informações e comandos.
import { useEffect, useRef, useState } from 'react';
import { Dialogo, Msg } from '../comum';
import { chamar, useMensagem } from '../solar';
import { ESTADO_CAIXA, textoEstado } from './aparelhos';
import { useCasa } from './loja';

const porcoes = (n: number) => `${n} ${n === 1 ? 'porção' : 'porções'}`;

export default function PainelPet({ id, fechar }: { id: string; fechar: () => void }) {
  const casa = useCasa();
  const i = casa.itens.get(id)!;
  const { refeicao, limpezas = 0, alarmes = [] } = i.pet || {};
  const pote = i.dominio === 'pote';
  const [msg, avisar] = useMensagem();
  const [confirmando, confirmar] = useState(false); // a caixa diz que há um gato dentro: pede confirmação
  const aberto = useRef(true);
  const corpo = useRef<HTMLDivElement>(null);
  const focar = useRef('');
  const pedirCerteza = confirmando && i.estado === 'gato';
  const travado = casa.petOcupado || (pote && Date.now() < casa.petServido);

  useEffect(() => {
    aberto.current = true;
    chamar('casa:pets');
    return () => void (aberto.current = false);
  }, []);
  useEffect(() => {
    if (i.estado !== 'gato') confirmar(false);
  }, [i.estado]);
  useEffect(() => {
    if (focar.current) corpo.current?.querySelector<HTMLElement>(`[data-pet="${focar.current}"]`)?.focus();
    focar.current = '';
  });

  const mandar = async (acao: string, valor: number | boolean | null, andamento: string, pronto: string) => {
    avisar(andamento);
    const r = await casa.mandarPet(id, acao, valor);
    confirmar(false);
    if (aberto.current) avisar(r.ok ? pronto : r.mensagem, r.ok ? '' : 'erro');
    else if (!r.ok) casa.avisar(`${casa.itens.get(id)?.nome || 'Aparelho'}: ${r.mensagem}`, 'erro');
  };
  const trocarConfirmacao = (sim: boolean) => {
    focar.current = sim ? 'voltar' : 'limpar';
    confirmar(sim);
  };
  const limpar = () => (i.estado === 'gato' ? trocarConfirmacao(true) : mandar('limpar', false, 'Enviando...', 'Pedido de limpeza enviado.'));

  let comandos = null;
  if (i.nivel === 'ver') comandos = <p className="sub">Você só pode ver este aparelho.</p>;
  else if (i.disponivel && pote)
    comandos = <><h3>Alimentar agora</h3><div className="pet-botoes">{[1, 2, 3].map((n) => <button key={n} data-pet={`alimentar:${n}`} disabled={travado} onClick={() => mandar('alimentar', n, 'Enviando...', `Pedido enviado: ${porcoes(n)}.`)}>{porcoes(n)}</button>)}</div></>;
  else if (i.disponivel && pedirCerteza)
    comandos = (
      <>
        <p className="aviso">A caixa diz que há um gato dentro. Olhe antes: se estiver vazia (areia nova também pesa), ela pesa de novo e só depois limpa. Leva até 1 minuto.</p>
        <div className="pet-botoes">
          <button data-pet="voltar" disabled={travado} onClick={() => trocarConfirmacao(false)}>Cancelar</button>
          <button data-pet="forcar" disabled={travado} onClick={() => mandar('limpar', true, 'Pesando de novo antes de limpar...', 'Pedido de limpeza enviado.')}>Está vazia, limpar</button>
        </div>
      </>
    );
  else if (i.disponivel)
    comandos = (
      <>
        <div className="pet-botoes">
          <button key="limpar" data-pet="limpar" className="primario" disabled={travado || i.estado === 'limpando'} onClick={limpar}>Limpar agora</button>
          <button key="pesar" data-pet="pesar" disabled={travado} onClick={() => mandar('pesar', null, 'Enviando...', 'A caixa está pesando de novo.')}>Pesar de novo</button>
        </div>
        <p className="sub">Use "Pesar de novo" se a caixa continuar em "Gato dentro" depois de pôr areia.</p>
      </>
    );

  return (
    <Dialogo id="pet-painel" titulo={i.nome} fechar={fechar}>
      <div id="pet-corpo" ref={corpo}>
        {!i.disponivel ? <p>Sem resposta. Veja se o aparelho está ligado e no Wi-Fi.</p>
          : pote ? <p>{textoEstado(i)}{refeicao && ` (${porcoes(refeicao.porcoes)})`}</p>
          : <><p>{ESTADO_CAIXA[i.estado] || i.estado} · {limpezas} {limpezas === 1 ? 'limpeza' : 'limpezas'}</p>{alarmes.length > 0 && <p className="aviso">{alarmes.join(', ')}</p>}</>}
        {comandos}
      </div>
      <Msg m={msg} role="status" />
    </Dialogo>
  );
}
