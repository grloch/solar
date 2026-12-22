import { useEffect, useRef, useState } from 'react';
import { chamar, limparErro, ouvir, type Resposta } from '../solar';
import { t } from '../idioma';

// Os gráficos do som no Spotify do celular (veio do mordomo), no espírito dos players dos anos 2000. O Solar
// "ouve" o som que sai nas caixas do computador da casa (src/main/espectro.cs) e manda ao celular, pelos avisos do
// painel, 32 faixas de grave a agudo ~30 vezes por segundo (computador:espectro). O celular só desenha. Só funciona
// com a música tocando no computador; em silêncio por 3 s (som mudo, tocando em outro lugar), some aos poucos e
// volta quando o som voltar.

export type Estilo = 'barras' | 'led' | 'espelho' | 'espiral' | 'tunel' | 'explosao' | 'anel';
export const ESTILOS: Estilo[] = ['barras', 'led', 'espelho', 'espiral', 'tunel', 'explosao', 'anel'];
export const NOME_ESTILO: Record<Estilo, string> = {
  barras: t('Barras'),
  led: 'LED',
  espelho: t('Espelho'),
  espiral: t('Espiral'),
  tunel: t('Túnel'),
  explosao: t('Explosão'),
  anel: t('Anel'),
};

// A escolha de cada morador (no moradores.json, pelo perfil:preferencias): os gráficos ligados, o estilo e o protetor
// de tela com a música. Mudada em Meu perfil ou no Spotify do celular.
export interface SomEscolhido { graficosDoSom: boolean; estiloDoSom: Estilo; somNoProtetor: boolean; rede?: boolean }
type RespostaDoSom = Resposta & Partial<SomEscolhido>;
const doSom = (r: RespostaDoSom): SomEscolhido => ({
  graficosDoSom: r.graficosDoSom !== false,
  estiloDoSom: (ESTILOS as string[]).includes(r.estiloDoSom || '') ? (r.estiloDoSom as Estilo) : 'barras',
  somNoProtetor: r.somNoProtetor === true,
  rede: r.rede,
});
export function useSomEscolhido() {
  const [som, setSom] = useState<SomEscolhido | null>(null);
  useEffect(() => void chamar<RespostaDoSom>('perfil:preferencias').then((r) => r.ok && setSom(doSom(r)), () => {}), []);
  const mudar = async (parte: Partial<SomEscolhido>): Promise<string | null> => {
    const antes = som;
    if (som) setSom({ ...som, ...parte });
    const r = await chamar<RespostaDoSom>('perfil:preferencias', parte).catch((x): RespostaDoSom => ({ ok: false, mensagem: limparErro(x) }));
    if (!r.ok) {
      setSom(antes);
      return r.mensagem || t('Não deu certo.');
    }
    setSom((s) => ({ ...doSom(r), rede: s?.rede }));
    return null;
  };
  return { som, mudar };
}

// Túnel e explosão redesenham o quadro anterior ampliado (o "zoom infinito" dos players
// antigos): em meia resolução, mais leves e até mais suaves.
const MEIA: Estilo[] = ['tunel', 'explosao'];

const FAIXAS = 32;
const SILENCIO_DB = -75; // abaixo disso em todas as faixas, é silêncio
const SILENCIO_MS = 3_000;
const ALCANCE_DB = 42; // o que aparece: do pico recente até ALCANCE_DB abaixo dele
const PICO_MIN_DB = -62; // ganho máximo (não amplifica chiado)
const PEDIR_MS = 2_000; // o Solar só captura enquanto alguém pede

// fraco: por trás da letra; cheio: sozinho no palco (sem a capa); normal: por trás da capa.
type Props = { ligado: boolean; estilo: Estilo; forca: 'fraco' | 'normal' | 'cheio' };
const OPACIDADE = { fraco: 0.28, normal: 0.5, cheio: 0.9 };

