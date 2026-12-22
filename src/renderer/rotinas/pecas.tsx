// Peças das rotinas: barras (brilho, tempo, horário), listas de aparelhos e o quadro de três colunas.
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { iconeDe } from '../casa/aparelhos';
import { Chave, Icone } from '../comum';
import { DIA, emMinutos, horaDe, horaGravada, moverPonta, porComodo, sumidos, textoJanela, type Casa, type Coluna, type Opcao } from './logica';
import { t } from '../idioma';

// Barra com o valor ao lado.
interface PropsBarra {
  valor: number;
  min: number;
  max: number;
  passo?: number;
  texto: string;
  nome: string;
  mudar: (v: number) => void;
  larga?: boolean;
  campo?: string;
}
const Barra = ({ valor, min, max, passo = 1, texto, nome, mudar, larga, campo }: PropsBarra) => (
  <span className={`barra ${larga ? 'larga' : ''}`}>
    <input type="range" min={min} max={max} step={passo} value={valor} aria-label={nome} aria-valuetext={texto} data-m={campo} onChange={(e) => mudar(Number(e.target.value))} />
    <b>{texto}</b>
  </span>
);
// Sem valor (ou no zero, onde ele existe), a luz volta como estava.
export const BarraBrilho = ({ valor, min = 1, max = 100, nome = t('Brilho'), mudar, campo }: { valor?: number | string; min?: number; max?: number; nome?: string; mudar: (v: number) => void; campo?: string }) => (
  <Barra valor={Number(valor) || (min === 0 ? 0 : max)} min={min} max={max} texto={Number(valor) ? `${valor}%` : 'como estava'} nome={nome} mudar={mudar} campo={campo} />
);
export const BarraMinutos = ({ valor, min, nome, mudar, campo }: { valor: number; min: number; nome: string; mudar: (v: number) => void; campo?: string }) => (
  <Barra valor={valor} min={min} max={Math.max(30, valor)} texto={`${valor} min`} nome={nome} mudar={mudar} campo={campo} />
);
export const BarraNumero = ({ valor, min, max, passo, unidade, nome, mudar }: { valor: number; min: number; max: number; passo?: number; unidade: string; nome: string; mudar: (v: number) => void }) => (
  <Barra larga valor={valor} min={min} max={max} passo={passo} texto={`${valor} ${unidade}`} nome={nome} mudar={mudar} />
);
export const porQueMinimo = (min: number) => t('O mínimo é {min} minutos: menos que isso, o celular que cochila no Wi-Fi parece alguém saindo.', { min });
// De 5 em 5 minutos; um horário quebrado já gravado (07:03) continua como está.
export function BarraHora({ hora, nome, mudar, campo }: { hora?: string; nome: string; mudar: (h: string) => void; campo?: string }) {
  const v = Math.min(emMinutos(hora, 0), DIA - 5);
  return <Barra larga valor={v} min={0} max={DIA - 1} passo={v % 5 ? 1 : 5} texto={horaDe(v)} nome={nome} mudar={(x) => mudar(horaGravada(x))} campo={campo} />;
}
// Uma barra com duas pontas.
export function Janela({ de, ate, mudar }: { de?: string; ate?: string; mudar: (de: string, ate: string) => void }) {
  const a = Math.min(emMinutos(de, 0), DIA - 5);
  const b = emMinutos(ate, DIA);
  const p = (v: number) => `${(v / DIA) * 100}%`;
  const sol = 'var(--sol)';
  const background = a <= b
    ? `linear-gradient(to right, transparent ${p(a)}, ${sol} ${p(a)}, ${sol} ${p(b)}, transparent ${p(b)})`
    : `linear-gradient(to right, ${sol} ${p(b)}, transparent ${p(b)}, transparent ${p(a)}, ${sol} ${p(a)})`;
  const ponta = (qual: 'de' | 'ate', v: number, outra: number) => (
    <input type="range" min={0} max={DIA} step={a % 5 || b % 5 ? 1 : 5} value={v} data-ponta={qual} aria-label={qual === 'de' ? t('A partir de') : t('Até')} aria-valuetext={horaDe(v)}
      onChange={(e) => {
        const novo = moverPonta(qual, Number(e.target.value), outra);
        mudar(horaGravada(qual === 'de' ? novo : a), horaGravada(qual === 'ate' ? novo : b));
      }} />
  );
  return (
    <div className="janela">
      <b>{textoJanela(a, b)}</b>
      <div className="janela-barra"><span className="trilho" style={{ background }} />{ponta('de', a, b)}{ponta('ate', b, a)}</div>
      <div className="janela-escala">{[0, 6, 12, 18, 24].map((h) => <span key={h}>{horaDe(h * 60)}</span>)}</div>
    </div>
  );
}

// Chave com dois estados por extenso.
export const ChaveDupla = ({ ligada, textos, nome, mudar }: { ligada: boolean; textos: [string, string]; nome: string; mudar: (sim: boolean) => void }) => (
  <label className="chave-dupla"><Chave ligada={ligada} nome={nome} mudar={mudar} /><span>{ligada ? textos[0] : textos[1]}</span></label>
);

