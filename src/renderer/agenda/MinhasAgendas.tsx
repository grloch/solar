// As agendas do próprio morador, em Meu perfil: cada uma numa linha (o nome que ela dá a si mesma e o site de onde
// vem; o link nunca volta para a tela), com Apagar só dela. Abaixo, um campo para colar uma ou várias de uma vez,
// que se juntam às que já estão.
import { useEffect, useState } from 'react';
import { Chave, Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';

interface MinhaAgenda {
  id: string;
  nome: string;
  site: string;
  erro?: string;
}

export default function MinhasAgendas({ rede }: { rede: boolean }) {
  const [lista, setLista] = useState<MinhaAgenda[] | null>(null);
  const [novas, setNovas] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, avisar] = useMensagem();
  // A agenda também no painel da casa (o celular na parede, que não é de ninguém): vem desligada.
  const [noPainel, setNoPainel] = useState<boolean | null>(null);
  useEffect(() => void chamar<Resposta & { agendaNoPainel?: boolean }>('perfil:preferencias').then((r) => setNoPainel(r.ok ? Boolean(r.agendaNoPainel) : null), () => setNoPainel(null)), []);
  const mudarNoPainel = async (sim: boolean) => {
    setNoPainel(sim);
    const r = await chamar<Resposta & { agendaNoPainel?: boolean }>('perfil:preferencias', { agendaNoPainel: sim }).catch((e) => ({ ok: false, mensagem: limparErro(e), agendaNoPainel: !sim }));
    if (!r.ok) avisar(r.mensagem, 'erro');
    setNoPainel(Boolean(r.agendaNoPainel));
  };

  const ler = () =>
    chamar<Resposta & { agendas: MinhaAgenda[] }>('perfil:agendas').then(
      (r) => (r.ok ? setLista(r.agendas) : avisar(r.mensagem, 'erro')),
      (e) => avisar(limparErro(e), 'erro'),
    );
  useEffect(() => void ler(), []);

  const juntar = async () => {
    setOcupado(true);
    avisar('Conferindo os links...');
    const r = await chamar<Resposta & { novos?: number }>('perfil:agendas-juntar', novas).catch((e) => ({ ok: false, mensagem: limparErro(e), novos: 0 }));
    setOcupado(false);
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.novos) {
      setNovas('');
      ler();
    }
  };
  const apagar = async (a: MinhaAgenda) => {
    setOcupado(true);
    const r = await chamar<Resposta>('perfil:agendas-apagar', a.id).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    setOcupado(false);
    setConfirmar('');
    avisar(r.ok ? `${a.nome} saiu da sua agenda.` : r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) ler();
  };

  return (
    <section className="grupo minhas-agendas">
      <h3>Minhas agendas</h3>
      <p className="apagado">Os links .ics das suas agendas (Google, Outlook, iCloud). Só você e o Solar usam; aqui aparece o nome de cada uma, não o link.</p>
      {!lista ? <p className="apagado">Lendo as agendas...</p> : !lista.length ? <p className="apagado">Nenhuma agenda ainda.</p> : (
        <ul className="agendas-lista">
          {lista.map((a) => (
            <li key={a.id}>
              <div className="agendas-nome">
                <b>{a.nome}</b>
                <small>{a.site}{a.erro ? ` · ${a.erro}` : ''}</small>
              </div>
              {rede ? null : confirmar === a.id ? (
                <div className="agendas-confirmar">
                  <span>Apagar {a.nome}?</span>
                  <button className="perigo" disabled={ocupado} onClick={() => apagar(a)}>Apagar</button>
                  <button onClick={() => setConfirmar('')}>Cancelar</button>
                </div>
              ) : (
                <button className="agendas-apagar" onClick={() => setConfirmar(a.id)} aria-label={`Apagar a agenda ${a.nome}`}>Apagar</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!rede && noPainel !== null && Boolean(lista?.length) && <Chave nome="Mostrar a minha agenda no painel da casa" ligada={noPainel} mudar={(sim) => void mudarNoPainel(sim)} />}
      {!rede && (
        <>
          <label className="agendas-novas">
            Adicionar agendas
            <textarea data-campo="agendas-novas" rows={3} spellCheck={false} autoComplete="off" value={novas} onChange={(e) => setNovas(e.target.value)} placeholder="Cole um link por linha (https://... ou webcal://...)" />
            <small>No Google Agenda: Configurações, a agenda, Integrar agenda, "Endereço secreto no formato iCal". As que já estão continuam.</small>
          </label>
          <div className="acoes esquerda"><button id="agendas-juntar" disabled={ocupado || !novas.trim()} onClick={juntar}>Adicionar</button></div>
        </>
      )}
      <Msg m={msg} />
    </section>
  );
}