export default function Visualizador({ ligado, estilo, forca }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const quadro = useRef({ db: new Float32Array(FAIXAS).fill(-100), em: 0, somEm: 0 });
  const [comSom, setComSom] = useState(false);

  // Pede ao Solar que siga capturando e recebe os quadros (sem re-render: ficam na ref; o desenho lê de lá).
  useEffect(() => {
    if (!ligado) return;
    const pedir = () => void chamar('computador:espectro').catch(() => {});
    pedir();
    const vez = setInterval(pedir, PEDIR_MS);
    const parar = ouvir('computador:espectro', (d: unknown) => {
      const hex = String((d as { f?: string })?.f || '');
      if (hex.length !== FAIXAS * 2) return;
      const q = quadro.current;
      let alto = false;
      for (let f = 0; f < FAIXAS; f++) {
        const db = -100 + (parseInt(hex.slice(f * 2, f * 2 + 2), 16) / 255) * 100;
        q.db[f] = db;
        if (db > SILENCIO_DB) alto = true;
      }
      q.em = performance.now();
      if (alto) q.somEm = q.em;
    });
    return () => {
      clearInterval(vez);
      parar();
    };
  }, [ligado]);

  // Desenho: requestAnimationFrame enquanto ligado.
  useEffect(() => {
    const cv = canvas.current;
    if (!ligado || !cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const nivel = new Float32Array(FAIXAS); // 0..1, suavizado
    const topo = new Float32Array(FAIXAS); // picos que caem devagar
    let pico = PICO_MIN_DB;
    let antes = performance.now();
    let raf = 0;
    let mostrando = false;
    let giro = 0;

    // Cópia do quadro anterior, para os estilos com zoom (túnel, explosão).
    const copia = document.createElement('canvas');
    const mem = { proximoAnel: 0 };
    const escala = MEIA.includes(estilo) ? 0.5 : 1;
    const ajustar = () => {
      // 1 pixel de canvas por pixel CSS (ou meio): leve para o celular.
      const w = Math.round(cv.clientWidth * escala);
      const h = Math.round(cv.clientHeight * escala);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      // A cópia nasce com 300x150 a cada troca de estilo: sem isto, o zoom cortava a
      // imagem numa faixa vertical.
      if (copia.width !== w || copia.height !== h) {
        copia.width = w;
        copia.height = h;
      }
    };

    const passo = (agora: number) => {
      raf = requestAnimationFrame(passo);
      const dt = Math.min(0.1, (agora - antes) / 1000);
      antes = agora;
      ajustar();
      const q = quadro.current;
      const vivo = agora - q.em < 1_500 && agora - q.somEm < SILENCIO_MS;
      if (vivo !== mostrando) {
        mostrando = vivo;
        setComSom(vivo);
      }

      // Ganho automático: segue o mais alto recente, solta 6 dB/s.
      let maior = -100;
      for (let f = 0; f < FAIXAS; f++) if (q.db[f] > maior) maior = q.db[f];
      pico = Math.max(PICO_MIN_DB, maior > pico ? maior : pico - 6 * dt);
      const piso = pico - ALCANCE_DB;
      for (let f = 0; f < FAIXAS; f++) {
        // curva: destaca os picos (sem ela, tudo ficava alto parecido)
        const alvo = vivo ? Math.min(1, Math.max(0, (q.db[f] - piso) / ALCANCE_DB)) ** 1.7 : 0;
        // sobe rápido, desce suave
        nivel[f] = alvo > nivel[f] ? nivel[f] + (alvo - nivel[f]) * Math.min(1, dt * 25) : Math.max(alvo, nivel[f] - dt * 1.6);
        topo[f] = Math.max(nivel[f], topo[f] - dt * 0.45);
      }
      giro += dt;
      desenhar({ ctx, w: cv.width, h: cv.height, nivel, topo, t: giro, dt, copia, mem }, estilo);
    };
    raf = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, cv.width, cv.height);
      setComSom(false);
    };
  }, [ligado, estilo]);

  return <canvas ref={canvas} className="visualizador" style={{ opacity: ligado && comSom ? OPACIDADE[forca] : 0 }} aria-hidden="true" />;
}

