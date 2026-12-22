// A página de um aparelho: o estado, os comandos e, para o administrador, quem tem acesso a ele. No pote e na
// caixa de areia a página é dos comandos, e o acesso fica em outra.
import { useEffect, useRef, useState } from 'react';
import { Icone, Msg, Topo } from '../comum';
import Acesso, { ROTULO, type Nivel } from './Acesso';
import { PETS, iconeDe, ligado, textoDoBloco, type Item } from './aparelhos';
import Comando from './Comando';
import ComandosPet from './ComandosPet';
import { ResumoImpressora } from '../impressora/PaginaImpressora';
import { ResumoRobo } from '../robo/PaginaRobo';
import { useCasa } from './loja';
import { t } from '../idioma';

export default function Aparelho({ item, voltar, ajustarLuz, irImpressora, irRobo }: { item: Item; voltar: () => void; ajustarLuz: () => void; irImpressora?: (id: string) => void; irRobo?: (id: string) => void }) {
  const casa = useCasa();
  const i = casa.visto(item);
  const pet = PETS.includes(i.dominio);
  const [noAcesso, setNoAcesso] = useState(false);
  const comodo = casa.comodos.find((c) => c.id && c.id === i.comodo)?.nome;
  // De volta aos comandos: no botão de onde a pessoa saiu.
  const botao = useRef<HTMLButtonElement>(null);
  const veioDoAcesso = useRef(false);
  useEffect(() => {
    if (!noAcesso && veioDoAcesso.current) botao.current?.focus();
    veioDoAcesso.current = noAcesso;
  }, [noAcesso]);

  if (pet && noAcesso && casa.admin) {
    return (
      <div id="aparelho" className="subpagina" key="acesso">
        <Topo><button id="acesso-voltar" className="link" autoFocus onClick={() => setNoAcesso(false)}>{t('Voltar para {nome}', { nome: i.nome })}</button><h2>{t('Acesso: {nome}', { nome: i.nome })}</h2></Topo>
        <Acesso item={item} />
      </div>
    );
  }
  return (
    <div id="aparelho" key="aparelho">
      <Topo>
        <button id="aparelho-voltar" className="link" autoFocus onClick={voltar}>{t('Voltar para Dispositivos')}</button>
        <div className={`aparelho-topo ${ligado(i) ? 'ligado' : ''}`}>
          <Icone nome={iconeDe(i)} />
          <div><h2>{i.nome}</h2><span className="sub">{textoDoBloco(i)}{comodo && ` · ${comodo}`}</span></div>
          <div className="aparelho-comandos">{pet ? casa.admin && <button id="abrir-acesso" ref={botao} onClick={() => setNoAcesso(true)}>{t('Configurar acesso')}</button> : <Comando item={item} ajustarLuz={ajustarLuz} />}</div>
        </div>
      </Topo>
      <Msg m={casa.msg} />
      {pet && <ComandosPet id={i.id} />}
      {i.dominio === 'vacuum' && <ResumoRobo id={i.id} abrir={irRobo && (() => irRobo(i.id))} />}
      {i.dominio === 'impressora' && <ResumoImpressora vigia={i.id} abrir={irImpressora && (() => irImpressora(i.id))} />}
      {!pet && casa.admin && <Acesso item={item} />}
      {!casa.admin && <p className="sub">{t('O seu acesso: {toLowerCase}.', { toLowerCase: ROTULO[i.nivel as Nivel]?.toLowerCase() })}</p>}
    </div>
  );
}
