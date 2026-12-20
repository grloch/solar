// Perfis e conjuntos de permissões. O conjunto diz o que se vê e comanda; o perfil recebe conjuntos; o morador
// tem um perfil. O Administrador aparece travado: o acesso total dele não se edita (o programa também não deixa).
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { textoEstado, type Comodo, type Item } from '../casa/aparelhos';
import { Carregando, Msg, Tela, Topo } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';

export type PermAba = 'perfis' | 'permissoes'; // item aberto no submenu: os perfis ou os conjuntos
type Nivel = 'oculto' | 'ver' | 'controlar';
type Regras = Record<string, Nivel>;
interface Dono {
  conjuntos: string[];
  regras: Regras;
}
interface Conjunto {
  id: string;
  nome: string;
  regras: Regras;
}
interface Perfil extends Dono {
  id: string;
  nome: string;
  descricao: string;
  soRedeDeCasa: boolean;
  criado?: boolean;
}
interface MoradorPerm {
  id: string;
  nome: string;
  perfil: string;
  proprio: Dono | null;
}
interface Lido extends Resposta {
  admin?: boolean;
  comodos: Comodo[];
  tipos: { id: string; nome: string; dominios: string[] }[];
  conjuntos: Conjunto[];
  perfis: Perfil[];
  moradores: MoradorPerm[];
  administradores: string[];
}
// Cópia em edição. Morador sem regras próprias (null) segue o padrão do perfil.
interface Permissoes {
  conjuntos: Conjunto[];
  perfis: Record<string, Perfil>;
  moradores: Record<string, Dono | null>;
}
// O que o editor mostra: as permissões de um morador, de um perfil ou de um conjunto.
interface Alvo {
  de: 'morador' | 'perfil' | 'conjunto';
  id: string;
}

const NIVEL_ROTULO: Record<Nivel, string> = { oculto: 'Não vê', ver: 'Só vê', controlar: 'Controla' };
const NIVEIS: Nivel[] = ['oculto', 'ver', 'controlar'];
const novoId = (nome: string, padrao: string) =>
  `${nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || padrao}-${Math.random().toString(36).slice(2, 6)}`;

// Campo de texto que só conta como mudança ao sair dele (ou no Enter).
function CampoTexto({ valor, guardar, ...resto }: { valor: string; guardar: (v: string) => void } & InputHTMLAttributes<HTMLInputElement>) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  const sair = () => texto.trim() !== valor && guardar(texto.trim());
  return <input {...resto} value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={sair} onKeyDown={(e) => e.key === 'Enter' && sair()} />;
}

const Conjuntos = ({ todos, marcados, mudar }: { todos: Conjunto[]; marcados: string[]; mudar: (lista: string[]) => void }) => (
  <div className="checks">
    {todos.map((c) => <label key={c.id}><input type="checkbox" data-conjunto={c.id} checked={marcados.includes(c.id)} onChange={(e) => mudar(e.target.checked ? [...marcados, c.id] : marcados.filter((x) => x !== c.id))} />{c.nome}</label>)}
    {!todos.length && <span className="sub">Nenhum conjunto criado.</span>}
  </div>
);

