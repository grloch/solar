// Pote de ração e caixa de areia: informações e comandos, na página do aparelho.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Msg } from '../comum';
import { chamar, useMensagem } from '../solar';
import { ESTADO_CAIXA, quandoFoi } from './aparelhos';
import AvisoPet from './AvisoPet';
import Camera from './Camera';
import { useCasa } from './loja';
import { barras, barrasPote, type DadosPote, type DadosUso } from './uso';
import UsoPet from './UsoPet';

const porcoes = (n: number) => `${n} ${n === 1 ? 'porção' : 'porções'}`;

export default function ComandosPet({ id }: { id: string }) {
  const casa = useCasa();
  const i = casa.itens.get(id)!;
  const { refeicao, limpezas = 0, alarmes = [], areia } = i.pet || {};
  const pote = i.dominio === 'pote';
  const [uso, setUso] = useState<DadosUso | null>(null);
  const lerUso = useCallback((u: DadosUso) => setUso(u), []);
  const [doPote, setDoPote] = useState<DadosPote | null>(null);
  const lerPote = useCallback((u: DadosPote) => setDoPote(u), []);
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

  const cartao = (
    <section id="pet-painel" className="perfil-cartao">
      <div id="pet-corpo" ref={corpo}>
        {!i.disponivel && <p>Sem resposta. Veja se o aparelho está ligado e no Wi-Fi.</p>}
        {comandos}
      </div>
      <Msg m={msg} role="status" />
    </section>
  );
  const dado = (nome: string, valor: string | number, alerta = false) => <div className={alerta ? 'alerta' : ''}><dt>{nome}</dt><dd>{valor}</dd></div>;
  if (pote) {
    const d = doPote?.registrando ? doPote : null;
    const hoje = d && barrasPote(d, 'day', 1).barras[0];
    const semana = d ? barrasPote(d, 'day', 7).barras.reduce((t, b) => t + b.alarmes, 0) : 0;
    const ultima = d?.ultima || refeicao;
    const comoFoi = (r: { porcoes: number; naMao?: boolean }) => [r.porcoes ? porcoes(r.porcoes) : '', r.naMao === undefined ? '' : r.naMao ? 'na mão' : 'programada'].filter(Boolean).join(', ');
    return (
      <>
        <dl className="pet-dados">
          {dado('Estado', i.disponivel ? 'Pronto' : 'Sem resposta', !i.disponivel)}
          {dado('Última refeição', ultima ? `${quandoFoi(ultima.em)}${comoFoi(ultima) && ` (${comoFoi(ultima)})`}` : 'Nenhuma ainda')}
          {d && dado('Próxima programada', d.proxima ? `${quandoFoi(d.proxima.em)}${d.proxima.porcoes ? ` (${porcoes(d.proxima.porcoes)})` : ''}` : 'Nenhuma ligada')}
          {hoje && dado('Refeições hoje', hoje.valor)}
          {hoje && dado('Porções hoje', hoje.extra)}
          {d && dado('Problemas na entrega (7 dias)', semana || 'Nenhum', semana > 0)}
          {d && d.bateria >= 0 && dado('Bateria', `${d.bateria}%`, d.bateria <= 20)}
        </dl>
        {cartao}
        {i.temCamera && <Camera id={id} nome={i.nome} />}
        <UsoPet<DadosPote> id={id} estado={String(refeicao?.em || '')} aoLer={lerPote} />
        {casa.admin && <AvisoPet rotina="solar_pote_problema" titulo="Avisar quando não soltar a ração" texto="20 minutos depois de cada horário ligado na programação do pote, o Solar confere se ele soltou a ração. Se não soltou, a assistente manda uma mensagem." />}
        {casa.admin && <AvisoPet rotina="solar_pote_sem_servir" titulo="Avisar quando ficar sem servir" texto="A assistente manda uma mensagem se o pote passar este tempo sem soltar ração, na mão ou pela programação." />}
      </>
    );
  }
  return (
    <>
      <dl className="pet-dados">
        {dado('Estado', i.disponivel ? ESTADO_CAIXA[i.estado] || i.estado : 'Sem resposta', !i.disponivel)}
        {uso?.registrando && dado('Última visita', uso.ultimaVisita ? quandoFoi(uso.ultimaVisita) : 'Nenhuma ainda')}
        {uso?.registrando && dado('Visitas hoje', barras(uso, 'day', 1).barras[0].valor)}
        {dado('Limpezas (contador da caixa)', limpezas)}
        {areia && dado('Areia', areia, ['Baixa', 'Faltando', 'Vazia'].includes(areia))}
        {dado('Alarmes', alarmes.join(', ') || 'Nenhum', alarmes.length > 0)}
      </dl>
      {cartao}
      <UsoPet<DadosUso> id={id} estado={i.estado} aoLer={lerUso} />
      {casa.admin && <AvisoPet rotina="solar_banheiro_sem_uso" titulo="Avisar quando ficar sem uso" texto="A assistente manda uma mensagem se o gato passar este tempo sem usar o banheiro." />}
    </>
  );
}
