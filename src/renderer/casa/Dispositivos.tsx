// Dispositivos: os aparelhos em blocos, que ligam e desligam; cada morador vê os dele. Nada de clicar e
// segurar: cada ação tem o seu botão, sempre à vista.
import { useEffect, useRef, useState } from 'react';
import { Icone, Msg } from '../comum';
import { ACIONAVEIS, LIGA_DESLIGA, PETS, iconeDe, ligado, podeComandar, textoEstado, type Item } from './aparelhos';
import { useCasa } from './loja';
import PainelLuz from './PainelLuz';
import PainelPet from './PainelPet';

const GRUPOS: [string, (i: Item) => boolean][] = [
  ['Luzes', (i) => i.dominio === 'light'],
  ['Aparelhos', (i) => !['light', 'scene', 'script', 'sensor', 'binary_sensor', ...PETS].includes(i.dominio)],
  ['Pets', (i) => PETS.includes(i.dominio)],
  ['Cenas e rotinas', (i) => ['scene', 'script'].includes(i.dominio)],
  ['Sensores', (i) => ['sensor', 'binary_sensor'].includes(i.dominio)],
];

function textoDoBloco(i: Item) {
  let sub = textoEstado(i);
  if (i.dominio === 'sensor' && i.disponivel) {
    const n = Number(i.estado);
    sub = `${i.estado !== '' && Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : i.estado} ${i.unidade}`.trim();
  }
  // Fechadura que só abre na porta: o estado não diz nada; mostra a bateria e o que mais tiver.
  if (i.naPorta && i.disponivel) sub = (i.info || []).join(' · ') || '—';
  if (i.nivel === 'ver' && ACIONAVEIS.includes(i.dominio)) sub += ' · só ver';
  if (i.dominio === 'light' && ligado(i) && i.luz?.brilho) sub += ` · ${i.luz.brilho}%`;
  return sub;
}

