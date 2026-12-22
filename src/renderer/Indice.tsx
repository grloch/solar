// O índice de uma página comprida (Meu perfil): as seções (cada section.grupo com o seu h3) numa coluna à esquerda, que
// fica parada enquanto a página rola e marca a seção que está à vista. Tocar num item leva até ela. As seções que
// aparecem ou somem (o Telegram, o Spotify) entram e saem sozinhas do índice.
import { useEffect, useState, type ReactNode, type RefObject } from 'react';

interface Item { id: string; nome: string; el: HTMLElement }

const idDe = (nome: string, n: number) =>
  'sec-' + (nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || String(n));

function useSecoes(alvo: RefObject<HTMLElement | null>) {
  const [itens, setItens] = useState<Item[]>([]);
  useEffect(() => {
    const raiz = alvo.current;
    if (!raiz) return;
    const ler = () => {
      const lista = [...raiz.querySelectorAll<HTMLElement>(':scope > section.grupo')]
        .map((el, n) => {
          const nome = el.querySelector('h3')?.textContent?.trim() || '';
          if (!el.id) el.id = idDe(nome, n);
          return { id: el.id, nome, el };
        })
        .filter((i) => i.nome);
      setItens((antes) => (antes.length === lista.length && antes.every((a, i) => a.id === lista[i].id && a.nome === lista[i].nome) ? antes : lista));
    };
    ler();
    const obs = new MutationObserver(ler);
    obs.observe(raiz, { childList: true, subtree: true, characterData: true });
    return () => obs.disconnect();
  }, [alvo]);
  return itens;
}

export default function ComIndice({ alvo, rotulo, children }: { alvo: RefObject<HTMLDivElement | null>; rotulo: string; children: ReactNode }) {
  const itens = useSecoes(alvo);
  const [atual, setAtual] = useState('');
  useEffect(() => {
    const raiz = alvo.current;
    const rola = raiz?.closest<HTMLElement>('.tela-corpo');
    if (!raiz || !rola || !itens.length) return;
    // A seção atual é a última cujo topo já passou do alto da área que rola (com uma folga); no fim da página, a última.
    const ver = () => {
      const topo = rola.getBoundingClientRect().top + 90;
      let achou = itens[0].id;
      for (const i of itens) if (i.el.getBoundingClientRect().top <= topo) achou = i.id;
      if (rola.scrollTop + rola.clientHeight >= rola.scrollHeight - 4) achou = itens[itens.length - 1].id;
      setAtual(achou);
    };
    ver();
    rola.addEventListener('scroll', ver, { passive: true });
    window.addEventListener('resize', ver);
    return () => {
      rola.removeEventListener('scroll', ver);
      window.removeEventListener('resize', ver);
    };
  }, [itens, alvo]);
  const ir = (i: Item) => {
    i.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setAtual(i.id);
    const titulo = i.el.querySelector<HTMLElement>('h3');
    if (titulo) {
      titulo.tabIndex = -1;
      titulo.focus({ preventScroll: true });
    }
  };
  return (
    <div className="com-indice">
      <nav className="indice" aria-label={rotulo}>
        {itens.map((i) => (
          <button key={i.id} className={i.id === atual ? 'atual' : ''} aria-current={i.id === atual ? 'location' : undefined} onClick={() => ir(i)}>{i.nome}</button>
        ))}
      </nav>
      <div className="com-indice-corpo" ref={alvo}>{children}</div>
    </div>
  );
}
