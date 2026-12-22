// Quem tem acesso a um aparelho: perfis, conjuntos e moradores. O administrador muda aqui mesmo, e salva sozinho.
import { useEffect, useRef, useState } from 'react';
import { Carregando, Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import type { Item } from './aparelhos';
import { useCasa } from './loja';
import { t } from '../idioma';

export type Nivel = 'oculto' | 'ver' | 'controlar';
interface Quem {
  id: string;
  nome: string;
  nivel: Nivel;
  de: string; // de onde vem o nível
  propria?: Nivel | ''; // a regra dele só para este aparelho; sem o campo, não se muda aqui
  semRegra?: Nivel; // o que vale sem essa regra
}
interface DadosAcesso extends Resposta {
  perfis: Quem[];
  conjuntos: (Quem & { usam: string[] })[];
  moradores: Quem[];
}
export const ROTULO: Record<Nivel, string> = { oculto: t('Não vê'), ver: t('Só vê'), controlar: t('Controla') };

type Mudar = (id: string, nivel: string) => void;
function Lista({ id, titulo, lista, vazio, mudar, travado }: { id: string; titulo: string; lista: (Quem & { usam?: string[] })[]; vazio: string; mudar?: Mudar; travado?: boolean }) {
  // Quem se muda aqui fica sempre em linha; dos outros sem acesso, só os nomes, embaixo.
  const muda = (x: Quem) => Boolean(mudar) && x.propria !== undefined;
  const com = lista.filter((x) => x.nivel !== 'oculto' || muda(x));
  const sem = lista.filter((x) => !com.includes(x));
  return (
    <section className="perfil-cartao" data-acesso={id}>
      <h3>{titulo}</h3>
      {com.map((x) => (
        <div key={x.id} className="acesso-linha">
          <span><b>{x.nome}</b><small>{x.de || t('Nenhuma regra libera')}{x.usam && ` · ${x.usam.length ? t('Usado por: {lista}', { lista: x.usam.join(', ') }) : t('Ninguém usa ainda')}`}</small></span>
          {muda(x) ? (
            <select aria-label={t('Acesso de {nome}', { nome: x.nome })} data-quem={x.id} value={x.propria} disabled={travado} onChange={(e) => mudar!(x.id, e.target.value)}>
              <option value="">{t('Sem exceção ({toLowerCase})', { toLowerCase: ROTULO[x.semRegra!].toLowerCase() })}</option>
              {(Object.keys(ROTULO) as Nivel[]).map((n) => <option key={n} value={n}>{ROTULO[n]}</option>)}
            </select>
          ) : <span className={`acesso-nivel ${x.nivel}`}>{ROTULO[x.nivel]}</span>}
        </div>
      ))}
      {!com.length && <p className="sub">{vazio}</p>}
      {sem.length > 0 && <p className="sub acesso-sem">{t('Sem acesso: {lista}.', { lista: sem.map((x) => x.nome).join(', ') })}</p>}
    </section>
  );
}

export default function Acesso({ item }: { item: Item }) {
  const casa = useCasa();
  const [acesso, setAcesso] = useState<DadosAcesso | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, avisar] = useMensagem();
  const aberto = useRef(true);
  useEffect(() => {
    aberto.current = true;
    chamar<DadosAcesso>('dispositivos:acesso', item.id).then(
      (r) => void (aberto.current && (r.ok ? setAcesso(r) : avisar(r.mensagem, 'erro'))),
      (e) => void (aberto.current && avisar(limparErro(e), 'erro')),
    );
    return () => void (aberto.current = false);
  }, [item.id, avisar]);
  const mudar = (de: 'perfil' | 'morador'): Mudar | undefined =>
    casa.rede ? undefined : async (id, nivel) => {
      setSalvando(true);
      avisar(t('Salvando...'));
      const r = await chamar<DadosAcesso>('dispositivos:mudar-acesso', item.id, { de, id }, nivel).catch((e) => ({ ok: false, mensagem: limparErro(e) }) as DadosAcesso);
      if (!aberto.current) return;
      if (r.ok) setAcesso(r);
      setSalvando(false);
      avisar(r.ok ? t('Salvo.') : t('Não salvou: {mensagem}', { mensagem: r.mensagem }), r.ok ? 'ok' : 'erro');
    };
  return (
    <div id="acesso">
      <Msg m={msg} role="status" />
      {!acesso && !msg.texto && <Carregando />}
      {acesso && (
        <>
          <Lista id="perfis" titulo={t('Perfis')} lista={acesso.perfis} vazio={t('Nenhum perfil.')} mudar={mudar('perfil')} travado={salvando} />
          <Lista id="moradores" titulo={t('Moradores')} lista={acesso.moradores} vazio={t('Nenhum morador.')} mudar={mudar('morador')} travado={salvando} />
          <Lista id="conjuntos" titulo={t('Conjuntos de permissões')} lista={acesso.conjuntos} vazio={t('Nenhum conjunto libera este aparelho.')} />
          <p className="sub">{casa.rede ? t('Para mudar o acesso, use o Solar que cuida da casa.') : t('A mudança aqui vale só para este aparelho. Morador que segue o perfil muda junto com ele; os conjuntos se mudam em Perfis, na lateral.')}</p>
        </>
      )}
    </div>
  );
}
