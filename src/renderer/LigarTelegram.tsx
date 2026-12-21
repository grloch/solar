// Ligar o Telegram de um morador: o Solar gera um link de uso único (vale 10 minutos) que abre o bot da casa.
// Abrindo no Telegram e tocando em Começar, aquele perfil do Telegram fica ligado a este morador. Sem o
// administrador digitar código de chat de ninguém. id: outro morador (só o administrador); sem id, quem está usando.
import { useEffect, useState } from 'react';
import { Carregando, Dialogo, Msg } from './comum';
import { chamar, limparErro, useEvento, useMensagem, type Resposta } from './solar';

interface Estado {
  ligado: boolean;
  temBot: boolean;
  nome: string;
}
interface Convite {
  link: string;
  qr: string;
  minutos: number;
}

export default function LigarTelegram({ id, fechar, mudou }: { id?: string; fechar: () => void; mudou?: () => void }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [convite, setConvite] = useState<Convite | null>(null);
  const [msg, avisar] = useMensagem();
  const ler = () =>
    chamar<Resposta & Estado>('telegram:estado', id).then(
      (r) => (r.ok ? setEstado(r) : avisar(r.mensagem, 'erro')),
      (e) => avisar(limparErro(e), 'erro'),
    );
  useEffect(() => void ler(), [id]);
  useEvento<{ id: string; nome: string }>('telegram:ligado', (d) => {
    if (id && d.id !== id) return;
    setConvite(null);
    avisar(`Pronto: o Telegram de ${d.nome} está ligado.`, 'ok');
    ler();
    mudou?.();
  });

  const gerar = async () => {
    avisar('Gerando o link...');
    const r = await chamar<Resposta & Convite>('telegram:convite', id).catch((e) => ({ ok: false, mensagem: limparErro(e) }) as Resposta & Convite);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    setConvite(r);
    avisar();
  };
  const desligar = async () => {
    const r = await chamar<Resposta>('telegram:desligar', id);
    avisar(r.ok ? 'Telegram desligado. Para voltar, gere um link novo.' : r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      ler();
      mudou?.();
    }
  };
  const nome = estado?.nome || '';
  const proprio = !id;

  return (
    <Dialogo id="telegram-painel" titulo={proprio ? 'Meu Telegram' : `Telegram de ${nome}`} fechar={fechar}>
      {!estado ? (msg.texto ? null : <Carregando />) : !estado.temBot ? (
        <p>A casa ainda não tem o bot do Telegram. O administrador coloca o token do bot em Avançado, Chaves.</p>
      ) : convite ? (
        <div className="telegram-convite">
          <img src={convite.qr} alt="Código QR do link" width={200} height={200} />
          <p>{proprio ? 'Aponte a câmera do celular' : `Peça para ${nome} apontar a câmera do celular`} para o código, ou abra o link no Telegram, e toque em <b>Começar</b>.</p>
          <p><button className="link" onClick={() => chamar('abrir:externo', convite.link)}>Abrir no Telegram deste computador</button></p>
          <p className="sub">O link vale por {convite.minutos} minutos e uma vez só. Quem abrir fica ligado {proprio ? 'a você' : `a ${nome}`}: não mande para mais ninguém.</p>
        </div>
      ) : (
        <>
          <p>{estado.ligado ? `${proprio ? 'Seu' : 'O'} Telegram ${proprio ? '' : `de ${nome} `}está ligado: os avisos chegam lá, e o bot atende o que ${proprio ? 'você pode' : 'ele pode'} fazer na casa.` : `Para ${proprio ? 'falar' : `${nome} falar`} com a assistente pelo Telegram e receber os avisos, gere um link e abra no Telegram ${proprio ? 'do seu celular' : `do celular de ${nome}`}.`}</p>
          <div className="acoes esquerda">
            <button className="primario" onClick={gerar}>{estado.ligado ? 'Ligar outro Telegram' : 'Gerar o link'}</button>
            {estado.ligado && <button onClick={desligar}>Desligar</button>}
          </div>
        </>
      )}
      <Msg m={msg} role="status" />
    </Dialogo>
  );
}
