// Ligar o Telegram de um morador: o Solar gera um link de uso único (vale 10 minutos) que abre o bot da casa.
// Abrindo no Telegram e tocando em Começar, aquele perfil do Telegram fica ligado a este morador. Sem o
// administrador digitar código de chat de ninguém. id: outro morador (só o administrador); sem id, quem está usando.
import { useEffect, useState } from 'react';
import { Carregando, Dialogo, Msg } from './comum';
import { chamar, limparErro, useEvento, useMensagem, type Resposta } from './solar';
import { t } from './idioma';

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
    avisar(t('Pronto: o Telegram de {nome} está ligado.', { nome: d.nome }), 'ok');
    ler();
    mudou?.();
  });

  const gerar = async () => {
    avisar(t('Gerando o link...'));
    const r = await chamar<Resposta & Convite>('telegram:convite', id).catch((e) => ({ ok: false, mensagem: limparErro(e) }) as Resposta & Convite);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    setConvite(r);
    avisar();
  };
  const desligar = async () => {
    const r = await chamar<Resposta>('telegram:desligar', id);
    avisar(r.ok ? t('Telegram desligado. Para voltar, gere um link novo.') : r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      ler();
      mudou?.();
    }
  };
  const nome = estado?.nome || '';
  const proprio = !id;

  return (
    <Dialogo id="telegram-painel" titulo={proprio ? t('Meu Telegram') : t('Telegram de {nome}', { nome })} fechar={fechar}>
      {!estado ? (msg.texto ? null : <Carregando />) : !estado.temBot ? (
        <p>{t('A casa ainda não tem o bot do Telegram. O administrador coloca o token do bot em Avançado, Chaves.')}</p>
      ) : convite ? (
        <div className="telegram-convite">
          <img src={convite.qr} alt={t('Código QR do link')} width={200} height={200} />
          <p>{proprio ? t('Aponte a câmera do celular para o código, ou abra o link no Telegram, e toque em Começar.') : t('Peça para {nome} apontar a câmera do celular para o código, ou abrir o link no Telegram, e tocar em Começar.', { nome })}</p>
          <p><button className="link" onClick={() => chamar('abrir:externo', convite.link)}>{t('Abrir no Telegram deste computador')}</button></p>
          <p className="sub">{proprio ? t('O link vale por {minutos} minutos e uma vez só. Quem abrir fica ligado a você: não mande para mais ninguém.', { minutos: convite.minutos }) : t('O link vale por {minutos} minutos e uma vez só. Quem abrir fica ligado a {nome}: não mande para mais ninguém.', { minutos: convite.minutos, nome })}</p>
        </div>
      ) : (
        <>
          <p>{estado.ligado
            ? proprio ? t('Seu Telegram está ligado: os avisos chegam lá, e o bot atende o que você pode fazer na casa.') : t('O Telegram de {nome} está ligado: os avisos chegam lá, e o bot atende o que {nome} pode fazer na casa.', { nome })
            : proprio ? t('Para falar com a assistente pelo Telegram e receber os avisos, gere um link e abra no Telegram do seu celular.') : t('Para {nome} falar com a assistente pelo Telegram e receber os avisos, gere um link e abra no Telegram do celular de {nome}.', { nome })}</p>
          <div className="acoes esquerda">
            <button className="primario" onClick={gerar}>{estado.ligado ? t('Ligar outro Telegram') : t('Gerar o link')}</button>
            {estado.ligado && <button onClick={desligar}>{t('Desligar')}</button>}
          </div>
        </>
      )}
      <Msg m={msg} role="status" />
    </Dialogo>
  );
}
