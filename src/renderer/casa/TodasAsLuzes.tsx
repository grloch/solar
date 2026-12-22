// Todas as luzes de uma vez: acender, apagar, e o mesmo brilho, tom de branco ou cor nas acesas. Cada luz mantém o
// que não foi mudado (a cor ao mexer no brilho, o brilho ao mexer na cor). Quem barra o que a pessoa não comanda é o main.
import { useState } from 'react';
import { Dialogo, Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import { ligado } from './aparelhos';
import { useCasa } from './loja';
import { Cores, Deslizante, Tons } from './PainelLuz';
import { t } from '../idioma';

export default function TodasAsLuzes({ fechar }: { fechar: () => void }) {
  const casa = useCasa();
  const luzes = [...casa.itens.values()].filter((i) => i.dominio === 'light' && i.nivel === 'controlar' && i.disponivel);
  const acesas = luzes.filter((i) => ligado(casa.visto(i)));
  const comBrilho = acesas.filter((i) => i.luz?.regula && i.luz.brilho);
  const [brilho, setBrilho] = useState(() => (comBrilho.length ? Math.round(comBrilho.reduce((soma, i) => soma + i.luz!.brilho, 0) / comBrilho.length) : 100));
  const [msg, avisar] = useMensagem();
  const temCor = luzes.some((i) => i.luz?.cor);
  const temTom = luzes.some((i) => i.luz?.temp || i.luz?.cor);

  const mandar = async (ajuste: object, pronto: (n: number) => string) => {
    avisar(t('Enviando...'));
    const r = await chamar<Resposta & { n: number }>('casa:luzes', ajuste).catch((e) => ({ ok: false, mensagem: limparErro(e), n: 0 }));
    avisar(r.ok ? pronto(r.n) : r.mensagem, r.ok ? 'ok' : 'erro');
  };
  const nas = (n: number) => (n ? (n === 1 ? t('Pronto: 1 luz.') : t('Pronto: {n} luzes.', { n })) : t('Nenhuma luz acesa faz este ajuste.'));
  const ajustar = (ajuste: object) => mandar(ajuste, nas);

  return (
    <Dialogo id="luzes-painel" titulo={t('Todas as luzes')} fechar={fechar}>
      <div className="luzes-ligar">
        <button className="primario" onClick={() => mandar({ ligar: true }, () => t('Pedido enviado: acender todas.'))}>{t('Acender todas')}</button>
        <button onClick={() => mandar({ ligar: false }, () => t('Pedido enviado: apagar todas.'))}>{t('Apagar todas')}</button>
      </div>
      <p className="sub">{acesas.length ? (acesas.length === 1 ? t('Brilho, tom e cor valem para a luz acesa. Cada uma mantém o que você não mudar.') : t('Brilho, tom e cor valem para as {n} luzes acesas. Cada uma mantém o que você não mudar.', { n: acesas.length })) : t('Nenhuma luz acesa agora. Acenda antes de mudar o brilho, o tom ou a cor.')}</p>
      <div id="luz-controles">
        <label>{t('Brilho')}{' '}<b>{brilho}%</b><Deslizante min={1} max={100} value={brilho} onChange={(e) => setBrilho(Number(e.target.value))} soltar={(v) => ajustar({ brilho: v })} /></label>
        {temTom && <div><span>{t('Tons de branco')}</span><Tons ajustar={(tom) => ajustar({ tom })} /></div>}
        {temCor && <div><span>{t('Cor')}</span><Cores ajustar={(cor) => ajustar({ cor })} /></div>}
      </div>
      <Msg m={msg} role="status" />
    </Dialogo>
  );
}