// Texto dos blueprints: **negrito**.
export const TextoRico = ({ t: texto }: { t: string }) => <>{texto.split(/\*\*(.+?)\*\*/g).map((x, n) => (n % 2 ? <b key={n}>{x}</b> : x))}</>;

export function Sumiu({ casa, ids }: { casa: Casa; ids: string[] }) {
  const foram = sumidos(casa, ids);
  return foram.length ? <p className="aviso">{t('Não está mais na casa: {lista}. Sai da rotina na próxima mudança.', { lista: foram.join(', ') })}</p> : null;
}

// Aparelhos num seletor, por cômodo.
export const OpcoesAparelho = ({ ops }: { ops: Opcao[] }) =>
  porComodo(ops).map(([c, l]) => {
    const itens = l.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>);
    return c ? <optgroup key={c} label={c}>{itens}</optgroup> : itens;
  });
export function Seletor({ valor, vazio, nome, campo, mudar, children }: { valor?: string; vazio: string; nome?: string; campo?: string; mudar: (v: string) => void; children: ReactNode }) {
  return <select data-m={campo} aria-label={nome || vazio} value={valor || ''} onChange={(e) => mudar(e.target.value)}><option value="" disabled>{vazio}</option>{children}</select>;
}

// Vários aparelhos, uma chave em cada um. Moradores e perfis têm a chave Todos: ligada, marca todos e trava as
// outras; desligada, desmarca todos.
export function Escolha({ ops, marcados, grupoTodos, mudar }: { ops: Opcao[]; marcados: string[]; grupoTodos?: string; mudar: (ids: string[]) => void }) {
  const todos = Boolean(grupoTodos && marcados.includes(grupoTodos));
  return (
    <>
      {grupoTodos ? (
        <div className="escolha-lista"><label><span>{t('Todos')}<small>{t('Inclui quem for cadastrado depois.')}</small></span><Chave ligada={todos} mudar={(sim) => mudar(sim ? [grupoTodos] : [])} /></label></div>
      ) : ops.length > 1 && (
        <div className="escolha-topo"><button type="button" className="link" onClick={() => mudar(ops.map((o) => o.id))}>{t('Escolher todos')}</button><button type="button" className="link" onClick={() => mudar([])}>{t('Nenhum')}</button></div>
      )}
      {porComodo(ops).map(([c, l]) => (
        <div key={c}>
          {c && <h5>{c}</h5>}
          <div className="escolha-lista">
            {l.map((o) => <label key={o.id} data-opcao={o.id}><span>{o.nome}</span><Chave ligada={todos || marcados.includes(o.id)} travada={todos} mudar={(sim) => mudar(sim ? [...marcados, o.id] : marcados.filter((x) => x !== o.id))} /></label>)}
          </div>
        </div>
      ))}
      {!ops.length && <p className="sub">{t('Esta casa não tem aparelhos deste tipo.')}</p>}
    </>
  );
}

// ---------- Quadro de três colunas: manter como está, apagar, acender ----------
// Arrastar muda de coluna; os botões do cartão fazem o mesmo, para quem usa o teclado.
const COLUNAS: [Coluna, string, string][] = [['manter', t('Manter como está'), t('Manter')], ['apagar', t('Apagar'), t('Apagar')], ['acender', t('Acender'), t('Acender')]];
export function Quadro({ ops, onde, nota, mover }: { ops: Opcao[]; onde: (id: string) => Coluna; nota?: string; mover: (id: string, para: Coluna) => void }) {
  const [arrastado, arrastar] = useState('');
  const [alvo, setAlvo] = useState<Coluna | ''>('');
  const quadro = useRef<HTMLDivElement>(null);
  const focar = useRef('');
  useEffect(() => {
    if (focar.current) quadro.current?.querySelector<HTMLElement>(`[data-cartao="${CSS.escape(focar.current)}"] button`)?.focus();
    focar.current = '';
  });
  const soltar = () => {
    arrastar('');
    setAlvo('');
  };
  return (
    <div className="quadro" ref={quadro}>
      {COLUNAS.map(([c, titulo]) => (
        <section key={c} className={`coluna-quadro ${alvo === c ? 'alvo' : ''}`} data-coluna={c} aria-label={titulo}
          onDragOver={(e: DragEvent) => { if (!arrastado) return; e.preventDefault(); setAlvo(c); }}
          onDrop={(e: DragEvent) => { if (!arrastado) return; e.preventDefault(); if (onde(arrastado) !== c) mover(arrastado, c); soltar(); }}>
          <h4>{titulo}</h4>
          {c === 'acender' && nota && <small>{nota}</small>}
          <div className="coluna-itens">
            {ops.filter((o) => onde(o.id) === c).map((o) => (
              <div key={o.id} className={`cartao ${arrastado === o.id ? 'arrastando' : ''}`} draggable data-cartao={o.id} onDragEnd={soltar}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); arrastar(o.id); }}>
                <span className="cartao-nome"><Icone nome={iconeDe({ dominio: o.id.split('.')[0] })} /><span>{o.nome}{o.comodo && <small>{o.comodo}</small>}</span></span>
                <span className="cartao-botoes">{COLUNAS.filter(([x]) => x !== c).map(([x, , verbo]) => <button key={x} type="button" data-mover={x} onClick={() => { focar.current = o.id; mover(o.id, x); }}>{verbo}</button>)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
