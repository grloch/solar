// Prévia de uma página do mordomo: só o lugar dela, o que vai mostrar e blocos vazios no lugar do conteúdo.
import { Tela, Topo } from '../comum';
import { PAGINAS } from './paginas';
import { t } from '../idioma';

export default function Previa({ id }: { id: string }) {
  const p = PAGINAS.find((x) => x.id === id) || PAGINAS[0];
  return (
    <Tela id={`mordomo-${p.id}`} className="previa-mordomo">
      <Topo><h2>{p.nome} <span className="selo">{t('Prévia')}</span></h2></Topo>
      <p className="apagado">{p.resumo}</p>
      <div className="previa-blocos" aria-hidden="true">
        <div className="previa-bloco largo" />
        <div className="previa-bloco" />
        <div className="previa-bloco" />
        <div className="previa-bloco" />
      </div>
      <section className="grupo">
        <h3>{t('O que vai ter aqui')}</h3>
        <ul>{p.mostra.map((m) => <li key={m}>{m}</li>)}</ul>
        <p className="apagado">{t('Esta página ainda está sendo montada.')}</p>
      </section>
    </Tela>
  );
}
