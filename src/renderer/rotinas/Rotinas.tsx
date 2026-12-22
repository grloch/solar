// Rotinas: o que a casa faz sozinha. A lista, a rotina aberta e o salvamento automático.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Carregando, Chave, Msg, Tela, Topo } from '../comum';
import { SEM_MENSAGEM, chamar, limparErro, useMensagem, type Mensagem, type Resposta } from '../solar';
import { aoAbrir, avisoDePresenca, estadoRotina, opcaoDe, rotinaVazia, type Casa, type Definicao, type Rotina, type Valores } from './logica';
import MinhaRotina from './MinhaRotina';
import { TextoRico } from './pecas';
import RotinaPronta from './RotinaPronta';
import { t } from '../idioma';

const NOVA = 'nova'; // a rotina aberta que ainda não foi salva
const SALVAR_MS = 800;
interface Salva extends Resposta {
  id: string;
  entidade: string;
  incompleta?: boolean;
}
// A rotina aberta. vez muda a cada abertura: o formulário começa de novo, e não quando a rotina nova ganha id.
interface Aberta {
  id: string;
  vez: number;
  minha?: Definicao;
  minhaAoAbrir?: Definicao;
  valores?: Valores;
  valoresAoAbrir?: Valores;
}

function EstadoEChave({ rotina, nome, esperando, ligar }: { rotina?: Rotina; nome: string; esperando: boolean; ligar: (sim: boolean) => void }) {
  const revisar = Boolean(rotina?.faltam?.length);
  return (
    <>
      <span className={`rotina-estado ${revisar ? 'revisar' : rotina?.ligada ? 'ok' : ''}`}>{estadoRotina(rotina)}</span>
      <Chave nome={nome} ligada={Boolean(rotina?.ligada)} travada={esperando} mudar={ligar} />
    </>
  );
}