export default function Dispositivos() {
  const casa = useCasa();
  // Por tipo (como no mordomo) ou por cômodo; a escolha fica guardada neste computador.
  const [agrupar, setAgrupar] = useState(() => (localStorage.getItem('casa.agrupar') === 'comodo' ? 'comodo' : 'tipo'));
  const [organizando, setOrganizar] = useState(false);
  const [luz, abrirLuz] = useState('');
  const [pet, abrirPet] = useState('');
  const botaoOrganizar = useRef<HTMLButtonElement>(null);
  const organizar = organizando && casa.admin;
  const temComodos = casa.comodos.some((c) => c.id);
  const por = temComodos ? agrupar : 'tipo';
  const itens = [...casa.itens.values()];
  const grupos: [string, Item[]][] = por === 'comodo' ? casa.comodos.map((c) => [c.nome, c.ids.flatMap((id) => casa.itens.get(id) || [])]) : GRUPOS.map(([nome, eh]) => [nome, itens.filter(eh)]);
  const comItens = grupos.filter(([, l]) => l.length);
  const n = casa.escondidos.length;

  // O aparelho do painel aberto saiu da casa: o painel fecha.
  useEffect(() => {
    if (luz && !casa.itens.has(luz)) abrirLuz('');
    if (pet && !casa.itens.has(pet)) abrirPet('');
  });

  const escolherGrupo = (g: string) => {
    localStorage.setItem('casa.agrupar', g);
    setAgrupar(g);
  };
  const esconder = async (id: string, sim: boolean) => {
    await casa.esconder(id, sim);
    botaoOrganizar.current?.focus();
  };
  const acionar = (i: Item) => {
    if (PETS.includes(i.dominio)) return abrirPet(i.id);
    if (i.dominio === 'lock' && i.estado === 'locked' && !confirm('Destrancar a porta?')) return;
    casa.comandar(i.id);
  };

  const bloco = (original: Item) => {
    const i = casa.visto(original);
    const on = ligado(i);
    const ehPet = PETS.includes(i.dominio);
    // Pote e caixa abrem o painel até para quem só vê: as informações estão lá.
    const pode = !organizar && (podeComandar(i) || ehPet);
    const comodo = por === 'tipo' && i.comodo ? casa.comodos.find((c) => c.id === i.comodo)?.nome : '';
    const miolo = <><Icone nome={iconeDe(i)} /><span className="bloco-texto"><span className="nome">{i.nome}</span><span className="estado">{textoDoBloco(i)}{comodo && ` · ${comodo}`}</span></span></>;
    return (
      <div key={i.id} className={`bloco ${on ? 'ligado' : ''} ${i.disponivel ? '' : 'indisponivel'} ${casa.esperando.has(i.id) ? 'esperando' : ''}`} data-id={i.id}>
        {pode
          ? <button className="bloco-acao" title={i.nome} aria-pressed={LIGA_DESLIGA.includes(i.dominio) ? on : undefined} aria-haspopup={ehPet ? 'dialog' : undefined} onClick={() => acionar(original)}>{miolo}</button>
          : <div className="bloco-acao" title={i.nome}>{miolo}</div>}
        {pode && i.luz && (i.luz.regula || i.luz.temp || i.luz.cor) && <button className="bloco-ajustes" title="Brilho e cor" aria-label={`Brilho e cor de ${i.nome}`} onClick={() => abrirLuz(i.id)}><Icone nome="ajustes" /></button>}
        {organizar && !ehPet && <button className="bloco-ajustes bloco-esconder" aria-label={`Esconder ${i.nome}`} onClick={() => esconder(i.id, true)}>Esconder</button>}
      </div>
    );
  };

  return (
    <div className="tela" data-tela="dispositivos">
      <h2>Dispositivos</h2>
      <p className="sub">Clique num bloco para ligar ou desligar.</p>
      <Msg m={casa.msg} />
      {temComodos && <div className="agrupar"><span className="sub">Agrupar por</span>{[['tipo', 'Tipo'], ['comodo', 'Cômodo']].map(([id, nome]) => <button key={id} className={por === id ? 'ativo' : ''} onClick={() => escolherGrupo(id)}>{nome}</button>)}</div>}
      {casa.admin && (
        <div className="agrupar">
          <button ref={botaoOrganizar} aria-pressed={organizar} onClick={() => setOrganizar(!organizar)}>{organizar ? 'Concluir' : n ? `Esconder itens (${n} ${n === 1 ? 'escondido' : 'escondidos'})` : 'Esconder itens'}</button>
          {organizar && <span className="sub">O que você esconder some desta tela para todos. As rotinas continuam usando.</span>}
        </div>
      )}
      {comItens.map(([nome, l]) => <section key={nome} className="comodo"><h3>{nome}</h3><div className="blocos">{l.map(bloco)}</div></section>)}
      {casa.carregada && !comItens.length && <p className="vazio">Ainda não há aparelhos na casa. Eles aparecem aqui assim que forem adicionados.</p>}
      {organizar && n > 0 && (
        <section className="comodo"><h3>Escondidos</h3><div className="blocos">
          {casa.escondidos.map((i) => (
            <div key={i.id} className="bloco" data-id={i.id}>
              <div className="bloco-acao"><Icone nome={iconeDe(i)} /><span className="bloco-texto"><span className="nome">{i.nome}</span></span></div>
              <button className="bloco-ajustes bloco-mostrar" aria-label={`Mostrar ${i.nome}`} onClick={() => esconder(i.id, false)}>Mostrar</button>
            </div>
          ))}
        </div></section>
      )}
      {casa.itens.has(luz) && <PainelLuz key={luz} id={luz} fechar={() => abrirLuz('')} />}
      {casa.itens.has(pet) && <PainelPet key={pet} id={pet} fechar={() => abrirPet('')} />}
    </div>
  );
}
