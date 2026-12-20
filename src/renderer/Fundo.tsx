// O fundo do console: manchas de cor que andam devagar atrás do menu e da Casa, como no painel do mordomo.
import { useEffect, useRef } from 'react';

// Por passos, e não por animação em CSS: ela redesenharia a janela 60 vezes por segundo, sem parar.
const PASSO_MS = 250;
// Cada mancha: classe, quanto anda (vmax, na horizontal e na vertical) e em quantos segundos dá a volta.
const MANCHAS: [string, number, number, number][] = [['azul', 12, 8, 70], ['violeta', -14, 9, 95], ['verde', -12, -9, 80]];

export default function Fundo() {
  const fundo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const andar = () => {
      if (document.hidden) return;
      MANCHAS.forEach(([, x, y, volta], n) => {
        const a = (performance.now() / 1000 / volta) * 2 * Math.PI;
        (fundo.current!.children[n] as HTMLElement).style.transform = `translate(${(x * Math.sin(a)).toFixed(3)}vmax, ${(y * Math.sin(a * 0.7)).toFixed(3)}vmax)`;
      });
    };
    const t = setInterval(andar, PASSO_MS);
    return () => clearInterval(t);
  }, []);
  return <div className="fundo" ref={fundo} aria-hidden="true">{MANCHAS.map(([cor]) => <div key={cor} className={`mancha ${cor}`} />)}</div>;
}
