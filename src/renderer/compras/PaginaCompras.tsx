// Página Compras, trazida do painel do mordomo: a lista de compras da casa, igual para todos (as listas todo.* da
// central: a "Lista de compras" do próprio HA, o Bring ou outra conectada). Quem controla acrescenta, marca como
// comprado (com 3 s para desfazer, como no painel), edita, apaga e limpa os comprados; quem só vê, só vê.
import { useEffect, useRef, useState } from 'react';
import { Carregando, Icone, Tela, Topo } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { t } from '../idioma';

interface Item {
  uid: string;
  texto: string;
  descricao: string;
}
interface Lista {
  id: string;
  nome: string;
  faltam: number;
  nivel: string;
}
type Dados = Resposta & { listas: Lista[]; atual?: string; nivel?: string; abertos: Item[]; comprados: Item[] };

const LER_MS = 5000;
const DESFAZER_MS = 3000;

export default function PaginaCompras() {
  const [d, setD] = useState<Dados | null>(null);
  const [qual, setQual] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<{ uid: string; texto: string } | null>(null);
  const [verComprados, setVerComprados] = useState(false);
  const relogios = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const parado = useRef(false); // editando: não relê por cima

  const ler = async (lista = qual) => {
    const r = await chamar<Dados>('compras:ler', lista).catch((e): Dados => ({ ok: false, mensagem: limparErro(e), listas: [], abertos: [], comprados: [] }));
    setD(r);
  };
  useEffect(() => {
    ler();
    const relogio = setInterval(() => !parado.current && ler(), LER_MS);
    return () => clearInterval(relogio);
  }, [qual]);
  useEffect(() => () => relogios.current.forEach((instante) => clearTimeout(instante)), []);
  parado.current = Boolean(editando);

  const lista = d?.atual;
  const controla = d?.nivel === 'controlar';
  async function mudar(acao: string, dados?: object) {
    setErro('');
    const r = await chamar<Resposta>('compras:mudar', lista, acao, dados).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) setErro(r.mensagem || t('A central não respondeu.'));
    await ler();
    return r.ok;
  }
  const adicionar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim() || ocupado) return;
    setOcupado(true);
    if (await mudar('adicionar', { texto })) setTexto('');
    setOcupado(false);
  };
  // Marcar como comprado: 3 s para desfazer, depois vai para a central.
  const tocar = (i: Item) => {
    const item = relogios.current.get(i.uid);
    if (item) {
      clearTimeout(item);
      relogios.current.delete(i.uid);
      setMarcadas((s) => new Set([...s].filter((x) => x !== i.uid)));
      return;
    }
    setMarcadas((s) => new Set(s).add(i.uid));
    relogios.current.set(
      i.uid,
      setTimeout(async () => {
        relogios.current.delete(i.uid);
        await mudar('marcar', { uid: i.uid, feito: true });
        setMarcadas((s) => new Set([...s].filter((x) => x !== i.uid)));
      }, DESFAZER_MS),
    );
  };
  const salvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    if (await mudar('renomear', { uid: editando.uid, texto: editando.texto })) setEditando(null);
  };
  const apagar = async (i: Item) => {
    if (confirm(t('Tirar "{texto}" da lista?', { texto: i.texto }))) await mudar('apagar', { uid: i.uid });
  };
  const limpar = async () => {
    if (confirm(t('Apagar os {length} itens comprados? Eles saem da lista de vez.', { length: d?.comprados.length }))) await mudar('limpar');
  };

  return (
    <Tela id="compras">
      <Topo>
        <h2>{t('Compras')}</h2>
        <p className="sub">{t('A lista da casa, igual para todos.')}{d?.ok && !controla && d.listas.length > 0 && ' ' + t('Você pode ver a lista, mas não mudar.')}</p>
      </Topo>
      {!d ? <Carregando />
        : !d.ok ? <p className="aviso">{t('Não deu para falar com a central: {mensagem}', { mensagem: d.mensagem })}</p>
        : !d.listas.length ? <p className="apagado">{t('Nenhuma lista de compras à vista.')}</p>
        : (
          <div className="compras">
            {d.listas.length > 1 && (
              <div className="compras-listas" role="group" aria-label={t('Listas')}>
                {d.listas.map((l) => <button key={l.id} className={`agenda-visao ${l.id === lista ? 'ativo' : ''}`} aria-pressed={l.id === lista} onClick={() => (setEditando(null), setQual(l.id))}>{l.nome}{l.faltam > 0 && <small>{l.faltam}</small>}</button>)}
              </div>
            )}
            {controla && (
              <form className="compras-nova" onSubmit={adicionar}>
                <input data-campo="nova-compra" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t('O que comprar')} aria-label={t('O que comprar')} maxLength={200} disabled={ocupado} autoFocus />
                <button className="primario" type="submit" disabled={ocupado || !texto.trim()}>{t('Adicionar')}</button>
              </form>
            )}
            {erro && <p className="aviso">{erro}</p>}

            <section className="hoje-secao">
              <h3>{t('Falta comprar')}{d.abertos.length > 0 && <span className="hoje-extra"> · {d.abertos.length}</span>}</h3>
              {!d.abertos.length ? <p className="apagado">{t('Nada na lista.')}</p> : (
                <ul className="hoje-lista">
                  {d.abertos.map((i) => {
                    const marcada = marcadas.has(i.uid);
                    if (editando?.uid === i.uid)
                      return (
                        <li key={i.uid} className="hoje-item">
                          <form className="compras-editar" onSubmit={salvarEdicao}>
                            <input aria-label={t('Novo texto de {texto}', { texto: i.texto })} value={editando.texto} maxLength={200} autoFocus onChange={(e) => setEditando({ uid: i.uid, texto: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEditando(null)} />
                            <button className="primario" type="submit" disabled={!editando.texto.trim()}>{t('Salvar')}</button>
                            <button type="button" onClick={() => setEditando(null)}>{t('Cancelar')}</button>
                          </form>
                        </li>
                      );
                    const corpo = (
                      <>
                        <Icone nome={marcada ? 'feito' : 'circulo'} />
                        <span className="hoje-texto">{i.texto}</span>
                        {i.descricao && <span className="hoje-detalhe">{i.descricao}</span>}
                      </>
                    );
                    return (
                      <li key={i.uid} className={`hoje-item ${marcada ? 'feito' : ''}`}>
                        {controla ? <button className="hoje-linha" onClick={() => tocar(i)} title={marcada ? t('Desfazer') : t('Marcar como comprado')}>{corpo}</button> : <div className="hoje-linha">{corpo}</div>}
                        {controla && (marcada
                          ? <button className="hoje-desfazer" onClick={() => tocar(i)}>{t('Desfazer')}</button>
                          : <>
                              <button className="hoje-editar-botao" onClick={() => setEditando({ uid: i.uid, texto: i.texto })} aria-label={t('Editar {texto}', { texto: i.texto })}>{t('Editar')}</button>
                              <button className="hoje-editar-botao" onClick={() => apagar(i)} aria-label={t('Apagar {texto}', { texto: i.texto })}>{t('Apagar')}</button>
                            </>)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {d.comprados.length > 0 && (
              <section className="hoje-secao">
                <h3>
                  <button className="hoje-titulo-link" aria-expanded={verComprados} onClick={() => setVerComprados((v) => !v)}>{t('Comprados')}</button>
                  <span className="hoje-extra"> · {d.comprados.length}</span>
                </h3>
                {verComprados && (
                  <>
                    <ul className="hoje-lista">
                      {d.comprados.map((i) => (
                        <li key={i.uid} className="hoje-item feito">
                          <div className="hoje-linha"><Icone nome="feito" /><span className="hoje-texto">{i.texto}</span></div>
                          {controla && <button className="hoje-editar-botao" onClick={() => mudar('marcar', { uid: i.uid, feito: false })} aria-label={t('Voltar {texto} para a lista', { texto: i.texto })}>{t('Voltar para a lista')}</button>}
                        </li>
                      ))}
                    </ul>
                    {controla && <div className="compras-limpar"><button onClick={limpar}>{t('Limpar comprados')}</button></div>}
                  </>
                )}
              </section>
            )}
          </div>
        )}
    </Tela>
  );
}