export default function Perfis({ aba, mudarAba, volta, abriu }: { aba: PermAba; mudarAba: (a: PermAba) => void; volta: number; abriu: (nome: string) => void }) {
  const [disp, setDisp] = useState<Lido | null>(null);
  const [perm, setPerm] = useState<Permissoes | null>(null);
  const [erro, setErro] = useState('');
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  const [agrupar, setAgrupar] = useState<'tipo' | 'comodo'>('tipo'); // por tipo, luzes por último
  const [nomePerfil, setNomePerfil] = useState('');
  const [nomeConjunto, setNomeConjunto] = useState('');
  const [msg, avisar] = useMensagem();
  const tela = useRef<HTMLDivElement>(null);
  const atual = useRef(perm); // o botão Salvar logo depois de sair de um campo já leva a mudança
  atual.current = perm;

  const carregar = useCallback(async () => {
    const r = await chamar<Lido>('dispositivos:ler');
    if (!r.ok || !r.admin) return setErro(r.mensagem || 'Só um administrador mexe nos perfis.');
    setErro('');
    setDisp(r);
    setPerm({
      conjuntos: structuredClone(r.conjuntos),
      perfis: Object.fromEntries(r.perfis.map((p) => [p.id, structuredClone(p)])),
      moradores: Object.fromEntries(r.moradores.map((m) => [m.id, structuredClone(m.proprio)])),
    });
  }, []);
  useEffect(() => void carregar().catch((e) => setErro(limparErro(e))), [carregar]);
  useEffect(() => setAlvo(null), [volta]); // Perfis de novo, na lateral: fecha o editor, sem perder o que falta salvar
  const noMenu = !alvo ? ''
    : alvo.de === 'conjunto' ? perm?.conjuntos.find((c) => c.id === alvo.id)?.nome || ''
      : alvo.de === 'perfil' ? `Exceções: ${perm?.perfis[alvo.id]?.nome || ''}`
        : disp?.moradores.find((m) => m.id === alvo.id)?.nome || '';
  useEffect(() => {
    abriu(noMenu);
    return () => abriu('');
  }, [noMenu, abriu]);
  const novoPerfil = useRef('');
  useEffect(() => {
    if (novoPerfil.current) tela.current?.querySelector(`[data-perfil="${novoPerfil.current}"]`)?.scrollIntoView({ block: 'center' });
    novoPerfil.current = '';
  });

  if (erro || !disp || !perm) return <Tela id="perfis">{erro ? <Msg m={{ texto: erro, tipo: 'aviso' }} /> : <Carregando />}</Tela>;

  // Mexe numa cópia das permissões.
  const mudar = (fn: (p: Permissoes) => void) => {
    const copia = structuredClone(atual.current!);
    fn(copia);
    atual.current = copia;
    setPerm(copia);
    avisar('Há mudanças não salvas. Clique em Salvar para valer.', 'aviso');
  };
  const editar = (a: Alvo | null) => {
    setAlvo(a);
    if (a) mudarAba(a.de === 'conjunto' ? 'permissoes' : 'perfis');
    tela.current?.scrollTo(0, 0);
  };

  const moradorDe = (id: string) => disp.moradores.find((m) => m.id === id)!;
  const nomeDoPerfil = (id: string) => perm.perfis[id]?.nome || '';
  const efetivas = (id: string): Dono => perm.moradores[id] || perm.perfis[moradorDe(id).perfil] || { conjuntos: [], regras: {} };
  const tipoDe = (dominio: string) => disp.tipos.find((t) => t.dominios.includes(dominio))?.id || 'outros';
  const quemUsa = (id: string) => [
    ...Object.values(perm.perfis).filter((p) => p.conjuntos.includes(id)).map((p) => `perfil ${p.nome}`),
    ...disp.moradores.filter((m) => perm.moradores[m.id]?.conjuntos.includes(id)).map((m) => m.nome),
  ];
  const nomeDaChave = (chave: string) => {
    if (chave === '*') return 'Casa toda';
    if (chave.startsWith('tipo:')) return disp.tipos.find((t) => t.id === chave.slice(5))?.nome || chave.slice(5);
    if (chave.startsWith('area:')) return disp.comodos.find((c) => c.id === chave.slice(5))?.nome || chave.slice(5);
    return disp.comodos.flatMap((c) => c.itens).find((i) => i.id === chave)?.nome || chave;
  };
  const resumo = (regras: Regras) => {
    const todas = Object.entries(regras).map(([k, n]) => `${nomeDaChave(k)}: ${NIVEL_ROTULO[n].toLowerCase()}`);
    if (!todas.length) return 'Sem regras ainda: não libera nada.';
    return todas.slice(0, 4).join(' · ') + (todas.length > 4 ? ` · e mais ${todas.length - 4}` : '');
  };
  // Mesma conta do programa (permissoes.mjs), só para mostrar na tela o que fica valendo.
  const nivelEfetivo = (id: string, item: Item): { nivel: Nivel; de: string } => {
    const m = efetivas(id);
    const deQuem = perm.moradores[id] ? 'deste morador' : `perfil ${nomeDoPerfil(moradorDe(id).perfil)}`;
    for (const k of [item.id, item.comodo && `area:${item.comodo}`, `tipo:${tipoDe(item.dominio)}`, '*'].filter(Boolean)) {
      if (m.regras[k]) return { nivel: m.regras[k], de: deQuem };
      const achados = m.conjuntos.flatMap((c) => perm.conjuntos.find((x) => x.id === c && x.regras[k]) || []);
      if (achados.length) {
        const c = achados.reduce((a, b) => (NIVEIS.indexOf(b.regras[k]) > NIVEIS.indexOf(a.regras[k]) ? b : a));
        return { nivel: c.regras[k], de: c.nome };
      }
    }
    return { nivel: 'oculto', de: '' };
  };

  const criarPerfil = () => {
    const nome = nomePerfil.trim();
    if (!nome) return avisar('Dê um nome para o perfil.', 'erro');
    if (['administrador', ...Object.values(perm.perfis).map((p) => p.nome.toLowerCase())].includes(nome.toLowerCase())) return avisar('Já existe um perfil com esse nome.', 'erro');
    const id = novoId(nome, 'perfil');
    mudar((p) => void (p.perfis[id] = { id, nome, descricao: '', soRedeDeCasa: true, criado: true, conjuntos: [], regras: {} }));
    setNomePerfil('');
    novoPerfil.current = id;
    avisar('Perfil criado sem nenhuma permissão. Marque os conjuntos dele e clique em Salvar.', 'aviso');
  };
  const apagarPerfil = (id: string) => {
    const usam = disp.moradores.filter((m) => m.perfil === id).map((m) => m.nome);
    if (usam.length) return avisar(`Este perfil está em uso por ${usam.join(', ')}. Troque o perfil em Moradores antes de apagar.`, 'erro');
    mudar((p) => void delete p.perfis[id]);
  };
  const criarConjunto = () => {
    const nome = nomeConjunto.trim();
    if (!nome) return avisar('Dê um nome para o conjunto.', 'erro');
    const id = novoId(nome, 'conjunto');
    mudar((p) => void p.conjuntos.push({ id, nome, regras: {} }));
    setNomeConjunto('');
    editar({ de: 'conjunto', id });
  };
  const apagarConjunto = (id: string) => {
    const usam = quemUsa(id);
    if (usam.length && !confirm(`Apagar este conjunto? Perdem as permissões dele: ${usam.join(', ')}.`)) return;
    mudar((p) => {
      p.conjuntos = p.conjuntos.filter((c) => c.id !== id);
      for (const d of [...Object.values(p.moradores), ...Object.values(p.perfis)]) if (d) d.conjuntos = d.conjuntos.filter((x) => x !== id);
    });
  };
  const salvar = async () => {
    avisar('Salvando...');
    const r = await chamar('permissoes:salvar', atual.current);
    if (r.ok) await carregar();
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
  };

  // Um cartão por perfil: os conjuntos dele e os moradores.
  const cartaoPerfil = (p: Perfil) => {
    const quem = disp.moradores.filter((m) => m.perfil === p.id);
    const excecoes = Object.keys(p.regras).length;
    const trocar = (novo: Partial<Perfil>) => mudar((x) => void Object.assign(x.perfis[p.id], novo));
    return (
      <section key={p.id} className="perfil-cartao" data-perfil={p.id}>
        {p.criado ? (
          <>
            <div className="grade">
              <label>Nome<CampoTexto maxLength={60} valor={p.nome} guardar={(nome) => trocar({ nome })} /></label>
              <label>Descrição (opcional)<CampoTexto maxLength={200} valor={p.descricao} guardar={(descricao) => trocar({ descricao })} /></label>
            </div>
            <div className="checks"><label><input type="checkbox" checked={p.soRedeDeCasa} onChange={(e) => trocar({ soRedeDeCasa: e.target.checked })} />Só entra pela rede de casa</label></div>
          </>
        ) : <><h3>{p.nome}</h3><p className="sub">{p.descricao}</p></>}
        <p className="perfil-rotulo">Conjuntos de permissões</p>
        <Conjuntos todos={perm.conjuntos} marcados={p.conjuntos} mudar={(conjuntos) => trocar({ conjuntos })} />
        <p className="perfil-rotulo">Moradores</p>
        <div className="checks">
          {quem.map((m) => <button key={m.id} className="link" onClick={() => editar({ de: 'morador', id: m.id })}>{m.nome}{perm.moradores[m.id] && ' (personalizado)'}</button>)}
          {!quem.length && <span className="sub">Nenhum. O perfil de cada um se escolhe em Moradores.</span>}
        </div>
        <div className="acoes esquerda">
          <button data-excecoes onClick={() => editar({ de: 'perfil', id: p.id })}>Exceções do perfil{excecoes > 0 && ` (${excecoes})`}</button>
          {p.criado && <button data-perfil-apagar onClick={() => apagarPerfil(p.id)}>Apagar perfil</button>}
        </div>
      </section>
    );
  };

  // O editor de regras, aparelho por aparelho, de um conjunto, de um perfil ou de um morador.
  const editor = ({ de, id }: Alvo) => {
    const conjunto = perm.conjuntos.find((c) => c.id === id);
    const morador = de === 'morador' ? moradorDe(id) : null;
    const segue = Boolean(morador && !perm.moradores[id]);
    const regras = de === 'morador' ? efetivas(id).regras : de === 'perfil' ? perm.perfis[id]?.regras : conjunto?.regras;
    if (!regras) return null;
    const trocarRegra = (chave: string, nivel: string) =>
      mudar((p) => {
        const r = de === 'morador' ? p.moradores[id]!.regras : de === 'perfil' ? p.perfis[id].regras : p.conjuntos.find((c) => c.id === id)!.regras;
        if (nivel) r[chave] = nivel as Nivel;
        else delete r[chave];
      });
    const seletor = (chave: string) => (
      <select data-regra={chave} aria-label={`Permissão: ${nomeDaChave(chave)}`} disabled={segue} value={regras[chave] || ''} onChange={(e) => trocarRegra(chave, e.target.value)}>
        <option value="">{chave === '*' ? 'Sem regra' : 'Herdar'}</option>
        {NIVEIS.map((n) => <option key={n} value={n}>{NIVEL_ROTULO[n]}</option>)}
      </select>
    );
    const fica = (item: Item) => {
      if (!morador) return null;
      const r = nivelEfetivo(id, item);
      return <span className="fica">Fica: {NIVEL_ROTULO[r.nivel]}{r.de && ` (${r.de})`}</span>;
    };
    // Por tipo (na ordem de TIPOS, luzes por último) ou por cômodo. Cada grupo traz a chave da regra que vale
    // para ele inteiro (tipo:<id> ou area:<id>).
    const itens = disp.comodos.flatMap((c) => c.itens.map((i) => ({ ...i, comodoNome: c.id ? c.nome : '' })));
    const grupos = (
      agrupar === 'comodo'
        ? disp.comodos.map((c) => ({ nome: c.nome, chave: c.id ? `area:${c.id}` : '', itens: itens.filter((i) => i.comodo === c.id) }))
        : [...disp.tipos, { id: 'outros', nome: 'Outros' }].map((t) => ({ nome: t.nome, chave: t.id === 'outros' ? '' : `tipo:${t.id}`, itens: itens.filter((i) => tipoDe(i.dominio) === t.id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) })).filter((g) => g.itens.length)
    );
    const personalizar = () => mudar((p) => void (p.moradores[id] = structuredClone({ conjuntos: efetivas(id).conjuntos, regras: efetivas(id).regras })));
    return (
      <div key={`${de}:${id}`} className="subpagina">
        <Topo>
          <button id="perm-voltar" className="link" onClick={() => editar(null)}>{aba === 'permissoes' ? 'Voltar para Permissões' : 'Voltar para Perfis'}</button>
          <h2>{conjunto ? `Conjunto: ${conjunto.nome}` : morador ? `Permissões de ${morador.nome}` : `Exceções do perfil ${nomeDoPerfil(id)}`}</h2>
        </Topo>
        <div className="caixa">
          {conjunto && <><label>Nome<CampoTexto key={id} id="conjunto-renomear" className="curto" maxLength={60} valor={conjunto.nome} guardar={(nome) => nome && mudar((p) => void (p.conjuntos.find((c) => c.id === id)!.nome = nome))} /></label>
            <small>O que estiver em "Herdar" segue a regra do cômodo, do tipo ou da casa toda. Sem regra nenhuma, o aparelho não aparece.</small></>}
          {de === 'perfil' && <small>Regras só deste perfil. No mesmo aparelho, cômodo ou tipo, elas vencem as dos conjuntos. Para reaproveitar em outros perfis, prefira um conjunto.</small>}
          {morador && segue && <><b>Segue o perfil {nomeDoPerfil(morador.perfil)}</b> <small>Mudou o perfil, muda para {morador.nome} também.</small><div className="checks"><button id="morador-personalizar" onClick={personalizar}>Personalizar só para este morador</button></div></>}
          {morador && !segue && <><b>Conjuntos deste morador</b> <small>Não segue mais o perfil {nomeDoPerfil(morador.perfil)}.</small>
            <Conjuntos todos={perm.conjuntos} marcados={perm.moradores[id]!.conjuntos} mudar={(l) => mudar((p) => void (p.moradores[id]!.conjuntos = l))} />
            <div className="checks"><button id="morador-padrao" onClick={() => mudar((p) => void (p.moradores[id] = null))}>Voltar a seguir o perfil</button></div></>}
        </div>
        <div className="agrupar"><span className="sub">Agrupar por</span>{([['tipo', 'Tipo'], ['comodo', 'Cômodo']] as const).map(([g, nome]) => <button key={g} className={agrupar === g ? 'ativo' : ''} onClick={() => setAgrupar(g)}>{nome}</button>)}</div>
        <div>
          <div className="disp-linha cabeca"><span>Aparelho</span><span>{agrupar === 'tipo' && 'Cômodo'}</span><span>Estado</span><span>Permissão</span><span /></div>
          <div className="disp-linha todos"><span>Todos os aparelhos da casa</span><span /><span />{seletor('*')}<span /></div>
          {grupos.map((g) => (
            <section key={g.chave || g.nome} className="disp-comodo">
              <div className="disp-linha comodo-linha"><span>{g.nome}</span><span /><span />{g.chave ? seletor(g.chave) : <span />}<span /></div>
              {g.itens.map((i) => <div key={i.id} className="disp-linha"><span>{i.nome}</span><span className="sub">{agrupar === 'tipo' && (i.comodoNome || '—')}</span><span className="sub">{textoEstado(i)}</span>{seletor(i.id)}{fica(i)}</div>)}
            </section>
          ))}
          {!grupos.length && <p className="vazio">A casa ainda não tem aparelhos. Eles aparecem aqui assim que forem adicionados à central.</p>}
        </div>
      </div>
    );
  };

  return (
    <Tela id="perfis" ref={tela}>
      {alvo ? editor(alvo) : aba === 'perfis' ? (
        <div key="perfis" className="pagina">
          <Topo><h2>Perfis</h2></Topo>
          <p className="sub">Crie um perfil e atribua a ele conjuntos de permissões. Cada morador tem um perfil, escolhido em Moradores.</p>
          <div className="criar"><input id="perfil-nome" maxLength={60} placeholder="Nome do novo perfil" aria-label="Nome do novo perfil" value={nomePerfil} onChange={(e) => setNomePerfil(e.target.value)} /><button id="perfil-criar" onClick={criarPerfil}>Criar perfil</button></div>
          <section className="perfil-cartao travado">
            <h3>Administrador</h3>
            <p className="sub">Acesso total à casa e ao Solar, sempre. Este perfil não pode ser editado nem apagado.</p>
            <p className="perfil-rotulo">Moradores</p>
            <p>{disp.administradores.join(', ') || <span className="sub">Nenhum.</span>}</p>
          </section>
          {Object.values(perm.perfis).map(cartaoPerfil)}
        </div>
      ) : (
        <div key="conjuntos" className="pagina">
          <Topo><h2>Conjuntos de permissões</h2></Topo>
          <p className="sub">Cada conjunto diz o que se vê e o que se comanda: um aparelho, um cômodo, um tipo ou a casa toda. O mesmo conjunto serve para vários perfis.</p>
          <div className="criar"><input id="conjunto-nome" maxLength={60} placeholder="Nome do novo conjunto" aria-label="Nome do novo conjunto" value={nomeConjunto} onChange={(e) => setNomeConjunto(e.target.value)} /><button id="conjunto-criar" onClick={criarConjunto}>Criar conjunto</button></div>
          {perm.conjuntos.map((c) => (
            <section key={c.id} className="perfil-cartao" data-conjunto-id={c.id}>
              <h3>{c.nome}</h3>
              <p className="sub">{resumo(c.regras)}</p>
              <p className="sub">Atribuído a: {quemUsa(c.id).join(', ') || 'ninguém ainda'}.</p>
              <div className="acoes esquerda"><button onClick={() => editar({ de: 'conjunto', id: c.id })}>Editar permissões</button><button onClick={() => apagarConjunto(c.id)}>Apagar conjunto</button></div>
            </section>
          ))}
          {!perm.conjuntos.length && <p className="vazio">Nenhum conjunto criado.</p>}
        </div>
      )}
      <div className="acoes esquerda salvar-fixo"><button id="perfis-salvar" className="primario" onClick={salvar}>Salvar</button><Msg m={msg} id="perfis-msg" /></div>
    </Tela>
  );
}