export default function Rotinas({ visivel, volta, abriu, irMoradores }: { visivel: boolean; volta: number; abriu: (nome: string) => void; irMoradores: () => void }) {
  const [casa, desenharCasa] = useState<Casa | null>(null);
  const [aberta, desenharAberta] = useState<Aberta | null>(null);
  const [esperando, esperar] = useState(''); // rotina ligando ou desligando
  const [msgTela, avisarTela] = useMensagem();
  const [msgRotina, setMsgRotina] = useState<Mensagem>(SEM_MENSAGEM);
  const tela = useRef<HTMLDivElement>(null);
  const focar = useRef('');

  // Os mesmos dados, para o que acontece fora do desenho (salvar sozinho, respostas da central).
  const daCasa = useRef<Casa | null>(null);
  const daAberta = useRef<Aberta | null>(null);
  const mexida = useRef(false); // mudança ainda não salva
  const salvarEm = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fila = useRef<Promise<unknown>>(Promise.resolve());
  const guardarCasa = (c: Casa) => desenharCasa((daCasa.current = c));
  const guardarAberta = (a: Aberta | null) => desenharAberta((daAberta.current = a));
  const rotinaDe = (id?: string) => daCasa.current?.rotinas.find((x) => x.id === id);
  const trocar = (id: string, novo: Partial<Rotina>) => guardarCasa({ ...daCasa.current!, rotinas: daCasa.current!.rotinas.map((r) => (r.id === id ? { ...r, ...novo } : r)) });
  const avisarRotina = (texto = '', tipo = '') => setMsgRotina({ texto, tipo });
  // Um pedido por vez (salvar, ligar, apagar), na ordem.
  const naFila = <T,>(fn: () => Promise<T>): Promise<T> => {
    const p = fila.current.then(fn, fn);
    fila.current = p.catch(() => {});
    return p;
  };
  const pedir = <T extends Resposta = Resposta>(canal: string, ...args: unknown[]) => chamar<T>(canal, ...args).catch((e) => ({ ok: false, mensagem: limparErro(e) }) as T);

  const carregar = useCallback(async () => {
    const r = await pedir<Resposta & Casa>('rotinas:ler');
    if (!r.ok) return avisarTela(r.mensagem, 'erro');
    avisarTela();
    if (!mexida.current) guardarCasa(r);
  }, [avisarTela]);

  const abrir = (id: string) => {
    const item = rotinaDe(id);
    avisarTela();
    avisarRotina();
    mexida.current = false;
    const minha = id === NOVA ? rotinaVazia() : item?.minha;
    const valores = minha ? undefined : aoAbrir(daCasa.current!, item!.campos, item!.valores);
    guardarAberta({ id, vez: (daAberta.current?.vez || 0) + Date.now(), minha, minhaAoAbrir: minha, valores, valoresAoAbrir: valores });
    focar.current = '#rotina-voltar';
  };

  // ---------- A rotina aberta é salva sozinha ----------
  // Um pouco depois da última mudança. Rotina nova nasce desligada: meio montada, ela não pode rodar; a pessoa
  // liga na chave quando terminar. ligar: liga junto (a chave de uma rotina que ainda não existia). Devolve se
  // ficou salva.
  const salvar = (ligar = false) => {
    clearTimeout(salvarEm.current);
    return naFila(async () => {
      const a = daAberta.current;
      if (!a || (!mexida.current && !ligar)) return true;
      const item = rotinaDe(a.id);
      const manual = item?.dominio === 'script'; // a que a pessoa aciona já fica pronta ao salvar
      const ligada = ligar || (item?.configurada ? item.ligada : manual);
      mexida.current = false;
      avisarRotina(t('Salvando...'));
      // O quadro já avisou: o que saiu da casa sai da rotina.
      const daqui = (ids?: string[]) => ids?.filter((id) => opcaoDe(daCasa.current!, id));
      const definicao = a.minha && { ...a.minha, faz: a.minha.faz.map((f) => (f.tipo === 'quadro' ? { ...f, apagar: daqui(f.apagar), acender: daqui(f.acender) } : f)) };
      const r = definicao
        ? await pedir<Salva>('rotinas:salvar-minha', { id: item?.id, definicao, ligada })
        : await pedir<Salva>('rotinas:salvar', { dominio: item!.dominio, caminho: item!.caminho, valores: a.valores, ligada });
      if (!r.ok) {
        mexida.current = true;
        avisarRotina(r.incompleta ? t('Ainda não salva. {mensagem}', { mensagem: r.mensagem }) : t('Não salvou: {mensagem}', { mensagem: r.mensagem }), r.incompleta ? 'aviso' : 'erro');
        return false;
      }
      const pronta: Partial<Rotina> = { configurada: true, entidade: r.entidade, ligada, faltam: [], ...(definicao ? { minha: definicao, nome: definicao.nome.trim() } : { valores: a.valores }) };
      if (item) trocar(item.id, pronta);
      else {
        guardarCasa({ ...daCasa.current!, rotinas: [{ id: r.id, dominio: 'automation', descricao: '', campos: {}, ...pronta } as Rotina, ...daCasa.current!.rotinas] });
        if (daAberta.current?.id === NOVA) guardarAberta({ ...daAberta.current, id: r.id });
      }
      if (!mexida.current) avisarRotina(!item?.configurada && !ligada ? t('Salva, desligada. Quando terminar, ligue na chave ao lado do nome.') : t('Salvo.'), 'ok');
      return true;
    });
  };
  const mudar = (novo: Partial<Aberta>) => {
    guardarAberta({ ...daAberta.current!, ...novo });
    mexida.current = true;
    clearTimeout(salvarEm.current);
    salvarEm.current = setTimeout(() => salvar(), SALVAR_MS);
  };

  const voltar = async () => {
    const a = daAberta.current;
    if (!a) return;
    if (mexida.current && !(await salvar()) && !confirm(t('As últimas mudanças desta rotina não foram salvas. Sair mesmo assim?'))) return;
    mexida.current = false;
    clearTimeout(salvarEm.current);
    focar.current = `[data-rotina="${CSS.escape(daAberta.current?.id || a.id)}"] .rotina-abrir`;
    guardarAberta(null);
    avisarTela();
  };
  const ligar = async (id: string, sim: boolean) => {
    const item = rotinaDe(id);
    if (!item?.configurada) {
      if (daAberta.current) return void salvar(true);
      // Na lista, sem nada escolhido, não há o que ligar: abre a rotina.
      abrir(id);
      return avisarRotina(t('Escolha os aparelhos e depois ligue na chave ao lado do nome.'), 'aviso');
    }
    avisarTela();
    trocar(id, { ligada: sim });
    esperar(id);
    const r = await naFila(() => pedir('rotinas:ligar', item.entidade, sim));
    if (!r.ok) trocar(id, { ligada: !sim });
    esperar('');
    if (!r.ok) avisarTela(`${item.nome}: ${r.mensagem}`, 'erro');
    else if (daAberta.current?.id === id && !mexida.current) avisarRotina();
  };
  const apagar = async () => {
    const { id } = daAberta.current!;
    if (!confirm(t('Apagar a rotina {nome}?', { nome: rotinaDe(id)!.nome }))) return;
    clearTimeout(salvarEm.current);
    mexida.current = false;
    const r = await naFila(() => pedir('rotinas:apagar', id));
    if (!r.ok) return avisarRotina(r.mensagem, 'erro');
    mexida.current = false;
    guardarAberta(null);
    carregar();
  };

  // Entrou na tela: lê de novo (com mudança não salva, fica como estava). Saiu dela: salva sem esperar.
  useEffect(() => {
    if (!visivel) return void (mexida.current && salvar());
    if (mexida.current) return;
    guardarAberta(null);
    carregar();
  }, [visivel, carregar]);
  const voltaVista = useRef(volta);
  useEffect(() => {
    if (voltaVista.current !== volta && visivel) voltar(); // Rotinas de novo, na lateral
    voltaVista.current = volta;
  }, [volta]);
  useEffect(() => {
    const el = focar.current && tela.current?.closest('.tela')?.querySelector<HTMLElement>(focar.current);
    if (!el) return; // ainda não está na tela: tenta no próximo desenho
    el.focus();
    focar.current = '';
  });

  const item = casa?.rotinas.find((x) => x.id === aberta?.id);
  const nome = item?.nome || t('Nova rotina');
  const noMenu = visivel && aberta ? nome : '';
  useEffect(() => abriu(noMenu), [noMenu, abriu]);
  return (
    <Tela id="rotinas" hidden={!visivel} ref={tela}>
      {!casa && !msgTela.texto && <Carregando />}
      {!aberta && (casa || msgTela.texto) && (
        <Topo>
          <h2>{t('Rotinas')}</h2>
          <p className="sub">{t('O que a casa faz sozinha. Clique numa rotina para ver e alterar, ou crie uma com os aparelhos da sua casa. As que você aciona (como Dormir) aparecem em Dispositivos depois de salvas.')}</p>
        </Topo>
      )}
      <Msg m={msgTela} />
      {!aberta && casa && (
        <>
          {Boolean(casa.semPresenca?.length) && (
            <div id="rotinas-sem-celular" className="caixa aviso" role="note">
              {avisoDePresenca(casa.semPresenca)}
              {casa.podeCadastrar
                ? <div className="acoes esquerda"><button onClick={irMoradores}>{t('Cadastrar em Moradores')}</button></div>
                : t(' O cadastro se faz no Solar que cuida da casa.')}
            </div>
          )}
          <button id="rotina-nova" onClick={() => abrir(NOVA)}>{t('Nova rotina')}</button>
          <div id="rotinas-lista" className="pagina">
            {casa.rotinas.map((x) => <div key={x.id} className="rotina-linha" data-rotina={x.id}><button className="rotina-abrir" onClick={() => abrir(x.id)}>{x.nome}</button><EstadoEChave rotina={x} nome={x.nome} esperando={esperando === x.id} ligar={(sim) => ligar(x.id, sim)} /></div>)}
            {!casa.rotinas.length && <p className="vazio">{t('Nenhuma rotina na central. A casa precisa de atualização?')}</p>}
          </div>
        </>
      )}
      {aberta && casa && (
        <div id="rotina-aberta" className="subpagina" key={aberta.vez}>
          <Topo>
            <button id="rotina-voltar" className="link" onClick={voltar}>{t('Voltar para Rotinas')}</button>
            <div className="rotina-topo"><h2>{nome}</h2><EstadoEChave rotina={item} nome={nome} esperando={esperando === aberta.id} ligar={(sim) => ligar(aberta.id, sim)} /></div>
            <Msg m={msgRotina} className="rotina-msg" role="status" />
          </Topo>
          <div data-rotina={aberta.id}>
            {item?.descricao && <div className="rotina-desc">{item.descricao.split(/\n\s*\n/).map((p, n) => <p key={n}><TextoRico t={p} /></p>)}</div>}
            {aberta.minha
              ? <MinhaRotina casa={casa} rotina={aberta.minha} aberta={aberta.minhaAoAbrir!} mudar={(minha) => mudar({ minha })} apagar={item && apagar} />
              : item && <form className="rotina-form" onSubmit={(e) => { e.preventDefault(); salvar(); }}><RotinaPronta casa={casa} rotina={item} valores={aberta.valores!} aberta={aberta.valoresAoAbrir!} mudar={(valores) => mudar({ valores })} /></form>}
          </div>
        </div>
      )}
    </Tela>
  );
}
