// A página de um aparelho: o estado, os comandos e, para o administrador, quem tem acesso a ele.
import { useEffect, useState } from 'react';
import { Carregando, Icone, Msg } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { PETS, iconeDe, ligado, textoDoBloco, type Item } from './aparelhos';
import Comando from './Comando';
import { useCasa } from './loja';

type Nivel = 'oculto' | 'ver' | 'controlar';
interface Quem {
  id: string;
  nome: string;
  nivel: Nivel;
  de: string; // de onde vem o nível
}
interface Acesso extends Resposta {
  perfis: Quem[];
  conjuntos: (Quem & { usam: string[] })[];
  moradores: Quem[];
}
const ROTULO: Record<Nivel, string> = { oculto: 'Não vê', ver: 'Só vê', controlar: 'Controla' };

// Quem tem acesso em linhas; quem não tem, só os nomes, embaixo.
function Lista({ id, titulo, lista, vazio }: { id: string; titulo: string; lista: (Quem & { usam?: string[] })[]; vazio: string }) {
  const com = lista.filter((x) => x.nivel !== 'oculto');
  const sem = lista.filter((x) => x.nivel === 'oculto');
  return (
    <section className="perfil-cartao" data-acesso={id}>
      <h3>{titulo}</h3>
      {com.map((x) => (
        <div key={x.id} className="acesso-linha">
          <span><b>{x.nome}</b><small>{x.de}{x.usam && ` · ${x.usam.length ? `Usado por: ${x.usam.join(', ')}` : 'Ninguém usa ainda'}`}</small></span>
          <span className={`acesso-nivel ${x.nivel}`}>{ROTULO[x.nivel]}</span>
        </div>
      ))}
      {!com.length && <p className="sub">{vazio}</p>}
      {sem.length > 0 && <p className="sub acesso-sem">Sem acesso: {sem.map((x) => x.nome).join(', ')}.</p>}
    </section>
  );
}

export default function Aparelho({ item, voltar, ajustarLuz, abrirPet }: { item: Item; voltar: () => void; ajustarLuz: () => void; abrirPet: () => void }) {
  const casa = useCasa();
  const i = casa.visto(item);
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (!casa.admin) return;
    let saiu = false;
    chamar<Acesso>('dispositivos:acesso', item.id).then(
      (r) => void (saiu || (r.ok ? setAcesso(r) : setErro(r.mensagem || ''))),
      (e) => void (saiu || setErro(limparErro(e))),
    );
    return () => void (saiu = true);
  }, [item.id, casa.admin]);
  const comodo = casa.comodos.find((c) => c.id && c.id === i.comodo)?.nome;
  return (
    <div id="aparelho">
      <button id="aparelho-voltar" className="link" autoFocus onClick={voltar}>Voltar para Dispositivos</button>
      <div className={`aparelho-topo ${ligado(i) ? 'ligado' : ''}`}>
        <Icone nome={iconeDe(i)} />
        <div><h2>{i.nome}</h2><span className="sub">{textoDoBloco(i)}{comodo && ` · ${comodo}`}</span></div>
        <div className="aparelho-comandos"><Comando item={item} ajustarLuz={ajustarLuz} abrirPet={abrirPet} /></div>
      </div>
      <Msg m={casa.msg} />
      {PETS.includes(i.dominio) && Boolean(i.pet?.alarmes?.length) && <p className="aviso">{i.pet!.alarmes!.join(', ')}</p>}
      {casa.admin ? (
        <>
          <Msg m={{ texto: erro, tipo: 'erro' }} />
          {!acesso && !erro && <Carregando />}
          {acesso && (
            <>
              <Lista id="perfis" titulo="Perfis" lista={acesso.perfis} vazio="Nenhum perfil." />
              <Lista id="conjuntos" titulo="Conjuntos de permissões" lista={acesso.conjuntos} vazio="Nenhum conjunto libera este aparelho." />
              <Lista id="moradores" titulo="Moradores" lista={acesso.moradores} vazio="Nenhum morador." />
              <p className="sub">Para mudar o acesso, use Perfis{casa.rede ? ', no Solar que cuida da casa' : ', na lateral'}.</p>
            </>
          )}
        </>
      ) : <p className="sub">O seu acesso: {ROTULO[i.nivel as Nivel]?.toLowerCase()}.</p>}
    </div>
  );
}
