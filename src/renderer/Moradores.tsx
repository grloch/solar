// Moradores: cada um com o seu mordomo, perfil e celular.
import { useEffect, useState } from 'react';
import { Carregando, Msg } from './comum';
import { chamar, limparErro, useMensagem, type Resposta } from './solar';

interface CampoMorador {
  chave: string;
  rotulo: string;
  ajuda?: string;
  segredo?: boolean;
  uso_unico?: boolean;
  multilinha?: boolean;
  opcoes?: { valor: string; rotulo: string; descricao: string }[];
}
interface Morador {
  id?: string;
  nome?: string;
  pessoa?: string;
  eu?: boolean;
  temLogin?: boolean;
  preenchidos?: string[];
  [chave: string]: unknown;
}
interface Lista {
  campos: CampoMorador[];
  moradores: Morador[];
}
interface Cartao {
  k: string;
  original: Morador; // como veio do programa: o título do cartão não muda enquanto se digita
  valores: Record<string, string>;
}

const PADRAO = 'morador'; // o perfil de quem ainda não tem um
// Segredo de outro morador: só ele preenche; aqui aparece só se está preenchido.
const alheio = (c: CampoMorador, m: Morador) => Boolean(c.segredo && !c.uso_unico && !m.eu);
const some = (c: CampoMorador, m: Morador) => c.chave === 'senha_ha' && Boolean(m.temLogin);

let novos = 0;
const cartaoDe = (campos: CampoMorador[], m: Morador): Cartao => ({
  k: m.id || `novo-${novos++}`,
  original: m,
  valores: Object.fromEntries(campos.filter((c) => !alheio(c, m) && !some(c, m)).map((c) => [c.chave, String(m[c.chave] || (c.opcoes ? PADRAO : ''))])),
});

function Campo({ c, cartao, mudar }: { c: CampoMorador; cartao: Cartao; mudar: (valor: string) => void }) {
  const m = cartao.original;
  if (some(c, m)) return null;
  const preenchido = (m.preenchidos || []).includes(c.chave);
  if (alheio(c, m))
    return <label className={c.multilinha ? 'largo' : ''}>{c.rotulo}<input disabled value={preenchido ? 'Preenchido pelo morador' : ''} placeholder="O morador preenche pelo link pessoal" /><small>Só o próprio morador vê e muda.</small></label>;
  const valor = cartao.valores[c.chave];
  const comuns = { 'data-campo': c.chave, value: valor, onChange: (e: { target: { value: string } }) => mudar(e.target.value) };
  const dica = c.segredo && preenchido ? 'preenchido' : '';
  let campo;
  if (c.opcoes) campo = <><select {...comuns}>{c.opcoes.map((o) => <option key={o.valor} value={o.valor} title={o.descricao}>{o.rotulo}</option>)}</select><small className="perfil-desc">{c.opcoes.find((o) => o.valor === valor)?.descricao}</small></>;
  else if (c.chave === 'usuario_ha' && m.temLogin) campo = <input {...comuns} disabled title="Login já criado no Home Assistant" />;
  else if (c.multilinha) campo = <textarea {...comuns} rows={2} spellCheck={false} placeholder={dica} />;
  else campo = <input {...comuns} type={c.segredo ? 'password' : 'text'} placeholder={dica} autoComplete="off" spellCheck={false} />;
  return <label className={c.multilinha ? 'largo' : ''}>{c.rotulo}{campo}{c.ajuda && <small>{c.ajuda}</small>}</label>;
}

export default function Moradores() {
  const [campos, setCampos] = useState<CampoMorador[]>([]);
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [msg, avisar] = useMensagem();
  const receber = (r: Lista) => {
    setCampos(r.campos);
    setCartoes(r.moradores.map((m) => cartaoDe(r.campos, m)));
  };
  useEffect(() => void chamar<Lista>('moradores:ler').then(receber, (e) => avisar(limparErro(e), 'erro')), [avisar]);
  const salvar = async () => {
    avisar('Salvando...');
    const r = await chamar<Resposta & Lista>('moradores:salvar', cartoes.map((c) => ({ id: c.original.id || undefined, ...c.valores })));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) receber(r);
  };
  if (!campos.length) return <div className="tela" data-tela="moradores">{msg.texto ? <Msg m={msg} /> : <Carregando />}</div>;
  return (
    <div className="tela" data-tela="moradores">
      <h2>Moradores</h2>
      <p>Cada morador tem o seu mordomo: o nome dele, para onde vão os avisos, as agendas, as tarefas e o celular que diz se ele está em casa. No Home Assistant, cada um é uma Pessoa, e a casa só fica "vazia" quando nenhum está.</p>
      <div id="moradores">
        {cartoes.map((cartao) => (
          <details key={cartao.k} className="grupo morador" open={!cartao.original.id}>
            <summary>{cartao.original.nome || 'Novo morador'} {cartao.original.pessoa && <small>person.{cartao.original.pessoa}</small>}</summary>
            <div className="grade">
              {campos.map((c) => <Campo key={c.chave} c={c} cartao={cartao} mudar={(v) => setCartoes((l) => l.map((x) => (x.k === cartao.k ? { ...x, valores: { ...x.valores, [c.chave]: v } } : x)))} />)}
            </div>
            <div className="acoes esquerda"><button onClick={() => setCartoes((l) => l.filter((x) => x.k !== cartao.k))}>Tirar da lista</button></div>
          </details>
        ))}
      </div>
      <Msg m={msg} />
      <div className="acoes esquerda">
        <button id="morador-novo" onClick={() => setCartoes((l) => [...l, cartaoDe(campos, {})])}>Adicionar morador</button>
        <button id="moradores-salvar" className="primario" onClick={salvar}>Salvar</button>
      </div>
    </div>
  );
}
