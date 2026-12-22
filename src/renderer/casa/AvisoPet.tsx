// Um aviso dos pets na página do aparelho ("banheiro sem uso", "pote sem servir", "problema ao entregar a comida").
// É a mesma rotina da tela Rotinas: mudar aqui muda lá.
import { useEffect, useRef, useState } from 'react';
import { Chave, Msg } from '../comum';
import { aceitaPessoas, aoAbrir, serveNoCampo, type Casa, type Rotina, type Valores } from '../rotinas/logica';
import { BarraNumero, Escolha } from '../rotinas/pecas';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import { t } from '../idioma';

// rotina: o id do blueprint; texto: o que ela faz, para a pessoa.
export default function AvisoPet({ rotina: ROTINA, titulo, texto }: { rotina: string; titulo: string; texto: string }) {
  const [rotina, setRotina] = useState<Rotina | null>(null);
  const [casa, setCasa] = useState<Casa | null>(null);
  const [valores, setValores] = useState<Valores>({});
  const [ligada, setLigada] = useState(false);
  const [msg, avisar] = useMensagem();
  const aberto = useRef(true);
  const pendente = useRef<{ t?: ReturnType<typeof setTimeout>; salvar?: () => void }>({});
  useEffect(() => {
    aberto.current = true;
    chamar<Resposta & Casa>('rotinas:ler').then((r) => {
      const item = r.ok && r.rotinas.find((x) => x.id === ROTINA);
      if (!aberto.current || !item) return; // casa antiga, sem a rotina: nada a mostrar
      setValores(aoAbrir(r, item.campos, item.valores));
      setLigada(item.configurada && item.ligada);
      setCasa(r);
      setRotina(item);
    }, () => {});
    return () => {
      aberto.current = false;
      clearTimeout(pendente.current.t);
      pendente.current.salvar?.(); // saiu com mudança por salvar
    };
  }, [ROTINA]);
  if (!rotina || !casa) return null;

  const mudar = (v: Valores, sim: boolean, jaJa = false) => {
    setValores(v);
    setLigada(sim);
    clearTimeout(pendente.current.t);
    const salvar = async () => {
      pendente.current = {};
      if (aberto.current) avisar(t('Salvando...'));
      const r = await chamar<Resposta>('rotinas:salvar', { dominio: rotina.dominio, caminho: rotina.caminho, valores: v, ligada: sim }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
      if (!aberto.current) return;
      avisar(r.ok ? t('Salvo.') : t('Não salvou: {mensagem}', { mensagem: r.mensagem }), r.ok ? 'ok' : 'erro');
      if (!r.ok) setLigada(ligada);
    };
    pendente.current = { salvar, t: setTimeout(salvar, jaJa ? 0 : 800) };
  };
  const horas = rotina.campos.horas;
  const n = horas?.selector?.number || {};
  return (
    <section data-aviso={ROTINA} className="perfil-cartao pet-aviso">
      <div className="aviso-linha"><h3>{titulo}</h3><Chave nome={titulo} ligada={ligada} mudar={(sim) => mudar(valores, sim, true)} /></div>
      <p className="sub">{texto} {horas?.description}</p>
      {horas && <BarraNumero valor={Number(valores.horas ?? horas.default ?? 12)} min={n.min ?? 1} max={n.max ?? 48} unidade="h" nome={horas.name || t('Tempo')} mudar={(h) => mudar({ ...valores, horas: h }, ligada)} />}
      {rotina.campos.avisar && (
        <div className="pet-aviso-quem">
          <h4>{t('Quem recebe')}</h4>
          <Escolha ops={casa.opcoes.filter((o) => serveNoCampo(casa, rotina.campos.avisar)(o) && (!o.fora || ([] as string[]).concat(valores.avisar as string[]).includes(o.id)))} marcados={([] as string[]).concat((valores.avisar as string[]) || [])} grupoTodos={aceitaPessoas(rotina.campos.avisar) ? casa.grupoTodos : ''} mudar={(avisar) => mudar({ ...valores, avisar }, ligada)} />
        </div>
      )}
      <Msg m={msg} role="status" />
    </section>
  );
}
