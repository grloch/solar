// Dispositivos: os aparelhos em blocos; cada morador vê os dele. Clicar no bloco abre a página do aparelho; a
// chave e os botões, sempre à vista, comandam.
import { useEffect, useRef, useState } from 'react';
import { Carregando, Icone, Msg, Tela, Topo } from '../comum';
import Aparelho from './Aparelho';
import { PETS, iconeDe, ligado, textoDoBloco, type Item } from './aparelhos';
import Comando from './Comando';
import { useCasa } from './loja';
import PainelLuz from './PainelLuz';
import TodasAsLuzes from './TodasAsLuzes';
import { t } from '../idioma';

// Só aparelhos de verdade: cenas e rotinas (scripts) ficam na tela Rotinas e no bot.
const NAO_SAO_APARELHOS = ['scene', 'script'];
const GRUPOS: [string, (i: Item) => boolean][] = [
  [t('Luzes'), (i) => i.dominio === 'light'],
  [t('Aparelhos'), (i) => !['light', 'sensor', 'binary_sensor', ...NAO_SAO_APARELHOS, ...PETS].includes(i.dominio)],
  [t('Pets'), (i) => PETS.includes(i.dominio)],
  [t('Sensores'), (i) => ['sensor', 'binary_sensor'].includes(i.dominio)],
];

