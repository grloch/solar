// O aviso de "banheiro sem uso" na página do aparelho. É a mesma rotina da tela Rotinas: mudar aqui muda lá.
import { useEffect, useRef, useState } from 'react';
import { Chave, Msg } from '../comum';
import { aoAbrir, type Casa, type Rotina, type Valores } from '../rotinas/logica';
import { BarraNumero } from '../rotinas/pecas';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';

const ROTINA = 'solar_banheiro_sem_uso';

export default function AvisoBanheiro() {
  const [rotina, setRotina] = useState<Rotina | null>(null);
  const [valores, setValores] = useState<Valores>({});
  const [ligada, setLigada] = useState(false);
  const [msg, avisar] = useMensagem();
  const aberto = useRef(true);
  const pendente = useRef<{ t?: ReturnType<typeof setTimeout>; salvar?: () => void }>({});
  useEffect(() => {
    aberto.current = true;
    chamar<Resposta & Casa>('rotinas:ler').then((r) => {
      const t = r.ok && r.rotinas.find((x) => x.id === ROTINA);
      if (!aberto.current || !t) return; // casa antiga, sem a rotina: nada a mostrar
      setValores(aoAbrir(r, t.campos, t.valores));
      setLigada(t.configurada && t.ligada);
      setRotina(t);
    }, () => {});
    return () => {
      aberto.current = false;
      clearTimeout(pendente.current.t);
      pendente.current.salvar?.(); // saiu com mudança por salvar
    };
  }, []);
  if (!rotina) return null;

  const mudar = (v: Valores, sim: boolean, jaJa = false) => {
    setValores(v);
    setLigada(sim);
    clearTimeout(pendente.current.t);
    const salvar = async () => {
      pendente.current = {};
      if (aberto.current) avisar('Salvando...');
      const r = await chamar<Resposta>('rotinas:salvar', { dominio: rotina.dominio, caminho: rotina.caminho, valores: v, ligada: sim }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
      if (!aberto.current) return;
      avisar(r.ok ? 'Salvo.' : `Não salvou: ${r.mensagem}`, r.ok ? 'ok' : 'erro');
      if (!r.ok) setLigada(ligada);
    };
    pendente.current = { salvar, t: setTimeout(salvar, jaJa ? 0 : 800) };
  };
  const n = rotina.campos.horas?.selector?.number || {};
  return (
    <section id="pet-aviso" className="perfil-cartao">
      <div className="aviso-linha"><h3>Avisar quando ficar sem uso</h3><Chave nome="Avisar quando ficar sem uso" ligada={ligada} mudar={(sim) => mudar(valores, sim, true)} /></div>
      <p className="sub">Os administradores recebem uma mensagem da assistente se o gato passar este tempo sem usar o banheiro. {rotina.campos.horas?.description}</p>
      <BarraNumero valor={Number(valores.horas ?? 16)} min={n.min ?? 4} max={n.max ?? 48} unidade="h" nome="Tempo sem uso" mudar={(horas) => mudar({ ...valores, horas }, ligada)} />
      <Msg m={msg} role="status" />
    </section>
  );
}