type Quadro = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  nivel: Float32Array;
  topo: Float32Array;
  t: number; // segundos desde que ligou
  dt: number;
  copia: HTMLCanvasElement;
  mem: { proximoAnel: number };
};

function desenhar(q: Quadro, estilo: Estilo) {
  ({ barras, led, espelho, espiral, tunel, explosao, anel })[estilo](q);
}

const media = (n: Float32Array, de: number, ate: number) => {
  let soma = 0;
  for (let f = de; f < ate; f++) soma += n[f];
  return soma / (ate - de);
};

/** Nível numa posição 0..1 entre as faixas (interpolado). */
const em = (n: Float32Array, x: number) => {
  const p = Math.max(0, Math.min(FAIXAS - 1, x * (FAIXAS - 1)));
  const i = Math.floor(p);
  const j = Math.min(FAIXAS - 1, i + 1);
  return n[i] + (n[j] - n[i]) * (p - i);
};

/** Apaga aos poucos o que já está desenhado (rastro). */
function apagar({ ctx, w, h, dt }: Quadro, porSegundo: number) {
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = `rgba(0,0,0,${Math.min(1, porSegundo * dt)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

/** Redesenha o quadro anterior ampliado e girado em volta do centro, mais apagado. */
function zoom({ ctx, w, h, dt, copia }: Quadro, porSegundo: number, giro: number, some: number) {
  const c = copia.getContext('2d')!;
  c.clearRect(0, 0, w, h);
  c.drawImage(ctx.canvas, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = Math.pow(some, dt * 60);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(giro * dt);
  const z = 1 + porSegundo * dt;
  ctx.scale(z, z);
  ctx.drawImage(copia, -w / 2, -h / 2);
  ctx.restore();
}

function largura(w: number, colunas: number, vaoMin: number) {
  const vao = Math.max(vaoMin, Math.round(w / colunas / 5));
  return { vao, larg: (w - vao * (colunas - 1)) / colunas };
}

// Barras clássicas: verde embaixo, amarelo, vermelho no alto; pico em cima.
function barras({ ctx, w, h, nivel, topo }: Quadro) {
  ctx.clearRect(0, 0, w, h);
  const { vao, larg } = largura(w, FAIXAS, 2);
  const g = ctx.createLinearGradient(0, h, 0, h * 0.08);
  g.addColorStop(0, '#1db954');
  g.addColorStop(0.6, '#c6ff00');
  g.addColorStop(1, '#ff5252');
  const alto = h * 0.75;
  for (let f = 0; f < FAIXAS; f++) {
    const x = f * (larg + vao);
    const a = nivel[f] * alto;
    ctx.fillStyle = g;
    ctx.fillRect(x, h - a, larg, a);
    if (topo[f] < 0.02) continue; // parado: sem a linha de picos no chão
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x, h - topo[f] * alto - 4, larg, 3);
  }
}

// LED: colunas de quadradinhos do meio para cima (verde-limão) e para baixo (azul-claro,
// mais curtas), com ondas finas passando por cima, puxadas pelo grave e pelo médio.
function led({ ctx, w, h, nivel, t: instante }: Quadro) {
  ctx.clearRect(0, 0, w, h);
  const colunas = 56;
  const { vao, larg } = largura(w, colunas, 3);
  const lado = Math.max(3, Math.min(larg, 9));
  const passo = lado + Math.max(2, lado * 0.45);
  const meio = h * 0.55;
  const cabeCima = Math.floor((meio - 10) / passo);
  const cabeBaixo = Math.floor((h - meio - 10) / passo);
  for (let c = 0; c < colunas; c++) {
    const v = em(nivel, c / (colunas - 1));
    const x = c * (larg + vao) + (larg - lado) / 2;
    const cima = Math.round(v * cabeCima);
    for (let i = 0; i < cima; i++) {
      const luz = 0.45 + 0.55 * (i / cabeCima);
      ctx.fillStyle = `rgba(198, 232, 107, ${luz})`;
      ctx.fillRect(x, meio - (i + 1) * passo, lado, lado);
    }
    const baixo = Math.round(v * cabeBaixo * 0.8);
    for (let i = 0; i < baixo; i++) {
      ctx.fillStyle = `rgba(191, 230, 242, ${0.85 - 0.6 * (i / cabeBaixo)})`;
      ctx.fillRect(x, meio + i * passo + 2, lado, lado);
    }
  }
  if (media(nivel, 0, FAIXAS) < 0.02) return; // parado: sem ondas retas atravessando
  const grave = media(nivel, 0, 6);
  const medio = media(nivel, 8, 20);
  ctx.lineWidth = 1.2;
  for (let l = 0; l < 7; l++) {
    ctx.strokeStyle = `rgba(235, 245, 250, ${l === 0 ? 0.75 : 0.28})`;
    ctx.lineWidth = l === 0 ? 2 : 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const u = x / w;
      const env = Math.sin(Math.PI * u); // as pontas ficam quietas
      const y =
        meio - h * 0.18 - l * 5 +
        env * (Math.sin(u * 9 + instante * 1.6 + l * 0.35) * h * 0.12 * (0.25 + grave) +
          Math.sin(u * 23 - instante * 2.4 + l * 0.6) * h * 0.05 * medio);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

// Espelho: barras do meio para cima e para baixo, arco-íris de grave a agudo.
function espelho({ ctx, w, h, nivel, topo, t: instante }: Quadro) {
  ctx.clearRect(0, 0, w, h);
  const { vao, larg } = largura(w, FAIXAS, 2);
  const meio = h / 2;
  const alto = h * 0.46;
  for (let f = 0; f < FAIXAS; f++) {
    const x = f * (larg + vao);
    if (topo[f] < 0.02) continue; // parado: sem a linha no meio
    const a = nivel[f] * alto;
    const matiz = (190 + (f / FAIXAS) * 170 + instante * 20) % 360;
    ctx.fillStyle = `hsl(${matiz}, 85%, 58%)`;
    ctx.fillRect(x, meio - a, larg, a * 2);
    ctx.fillStyle = `hsla(${matiz}, 90%, 85%, 0.9)`;
    const p = topo[f] * alto;
    ctx.fillRect(x, meio - p - 3, larg, 2);
    ctx.fillRect(x, meio + p + 1, larg, 2);
  }
}

// Espiral: braços curvos saindo do centro, cada um com fios verdes e azuis; o grave dá o
// empurrão no giro e o resto do espectro ondula os braços. Com rastro.
function espiral(q: Quadro) {
  const { ctx, w, h, nivel, t: instante } = q;
  apagar(q, 7);
  if (media(nivel, 0, FAIXAS) < 0.02) return; // parado: só apaga
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.hypot(w, h) * 0.42;
  const grave = media(nivel, 0, 6);
  const medio = media(nivel, 6, 20);
  const bracos = 7;
  const base = instante * 0.5 + grave * 0.8;
  const torce = 2.6 + medio * 1.8;
  for (let b = 0; b < bracos; b++) {
    for (let fio = 0; fio < 3; fio++) {
      ctx.strokeStyle = fio === 1 ? 'rgba(90, 170, 255, 0.7)' : 'rgba(80, 230, 110, 0.8)';
      ctx.lineWidth = fio === 1 ? 1.5 : 2;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const v = em(nivel, u);
        const ang = base + (b * Math.PI * 2) / bracos + u * torce + fio * 0.07 + Math.sin(u * 8 + instante * 3) * 0.08 * v;
        const r = u * R * (0.35 + 0.65 * (0.4 + v)) ;
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
}

// Túnel: de tempos em tempos nasce no centro um anel ondulado pelo espectro, numa cor que
// vai girando; o zoom do quadro anterior leva os anéis para fora, e parece que se navega
// por dentro. Um anel por quadro grudava tudo numa mancha: nascem separados.
function tunel(q: Quadro) {
  const { ctx, w, h, nivel, t: instante, mem } = q;
  const grave = media(nivel, 0, 6);
  // Anéis rápidos e que somem devagar no meio; nas bordas, uma vinheta apaga o que sobra
  // (o rastro ampliado acumulava uma névoa colorida que cobria o fundo).
  zoom(q, 3.8 + grave * 3, 0.35 + Math.sin(instante * 0.3) * 0.25, 0.975);
  const vinheta = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2);
  vinheta.addColorStop(0, 'rgba(0,0,0,0)');
  vinheta.addColorStop(1, `rgba(0,0,0,${Math.min(1, 9 * q.dt)})`);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = vinheta;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  if (instante < mem.proximoAnel || media(nivel, 0, FAIXAS) < 0.02) return;
  mem.proximoAnel = instante + 0.07;
  const cx = w / 2 + Math.sin(instante * 0.7) * w * 0.04; // o túnel faz curva
  const cy = h / 2 + Math.cos(instante * 0.5) * h * 0.05;
  const raio = Math.min(w, h) * (0.06 + grave * 0.05);
  const pontos = 64;
  ctx.beginPath();
  for (let i = 0; i <= pontos; i++) {
    const u = i / pontos;
    const v = em(nivel, u < 0.5 ? u * 2 : (1 - u) * 2);
    const ang = u * Math.PI * 2 + instante;
    const r = raio * (1 + v * 0.9);
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = `hsl(${(instante * 40 + grave * 120) % 360}, 100%, 66%)`;
  ctx.stroke();
}

// Explosão: raios brancos e azuis saindo do centro, do tamanho de cada faixa, com um
// miolo que pulsa no grave; o zoom do quadro anterior espalha tudo para fora.
function explosao(q: Quadro) {
  const { ctx, w, h, nivel, t: instante } = q;
  const grave = media(nivel, 0, 6);
  zoom(q, 1.4 + grave * 1.6, -0.25, 0.95);
  if (media(nivel, 0, FAIXAS) < 0.02) return; // parado: sem o miolo aceso
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) * 0.45;
  const raios = FAIXAS * 2;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < raios; i++) {
    const f = i < FAIXAS ? i : raios - i - 1;
    const v = nivel[f];
    if (v < 0.05) continue;
    const ang = (i / raios) * Math.PI * 2 + instante * 0.2;
    const r0 = R * 0.08;
    const r1 = r0 + v * R * 0.7;
    ctx.strokeStyle = i % 2 ? 'rgb(130, 170, 255)' : 'rgb(240, 245, 255)';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(150, 180, 255, ${0.25 + grave * 0.5})`;
  ctx.beginPath();
  ctx.arc(cx, cy, R * (0.05 + grave * 0.12), 0, Math.PI * 2);
  ctx.fill();
}

// Anel: as faixas em volta de um círculo que gira, com rastro, em cores que mudam devagar.
function anel(q: Quadro) {
  const { ctx, w, h, nivel, t: instante } = q;
  apagar(q, 9.6);
  if (media(nivel, 0, FAIXAS) < 0.02) return; // parado: o anel some
  const cx = w / 2;
  const cy = h / 2;
  const raio = Math.min(w, h) * 0.2;
  const amp = Math.min(w, h) * 0.28;
  const grave = media(nivel, 0, 6);
  const pontos = FAIXAS * 2; // espelhado: volta inteira
  ctx.beginPath();
  for (let i = 0; i <= pontos; i++) {
    const f = i < FAIXAS ? i : pontos - i - 1;
    const v = nivel[Math.max(0, Math.min(FAIXAS - 1, f))];
    const ang = (i / pontos) * Math.PI * 2 + instante * 0.4;
    const r = raio * (1 + grave * 0.35) + v * amp;
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = `hsl(${(instante * 25) % 360}, 90%, 62%)`;
  ctx.stroke(); // só o contorno: com o rastro, viram ecos do anel (preenchido, virava mancha)
}