// irImpressora: a página Impressora 3D, aberta pela página do aparelho (a impressora); irRobo, a do robô aspirador.
export default function Dispositivos({ volta, abriu, irImpressora, irRobo }: { volta: number; abriu: (nome: string) => void; irImpressora: (id: string) => void; irRobo?: (id: string) => void }) {
  const casa = useCasa();
  // Por tipo (como no mordomo) ou por cômodo; a escolha fica guardada neste computador.
  const [agrupar, setAgrupar] = useState(() => (localStorage.getItem('casa.agrupar') === 'comodo' ? 'comodo' : 'tipo'));
  const [organizando, setOrganizar] = useState(false);
  const [aberto, abrir] = useState(''); // o aparelho da página aberta
  const [luz, abrirLuz] = useState('');
  const [todas, abrirTodas] = useState(false);
  const botaoOrganizar = useRef<HTMLButtonElement>(null);
  const organizar = organizando && casa.admin;
  const temComodos = casa.comodos.some((c) => c.id);
  const por = temComodos ? agrupar : 'tipo';
  const itens = [...casa.itens.values()].filter((i) => !NAO_SAO_APARELHOS.includes(i.dominio));
  const grupos: [string, Item[]][] = por === 'comodo' ? casa.comodos.map((c) => [c.nome, c.ids.flatMap((id) => casa.itens.get(id) || []).filter((i) => !NAO_SAO_APARELHOS.includes(i.dominio))]) : GRUPOS.map(([nome, eh]) => [nome, itens.filter(eh)]);
  const comItens = grupos.filter(([, l]) => l.length);
  const n = casa.escondidos.length;

  const naPagina = casa.itens.get(aberto);
  const noMenu = naPagina?.nome || '';
  useEffect(() => {
    abriu(noMenu);
    return () => abriu('');
  }, [noMenu, abriu]);
  const voltaVista = useRef(volta);
  useEffect(() => {
    if (voltaVista.current !== volta) voltar(); // Dispositivos de novo, na lateral
    voltaVista.current = volta;
  }, [volta]);
  // De volta à lista: no bloco de onde a pessoa saiu.
  const lista = useRef<HTMLDivElement>(null);
  const focar = useRef('');
  useEffect(() => {
    if (!focar.current || !lista.current) return;
    lista.current.querySelector<HTMLElement>(`[data-id="${CSS.escape(focar.current)}"] .bloco-acao`)?.focus();
    focar.current = '';
  });

  // O aparelho do painel aberto saiu da casa: o painel fecha.
  useEffect(() => {
    if (luz && !casa.itens.has(luz)) abrirLuz('');
  });

  const escolherGrupo = (g: string) => {
    localStorage.setItem('casa.agrupar', g);
    setAgrupar(g);
  };
  const esconder = async (id: string, sim: boolean) => {
    await casa.esconder(id, sim);
    botaoOrganizar.current?.focus();
  };
  const voltar = () => {
    focar.current = aberto;
    abrir('');
  };
  const comando = (i: Item) => <Comando item={i} ajustarLuz={() => abrirLuz(i.id)} />;

  const bloco = (original: Item) => {
    const i = casa.visto(original);
    const comodo = por === 'tipo' && i.comodo ? casa.comodos.find((c) => c.id === i.comodo)?.nome : '';
    const miolo = <><Icone nome={iconeDe(i)} /><span className="bloco-texto"><span className="nome">{i.nome}</span><span className="estado">{textoDoBloco(i)}{comodo && ` · ${comodo}`}</span></span></>;
    return (
      <div key={i.id} className={`bloco ${ligado(i) ? 'ligado' : ''} ${i.disponivel ? '' : 'indisponivel'} ${casa.esperando.has(i.id) ? 'esperando' : ''}`} data-id={i.id}>
        {organizar ? <div className="bloco-acao" title={i.nome}>{miolo}</div> : <button className="bloco-acao" title={i.nome} onClick={() => abrir(i.id)}>{miolo}</button>}
        {!organizar && comando(original)}
        {organizar && !PETS.includes(i.dominio) && <button className="bloco-ajustes bloco-esconder" aria-label={t('Esconder {nome}', { nome: i.nome })} onClick={() => esconder(i.id, true)}>{t('Esconder')}</button>}
      </div>
    );
  };
  const paineis = (
    <>
      {casa.itens.has(luz) && <PainelLuz key={luz} id={luz} fechar={() => abrirLuz('')} />}
      {todas && <TodasAsLuzes fechar={() => abrirTodas(false)} />}
    </>
  );

  if (casa.lendo) return <Tela id="dispositivos"><Carregando /></Tela>;
  if (naPagina) {
    return (
      <Tela id="dispositivos" className="subpagina" key="aparelho">
        <Aparelho key={naPagina.id} item={naPagina} voltar={voltar} ajustarLuz={() => abrirLuz(naPagina.id)} irImpressora={irImpressora} irRobo={irRobo} />
        {paineis}
      </Tela>
    );
  }
  return (
    <Tela id="dispositivos" key="lista" ref={lista}>
      <Topo><h2>{t('Dispositivos')}</h2><p className="sub">{casa.admin ? t('Clique num aparelho para ver os detalhes e quem tem acesso. A chave liga e desliga.') : t('Clique num aparelho para ver os detalhes. A chave liga e desliga.')}</p></Topo>
      <Msg m={casa.msg} />
      {temComodos && <div className="agrupar"><span className="sub">{t('Agrupar por')}</span>{[['tipo', t('Tipo')], ['comodo', t('Cômodo')]].map(([id, nome]) => <button key={id} className={por === id ? 'ativo' : ''} onClick={() => escolherGrupo(id)}>{nome}</button>)}</div>}
      {itens.filter((i) => i.dominio === 'light' && i.nivel === 'controlar').length > 1 && <div className="agrupar"><button id="abrir-luzes" onClick={() => abrirTodas(true)}>{t('Todas as luzes')}</button><span className="sub">{t('Acender, apagar, brilho, tom e cor de uma vez.')}</span></div>}
      {casa.admin && (
        <div className="agrupar">
          <button ref={botaoOrganizar} aria-pressed={organizar} onClick={() => setOrganizar(!organizar)}>{organizar ? t('Concluir') : n ? (n === 1 ? t('Esconder itens (1 escondido)') : t('Esconder itens ({n} escondidos)', { n })) : t('Esconder itens')}</button>
          {organizar && <span className="sub">{t('O que você esconder some desta tela para todos. As rotinas continuam usando.')}</span>}
        </div>
      )}
      {comItens.map(([nome, l]) => <section key={nome} className="comodo"><h3>{nome}</h3><div className="blocos">{l.map(bloco)}</div></section>)}
      {casa.carregada && !comItens.length && <p className="vazio">{t('Ainda não há aparelhos na casa. Eles aparecem aqui assim que forem adicionados.')}</p>}
      {organizar && n > 0 && (
        <section className="comodo"><h3>{t('Escondidos')}</h3><div className="blocos">
          {casa.escondidos.map((i) => (
            <div key={i.id} className="bloco" data-id={i.id}>
              <div className="bloco-acao"><Icone nome={iconeDe(i)} /><span className="bloco-texto"><span className="nome">{i.nome}</span></span></div>
              <button className="bloco-ajustes bloco-mostrar" aria-label={t('Mostrar {nome}', { nome: i.nome })} onClick={() => esconder(i.id, false)}>{t('Mostrar')}</button>
            </div>
          ))}
        </div></section>
      )}
      {paineis}
    </Tela>
  );
}
