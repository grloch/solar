// O avatar no app do celular (regras em docs/PROJETO.md, O avatar): outra visão do app, nos dois modos, a tela inteira
// com os olhos. O humor de fundo vem da casa, pela prioridade do dicionário (docs/HUMORES.md): pergunta aberta, aviso,
// madrugada, e o tempo sem atenção (tédio, cochilo); a música do Spotify faz cantar; a impressora 3D imprimindo, de
// vez em quando, uma camada na frente dele. O toque é o do próprio avatar.
// A fantasia ainda não entra (decidido em 2026-12-22).
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { chamar, useEvento, type Resposta } from '../solar';
import type { Avatar, Humor } from './humores';
import { criarOlhos } from './olhos';
import { t } from '../idioma';

const LARGURA = 64;
const ALTURA = 36;
const TEDIO_MS = 3 * 60e3;
const COCHILO_MS = 12 * 60e3;
const MUSICA_MS = 10e3;
const IMPRESSORA_MS = 60e3;
interface Item { chave: string; tipo: 'aviso' | 'pergunta'; ate: number }

// De madrugada (da meia-noite às 6 h) a casa está quieta.
const madrugada = () => new Date().getHours() < 6;

// Usado como avatar, a barra some: três toques no canto de baixo, à direita (um quadrado de 160 px), em 3 s, mostram a
// barra com o menu por alguns segundos.
const CANTO_PX = 160;
const TOQUES_MS = 3000;

export default function PaginaAvatar({ mostrarBarra }: { mostrarBarra?: () => void }) {
  const toques = useRef<number[]>([]);
  const palco = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const avatar = useRef<Avatar | null>(null);
  const [zoom, setZoom] = useState(10);
  const [itens, setItens] = useState<Item[]>([]);
  const [tocou, setTocou] = useState(() => Date.now());
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    const a = criarOlhos(tela.current!, palco.current!);
    avatar.current = a;
    return () => {
      avatar.current = null;
      a.parar();
    };
  }, []);

  // Pixels inteiros: o maior aumento que cabe na tela.
  useEffect(() => {
    const medir = () => {
      const p = palco.current;
      if (!p) return;
      setZoom(Math.max(2, Math.floor(Math.min(p.clientWidth / LARGURA, p.clientHeight / ALTURA))));
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, []);

  // Os avisos e as perguntas da casa.
  const ler = () => void chamar<Resposta & { itens: Item[] }>('avisos:ler').then((r) => r.ok && setItens(r.itens), () => {});
  useEffect(ler, []);
  useEvento('casa:recarregar', ler);
  useEvento<Item>('aviso:novo', (i) => {
    avatar.current?.momento(i.tipo === 'pergunta' ? 'pergunta' : 'aviso');
    setTocou(Date.now());
    ler();
  });
  useEvento('aviso:fim', ler);

  // A música: canta enquanto o Spotify de quem usa toca (sem o Spotify ligado, nada).
  useEffect(() => {
    let tocando = false;
    const ver = () => {
      if (document.hidden) return;
      void chamar<Resposta & { tocando?: boolean }>('spotify:ler').then(
        (r) => {
          const sim = Boolean(r.ok && r.tocando);
          if (sim !== tocando) avatar.current?.musica((tocando = sim));
        },
        () => {},
      );
    };
    ver();
    const relogio = setInterval(ver, MUSICA_MS);
    return () => clearInterval(relogio);
  }, []);

  // A impressora 3D: imprimindo (alguma das que quem usa vê), de vez em quando uma camada sai na frente dele.
  useEffect(() => {
    let imprimindo = false;
    const ver = () => {
      if (document.hidden) return;
      void chamar<Resposta & { impressoras?: { status: string }[] }>('impressora:ler').then(
        (r) => {
          const sim = Boolean(r.ok && r.impressoras?.some((i) => i.status === 'running'));
          if (sim !== imprimindo) avatar.current?.impressora((imprimindo = sim));
        },
        () => {},
      );
    };
    ver();
    const relogio = setInterval(ver, IMPRESSORA_MS);
    return () => clearInterval(relogio);
  }, []);

  // O relógio do humor de fundo: uma conferida por minuto basta.
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), 60e3);
    return () => clearInterval(relogio);
  }, []);

  const valendo = itens.filter((i) => !i.ate || i.ate > agora);
  const parado = agora - tocou;
  const fundo: Humor = valendo.some((i) => i.tipo === 'pergunta')
    ? 'duvida'
    : valendo.some((i) => i.tipo === 'aviso')
      ? 'atento'
      : madrugada()
        ? 'dormindo'
        : parado > COCHILO_MS
          ? 'cochilo'
          : parado > TEDIO_MS
            ? 'tedio'
            : 'normal';
  useEffect(() => {
    avatar.current?.fundo(fundo);
  }, [fundo]);

  // Um toque acorda: volta ao normal e conta de novo o tempo sem atenção.
  const tocar = (e: PointerEvent) => {
    const n = Date.now();
    setTocou(n);
    setAgora(n);
    if (window.innerWidth - e.clientX > CANTO_PX || window.innerHeight - e.clientY > CANTO_PX) return void (toques.current = []);
    toques.current = [...toques.current.filter((instante) => n - instante < TOQUES_MS), n];
    if (toques.current.length >= 3) {
      toques.current = [];
      mostrarBarra?.();
    }
  };

  return (
    <div className="avatar-pagina" ref={palco} onPointerDown={tocar}>
      <canvas ref={tela} aria-label={t('O avatar')} style={{ width: LARGURA * zoom, height: ALTURA * zoom }} />
    </div>
  );
}
