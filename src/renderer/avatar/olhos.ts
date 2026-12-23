// Os Olhos: o primeiro avatar (regras em docs/PROJETO.md, O avatar; humores em docs/HUMORES.md). Pixel art numa grade
// de 64 × 36, desenhada num canvas e ampliada sem suavizar. Só transições curtas disparadas por acontecimentos: entre
// elas, nada roda (o celular fraco e o Android 5 agradecem).
import { duracao, type Avatar, type Fantasia, type Humor, type Momento } from './humores';
import { t } from '../idioma';

const W = 64;
const H = 36;
type Cor = [number, number, number];
type Tom = 'hi' | 'claro' | 'base' | 'sombra' | 'g1' | 'g2' | 'pupila';
type Paleta = Record<Tom, Cor>;
const rgb = (h: string): Cor => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const paletaDe = (o: Record<Tom, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, rgb(v)])) as Paleta;
const mix = (a: Cor, b: Cor, instante: number): Cor => [a[0] + (b[0] - a[0]) * instante, a[1] + (b[1] - a[1]) * instante, a[2] + (b[2] - a[2]) * instante];

// A paleta, feita à mão: quatro tons por cor, dois para o brilho e a pupila. Ciano no dia a dia; âmbar (a cor do Solar)
// só para "pede atenção"; apagado sem a casa.
const FUNDO = rgb('#121212');
const CIANO = paletaDe({ hi: '#effcff', claro: '#9ee9ff', base: '#43c6ef', sombra: '#2280b3', g1: '#1a4658', g2: '#15323e', pupila: '#0d2a3a' });
const AMBAR = paletaDe({ hi: '#fff6de', claro: '#ffd47c', base: '#f5a524', sombra: '#bf6c0c', g1: '#553811', g2: '#3a280e', pupila: '#3b2207' });
const APAGADO = paletaDe({ hi: '#4a4a4a', claro: '#404040', base: '#373737', sombra: '#2d2d2d', g1: '#121212', g2: '#121212', pupila: '#252525' });
const TONS: Tom[] = ['hi', 'claro', 'base', 'sombra', 'g1', 'g2', 'pupila'];

const GLIFOS: Record<string, string[]> = {
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  z: ['####', '..#.', '.#..', '####'],
  colcheia: ['..#..', '..##.', '..#.#', '..#..', '###..', '###..'],
  colcheias: ['.#####', '.#...#', '.#...#', '.#...#', '##..##', '##..##'],
};

// A peça que sai da impressora 3D (de cima para baixo): uma torrezinha de 6 × 6, entre os olhos e embaixo deles. Ela
// sobe camada por camada, como a de verdade; a luz da borda e o brilho vêm do desenho dos olhos.
const PECA = ['##..##', '######', '.####.', '.####.', '######', '######'];
const PECA_X = 29; // a coluna da esquerda (o meio da grade é 32)
const PECA_Y = 34; // a linha de baixo

// ---------- As fantasias ----------
// Cada material tem três tons; a camada pinta como os olhos: claro onde o de cima é outra coisa, sombra onde o de baixo
// é. Letra minúscula força a sombra (uma dobra); "plano" pinta só o tom do meio (traços finos, como as plumas).
type Material = { claro: Cor; base: Cor; sombra: Cor };
const mat = (claro: string, base: string, sombra: string): Material => ({ claro: rgb(claro), base: rgb(base), sombra: rgb(sombra) });
const MATERIAIS: Record<string, Material> = {
  R: mat('#f2605c', '#d8323c', '#9a1d29'), // vermelho do gorro
  W: mat('#ffffff', '#ebe5d9', '#b9b0a2'), // pelúcia
  A: mat('#a77bf0', '#7a3fc8', '#4b2482'), // roxo
  T: mat('#93f2e6', '#3ad6c5', '#1d8d82'), // turquesa
  G: mat('#ffeaa3', '#f2c14e', '#b3812a'), // dourado
  P: mat('#ffc6dd', '#ff8dbb', '#d55c8c'), // rosa
};
const CHAVES = Object.keys(MATERIAIS);
const SOMBRA = 32;
const PLANO = 64;
// Um desenho de fantasia: a arte e o ponto dela que fica na âncora (o meio, logo acima dos olhos).
type Sprite = { arte: string[]; pe: [number, number]; plano?: boolean };
// Com chapéu, os olhos descem 3 pixels para caber a fantasia (a âncora desce junto).
const GORRO: Sprite = {
  pe: [18, 12],
  arte: [
    '.................RRRRRRRRR..............',
    '..............RRRRRRRRRRRRRRRR..........',
    '............RRRRRRRRRRRRRRRRRRRRR.......',
    '..........RRRRRRRRRRRRRRRRrrRRRRRRR.....',
    '.........RRRRRRRRRRRRRRRRRRRr..RRRRWWWW.',
    '........RRRRRRRRRRRRRRRRRRRRRr...RWWWWWW',
    '.......RRRRRRRRRRRRRRRRRRRRRRR....WWWWWW',
    '......RRRRRRRRRRRRRRRRRRRRRRRRR...WWWWWW',
    '.....RRRRRRRRRRRRRRRRRRRRRRRRRRR...WWWW.',
    '....RRRRRRRRRRRRRRRRRRRRRRRRRRRRR.......',
    '..WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW....',
    '.WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW...',
    '..WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW....',
  ],
};
const CHAPEU: Sprite = {
  pe: [7, 12],
  arte: [
    '......GGG......',
    '.....GGGGG.....',
    '......GGG......',
    '.......T.......',
    '.......T.......',
    '......TAA......',
    '.....TAAAT.....',
    '....TAAATTA....',
    '....AAATTAA....',
    '...AAATTAAAT...',
    '..AAATTAAATTA..',
    '.AAATTAAATTAAA.',
    '.GGGGGGGGGGGGG.',
  ],
};
const ORELHAS: Sprite = {
  pe: [15, 12],
  arte: [
    '...WWWW................WWWW...',
    '..WWPPWW..............WWPPWW..',
    '..WWPPWW..............WWPPWW..',
    '...WWPPWW............WWPPWW...',
    '...WWPPWW............WWPPWW...',
    '...WWPPWW............WWPPWW...',
    '...WWPPWW............WWPPWW...',
    '....WWPWW............WWPWW....',
    '.....WWWW............WWWW.....',
    '......WWW............WWW......',
    '......WW..............WW......',
    'PPPPPPPPPPPPPPPPPPPPPPPPPPPPPP',
    '.PPPPPPPPPPPPPPPPPPPPPPPPPPPP.',
  ],
};
const PLUMAS: Sprite = {
  pe: [4, 8],
  arte: [
    '....G....',
    '...GGG...',
    'PP.GGG.TT',
    'PPP.G.TTT',
    '.PPPGTTT.',
    '..PPGTT..',
    '...PGT...',
    '....G....',
    '....G....',
  ],
};
const DESENHOS: Record<Exclude<Fantasia, 'carnaval'>, Sprite> = { natal: GORRO, anonovo: CHAPEU, pascoa: ORELHAS };

// O estado que as transições mexem, numa chave só por número ("e.topo" é a pálpebra de cima do olho esquerdo).
type Olho = { w: number; h: number; topo: number; base: number; dx: number; dy: number; brava: number };
const ABERTO: Olho = { w: 12, h: 16, topo: 0, base: 0, dx: 0, dy: 0, brava: 0 };
const GERAL = { ambar: 0, apagado: 0, brilho: 1, inc: 0, interrog: 0, pulo: 0, cai: 0 }; // cai: o chapéu escorrega no sono
type Pose = { geral?: Partial<Record<keyof typeof GERAL | 'ox' | 'oy', number>>; e?: Partial<Olho>; d?: Partial<Olho> };
const CENTRO = { e: 22, d: 42, y: 18 };

// Como os Olhos fazem cada humor (todos os do dicionário: o tipo obriga).
const POSES: Record<Humor, Pose> = {
  normal: {},
  pego: { geral: { pulo: -3 }, e: { w: 14, h: 18 } },
  duvida: { geral: { ambar: 1, interrog: 1 }, e: {}, d: { topo: 0.3 } },
  atento: { geral: { ambar: 1 }, e: { w: 14, h: 18 } },
  tedio: { e: { topo: 0.36 } },
  cochilo: { geral: { brilho: 0.6, cai: 4 }, e: { topo: 0.74, dy: 1 } },
  dormindo: { geral: { brilho: 0.35, apagado: 0.25, cai: 8 }, e: { topo: 0.86, dy: 2 } },
  desligado: { geral: { apagado: 1, brilho: 0, ox: 0, oy: 0 } },
  feliz: { e: { base: 0.55 } },
  cocegas: { e: { base: 0.62, topo: 0.1 } },
  surpreso: { e: { w: 14, h: 20 } },
  semjeito: { geral: { ox: -3, oy: 2 }, e: { topo: 0.3, base: 0.42 } },
  indignado: { e: { topo: 0.45 } },
  curioso: { geral: { inc: -1 }, e: { w: 14, h: 18 }, d: { topo: 0.28 } },
  bocejo: {},
  pigarro: { e: { topo: 0.35 } },
};

const CURVAS: Record<string, (instante: number) => number> = {
  linear: (instante) => instante,
  sai: (instante) => 1 - Math.pow(1 - instante, 3),
  entra: (instante) => instante * instante * instante,
  suave: (instante) => (instante < 0.5 ? 4 * instante * instante * instante : 1 - Math.pow(-2 * instante + 2, 3) / 2),
  passa: (instante) => 1 + 3 * Math.pow(instante - 1, 3) + 2 * Math.pow(instante - 1, 2), // passa um pouco do ponto e assenta
};
type Curva = keyof typeof CURVAS;
const sorteio = (a: number, b: number) => a + Math.random() * (b - a);

export function criarOlhos(cv: HTMLCanvasElement, palco: HTMLElement): Avatar {
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  let LENTO = 1;
  let pupila = true;
  let fantasia: Fantasia | null = null;
  let vivo = true;
  const relogios = new Set<number>();
  const depois = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      relogios.delete(id);
      if (vivo) fn();
    }, ms * LENTO);
    relogios.add(id);
    return id;
  };
  const esperar = (ms: number) => new Promise<void>((r) => depois(r, ms));

  const P: Record<string, number> = { ox: 0, oy: 0, px: 0, py: 0, fy: 0, z: -1, pc: -1, bico: -1, n0: -1, n1: -1, n2: -1, ...GERAL };
  for (const l of ['e', 'd']) for (const [k, v] of Object.entries(ABERTO)) P[`${l}.${k}`] = v;
  const notas: { x: number; y: number; lado: number; tipo: string }[] = [{ x: 0, y: 0, lado: 1, tipo: 'colcheia' }, { x: 0, y: 0, lado: 1, tipo: 'colcheia' }, { x: 0, y: 0, lado: 1, tipo: 'colcheia' }];

  // ---------- Transições (só rodam enquanto algo muda) ----------
  type Tw = { de: number; para: number; t0: number; ms: number; curva: (instante: number) => number; fim: () => void };
  const tweens = new Map<string, Tw>();
  let quadroPedido = 0;
  function anim(alvos: Record<string, number>, ms: number, curva: Curva = 'suave') {
    ms *= LENTO;
    return new Promise<void>((res) => {
      const ks = Object.keys(alvos);
      if (!ks.length || ms <= 0) {
        for (const k of ks) P[k] = alvos[k];
        desenhar();
        return res();
      }
      let falta = ks.length;
      const fim = () => {
        if (--falta === 0) res();
      };
      const t0 = performance.now();
      for (const k of ks) {
        tweens.get(k)?.fim();
        tweens.set(k, { de: P[k], para: alvos[k], t0, ms, curva: CURVAS[curva], fim });
      }
      if (!quadroPedido) quadroPedido = requestAnimationFrame(quadro);
    });
  }
  function quadro(agora: number) {
    quadroPedido = 0;
    if (!vivo) return;
    for (const [k, tw] of [...tweens]) {
      const instante = Math.min(1, Math.max(0, (agora - tw.t0) / tw.ms));
      P[k] = tw.de + (tw.para - tw.de) * tw.curva(instante);
      if (instante >= 1) {
        tweens.delete(k);
        tw.fim();
      }
    }
    desenhar();
    if (tweens.size) quadroPedido = requestAnimationFrame(quadro);
  }

  // ---------- O desenho ----------
  function glifo(nome: string, gx: number, gy: number, c: Cor) {
    const g = GLIFOS[nome];
    const d = img.data;
    g.forEach((linha, y) =>
      [...linha].forEach((ch, x) => {
        const X = gx + x;
        const Y = gy + y;
        if (ch !== '#' || X < 0 || Y < 0 || X >= W || Y >= H) return;
        const i = (Y * W + X) * 4;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
      }),
    );
  }
  // Onde está cada olho e o tamanho dele (sem as pálpebras).
  function ondeOlho(lado: 'e' | 'd') {
    const v = (k: keyof Olho) => P[`${lado}.${k}`];
    const dentro = lado === 'e' ? 1 : -1; // para que lado fica o meio do rosto
    const w = Math.round(v('w'));
    const h = Math.round(v('h'));
    // Inclinar a cabeça em pixel art: um olho um pixel acima do outro (girar estragaria os pixels).
    const cx = CENTRO[lado] + Math.round(P.ox + v('dx'));
    const cy = CENTRO.y + Math.round(P.fy + P.oy + P.pulo + v('dy') - P.inc * dentro);
    return { w, h, cx, cy, mw: w / 2, mh: h / 2, dentro };
  }
  const oval = (a: number, b: number) => Math.pow(Math.abs(a), 2.6) + Math.pow(Math.abs(b), 2.6);
  function pintarOlho(cor: Uint8Array, lado: 'e' | 'd') {
    const v = (k: keyof Olho) => P[`${lado}.${k}`];
    const { w, h, cx, cy, mw: meioW, mh: meioH, dentro } = ondeOlho(lado);
    if (w <= 0 || h <= 0) return;
    const topoY = cy - meioH + v('topo') * h;
    const ry = h * 0.5;
    const rx = w * 0.58;
    const arcoCy = cy + meioH - v('base') * h + ry;
    const x0 = Math.floor(cx - meioW);
    const y0 = Math.floor(cy - meioH);
    const aberto = h * (1 - v('topo') - v('base'));
    for (let y = y0; y < y0 + h + 1; y++)
      for (let x = x0; x < x0 + w + 1; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const px = x + 0.5;
        const py = y + 0.5;
        // Superelipse: um oval cheio, redondo em pixel em qualquer tamanho.
        if (oval((px - cx) / meioW, (py - cy) / meioH) > 1) continue;
        const palpebra = topoY + v('brava') * (px - cx) * dentro * 0.45;
        if (py < palpebra) continue;
        if (v('base') > 0.01) {
          // A pálpebra de baixo sobe em arco: o olho vira um sorriso.
          const ex = (px - cx) / rx;
          const ey = (py - arcoCy) / ry;
          if (ex * ex + ey * ey <= 1) continue;
        }
        let tom = 2;
        if (pupila && v('base') < 0.2) {
          // Escura, no meio, e anda um pouco mais que o olho quando ele olha para o lado (profundidade).
          const pw = Math.max(2, Math.round((w * 0.42) / 2) * 2);
          const ph = Math.max(2, Math.round((h * 0.5) / 2) * 2);
          // px e py: a pupila sozinha (acompanhar algo bem perto sem mexer o olho).
          const pcx = cx + Math.round(Math.max(-3, Math.min(3, P.ox * 0.4 + P.px)));
          const pcy = cy + 1 + Math.round(Math.max(-3, Math.min(3, P.oy * 0.5 + P.py)));
          if (Math.pow(Math.abs(px - pcx) / (pw / 2), 2.2) + Math.pow(Math.abs(py - pcy) / (ph / 2), 2.2) <= 1) tom = 5;
        }
        // O reflexo: fixo no alto, do lado de fora, só com o olho bem aberto.
        if (aberto > 9 && v('base') < 0.2) {
          const rx0 = x - x0;
          const ry0 = y - y0;
          const fora = lado === 'e' ? rx0 >= 2 && rx0 <= 3 : rx0 >= w - 4 && rx0 <= w - 3;
          if (fora && ry0 >= 2 && ry0 <= 3 && py >= palpebra + 0.5) tom = 4;
        }
        cor[y * W + x] = tom;
      }
  }
  // A peça até onde a impressão chegou (pc: camadas feitas, com a fração da que está saindo) e o bico em cima dela.
  // Cada camada vai num sentido, como o bico de verdade; o bico é um "T" de 3 pixels, no realce.
  function pintarPeca(cor: Uint8Array) {
    const feitas = Math.floor(P.pc);
    const parte = P.pc - feitas;
    const L = PECA[0].length;
    for (let c = 0; c < PECA.length && c <= feitas; c++) {
      const linha = PECA[PECA.length - 1 - c];
      const y = PECA_Y - c;
      const ida = c % 2 === 0;
      const ate = c < feitas ? L : Math.round(parte * L);
      for (let k = 0; k < ate; k++) {
        const x = ida ? k : L - 1 - k;
        if (linha[x] === '#' && y >= 0 && y < H) cor[y * W + PECA_X + x] = 2;
      }
    }
    if (feitas >= PECA.length || P.bico < 0) return;
    const ida = feitas % 2 === 0;
    const bx = PECA_X + Math.round(ida ? parte * (L - 1) : (1 - parte) * (L - 1));
    const by = PECA_Y - feitas - 1;
    for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [0, 0]]) {
      const X = bx + dx;
      const Y = by + dy;
      if (X >= 0 && Y >= 0 && X < W && Y < H) cor[Y * W + X] = 4;
    }
  }
  function desenhar() {
    const pal = Object.fromEntries(TONS.map((k) => [k, mix(mix(CIANO[k], AMBAR[k], P.ambar), APAGADO[k], P.apagado)])) as Paleta;
    const g1 = mix(FUNDO, pal.g1, P.brilho);
    const g2 = mix(FUNDO, pal.g2, P.brilho);
    const cor = new Uint8Array(W * H); // 0 vazio, 1 sombra, 2 base, 3 claro, 4 realce, 5 pupila
    pintarOlho(cor, 'e');
    pintarOlho(cor, 'd');
    if (P.pc >= 0) pintarPeca(cor);
    // A luz só na borda: o que tem o vazio em cima é claro; o que tem o vazio embaixo, sombra.
    const luz = new Uint8Array(cor);
    for (let i = 0; i < W * H; i++) {
      if (cor[i] !== 2) continue;
      const y = Math.floor(i / W);
      if (!(y > 0 ? cor[i - W] : 0)) luz[i] = 3;
      else if (!(y < H - 1 ? cor[i + W] : 0)) luz[i] = 1;
    }
    const d = img.data;
    const TOM: (Cor | null)[] = [null, pal.sombra, pal.base, pal.claro, pal.hi, pal.pupila];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        let c = TOM[luz[i]];
        if (!c) {
          // O brilho: dois anéis sólidos, pela distância em passos (redondo, sem pontilhado).
          let dist = 9;
          for (let yy = -2; yy <= 2; yy++)
            for (let xx = -2; xx <= 2; xx++) {
              const m = Math.abs(xx) + Math.abs(yy);
              const X = x + xx;
              const Y = y + yy;
              if (m > 2 || m >= dist || X < 0 || Y < 0 || X >= W || Y >= H || !cor[Y * W + X]) continue;
              dist = m;
            }
          c = P.brilho > 0.05 && dist === 1 ? g1 : P.brilho > 0.05 && dist === 2 ? g2 : FUNDO;
        }
        d[i * 4] = c[0];
        d[i * 4 + 1] = c[1];
        d[i * 4 + 2] = c[2];
        d[i * 4 + 3] = 255;
      }
    vestir();
    if (P.interrog > 0.5) glifo('?', CENTRO.d + (fantasia ? 14 : 10) + Math.round(P.ox), CENTRO.y - 15 + Math.round(P.fy + P.oy + P.pulo), AMBAR.claro);
    notas.forEach((n, s) => {
      const instante = P[`n${s}`];
      if (!(instante >= 0 && instante < 1)) return;
      glifo(n.tipo, n.x + Math.round(Math.sin(instante * Math.PI * 2) * 1.5 * n.lado), n.y - Math.round(instante * 10), mix(FUNDO, pal.claro, instante < 0.6 ? 0.9 : 0.9 * (1 - (instante - 0.6) / 0.4)));
    });
    if (P.z >= 0 && P.z < 1) glifo('z', CENTRO.d + 9 + Math.round(P.z * 3), CENTRO.y - 6 + Math.round(P.fy) - Math.round(P.z * 7), mix(FUNDO, pal.claro, 0.75 - P.z * 0.5));
    ctx.putImageData(img, 0, 0);
  }

  // A fantasia: por cima dos olhos e do brilho (os olhos passam por baixo da aba ao olhar para cima), embaixo dos sinais.
  // Segue o pulo e um pouco do olhar, como um chapéu na cabeça; some quando o avatar apaga.
  function vestir() {
    const vis = Math.max(0, Math.min(1, (0.7 - P.apagado) / 0.3));
    if (!fantasia || vis <= 0) return;
    const cam = new Uint8Array(W * H); // o material + 1, com as marcas SOMBRA e PLANO
    const carimbo = (s: Sprite, x: number, y: number) =>
      s.arte.forEach((linha, j) =>
        [...linha].forEach((ch, i) => {
          const X = x - s.pe[0] + i;
          const Y = y - s.pe[1] + j;
          const k = CHAVES.indexOf(ch.toUpperCase());
          if (k < 0 || X < 0 || Y < 0 || X >= W || Y >= H) return;
          cam[Y * W + X] = (k + 1) | (ch !== ch.toUpperCase() ? SOMBRA : 0) | (s.plano ? PLANO : 0);
        }),
      );
    if (fantasia === 'carnaval') {
      mascara(cam);
      const d = ondeOlho('d');
      carimbo(PLUMAS, d.cx + Math.round(d.mw) + 2, d.cy - Math.round(d.mh) - 1);
    } else carimbo(DESENHOS[fantasia], 32 + Math.round(P.ox * 0.4), 9 + Math.round(P.fy + P.cai + P.pulo + P.oy * 0.3));
    const d = img.data;
    const igual = (j: number, v: number) => j >= 0 && j < W * H && (cam[j] & 31) === (v & 31);
    for (let i = 0; i < W * H; i++) {
      const v = cam[i];
      if (!v) continue;
      const m = MATERIAIS[CHAVES[(v & 31) - 1]];
      const c = mix(FUNDO, v & PLANO ? m.base : v & SOMBRA ? m.sombra : !igual(i - W, v) ? m.claro : !igual(i + W, v) ? m.sombra : m.base, vis);
      d[i * 4] = c[0];
      d[i * 4 + 1] = c[1];
      d[i * 4 + 2] = c[2];
    }
  }
  // A máscara de Carnaval: em volta de cada olho (pelo tamanho dele, aberto ou não), com a ponta de fora levantada e a
  // ponte no meio; a borda dos buracos é dourada.
  function mascara(cam: Uint8Array) {
    const olhos = [ondeOlho('e'), ondeOlho('d')];
    const roxo = CHAVES.indexOf('A') + 1;
    const ouro = (CHAVES.indexOf('G') + 1) | PLANO;
    const buraco = new Uint8Array(W * H);
    const meioY = (olhos[0].cy + olhos[1].cy) / 2;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        let dentro = false;
        let perto = px > olhos[0].cx && px < olhos[1].cx && py > meioY - 6 && py < meioY - 1;
        for (const o of olhos) {
          if (o.w <= 0 || o.h <= 0) continue;
          if (oval((px - o.cx) / o.mw, (py - o.cy) / o.mh) <= 1) dentro = true;
          const fora = (o.cx - px) * o.dentro; // positivo do lado de fora do rosto
          if (oval((px - o.cx) / (o.mw + 3), (py - o.cy) / (o.mh + (py < o.cy ? 3 : 2))) <= 1) perto = true;
          // A ponta de colombina: sai do canto de cima, para fora e para o alto, e termina em bico.
          // Degraus regulares (um pixel para fora a cada dois para cima), como se desenha à mão.
          const sobe = Math.floor(o.cy - py);
          const lado = Math.floor(fora - o.mw);
          if (fora > 0 && sobe >= 0 && lado <= 3 + Math.floor(sobe / 2) && lado <= 7 && sobe <= o.mh + 2 + (lado >= 6 ? 1 : 0)) perto = true;
        }
        if (dentro) buraco[y * W + x] = 1;
        else if (perto) cam[y * W + x] = roxo;
      }
    for (let i = 0; i < W * H; i++)
      if (cam[i] === roxo && (buraco[i - 1] || buraco[i + 1] || buraco[i - W] || buraco[i + W])) cam[i] = ouro;
  }

  // ---------- Humores ----------
  function alvosDe(h: Humor, mais: Record<string, number> = {}) {
    const p = POSES[h];
    const a: Record<string, number> = { ...GERAL, ...(p.geral || {}) };
    for (const l of ['e', 'd'] as const) {
      const o = { ...ABERTO, ...(p.e || {}), ...(l === 'd' ? p.d || {} : {}) };
      for (const [k, v] of Object.entries(o)) a[`${l}.${k}`] = v;
    }
    return { ...a, ...mais };
  }
  let geracao = 0; // muda a cada humor: os comportamentos do anterior param sozinhos
  let fundo: Humor = 'normal';
  let atual: Humor = 'normal';
  let musica = false;
  let robo = false;
  let impressora = false;
  let ouvinte: (atual: Humor, fundo: Humor) => void = () => {};
  function entrar(h: Humor, ms = 180, curva: Curva = 'sai') {
    geracao++;
    atual = h;
    P.z = -1;
    if (P.pc >= 0) P.pc = -1; // outro humor no meio da impressão: a peça some
    P.px = 0;
    P.py = 0;
    ouvinte(atual, fundo);
    const g = geracao;
    return anim(alvosDe(h), ms, curva).then(() => {
      if (g === geracao) comportar(h, g);
    });
  }
  function mudarFundo(h: Humor) {
    fundo = h;
    return entrar(h, h === 'desligado' ? 600 : 220);
  }
  let relogioReacao = 0;
  function reagir(h: Humor, ms = duracao(h), curva?: Curva) {
    clearTimeout(relogioReacao);
    const p = entrar(h, h === 'surpreso' ? 120 : 160, h === 'surpreso' ? 'passa' : curva);
    relogioReacao = depois(() => {
      if (atual === h) void entrar(fundo, 260);
    }, ms);
    return p;
  }

  // ---------- Movimentos de sempre ----------
  function piscar(lados: ('e' | 'd')[] = ['e', 'd'], devagar = false) {
    const antes: Record<string, number> = {};
    const fecha: Record<string, number> = {};
    for (const l of lados) {
      antes[`${l}.topo`] = P[`${l}.topo`];
      fecha[`${l}.topo`] = Math.max(P[`${l}.topo`], 0.87);
    }
    // Fecha rápido e abre mais devagar.
    return anim(fecha, devagar ? 120 : 70, 'entra')
      .then(() => esperar(devagar ? 60 : 30))
      .then(() => anim(antes, devagar ? 200 : 110, 'sai'));
  }
  const olhar = (x: number, y: number, ms = 140, curva: Curva = 'passa') => anim({ ox: x, oy: y }, ms, curva);
  function amassar() {
    const a: Record<string, number> = {};
    const b: Record<string, number> = {};
    for (const l of ['e', 'd']) {
      a[`${l}.w`] = P[`${l}.w`] + 2;
      a[`${l}.h`] = P[`${l}.h`] - 2;
      b[`${l}.w`] = P[`${l}.w`];
      b[`${l}.h`] = P[`${l}.h`];
    }
    return anim(a, 70, 'sai').then(() => anim(b, 140, 'suave'));
  }
  const pular = (alt: number) =>
    anim({ pulo: -alt }, 230, 'sai')
      .then(() => anim({ pulo: 0 }, 200, 'entra'))
      .then(amassar);

  // ---------- O que cada humor faz enquanto dura ----------
  function comportar(h: Humor, g: number) {
    const valendo = () => vivo && g === geracao;
    const laco = (min: number, max: number, fn: () => unknown) => {
      const vez = () =>
        depois(() => {
          if (valendo()) void Promise.resolve(fn()).then(() => valendo() && vez());
        }, sorteio(min, max));
      vez();
    };
    if (h === 'normal') {
      laco(2500, 7000, () => piscar().then(() => (Math.random() < 0.2 && valendo() ? esperar(140).then(() => piscar()) : undefined)));
      laco(3000, 8000, () => (musica || robo ? undefined : Math.random() < 0.4 ? olhar(0, 0) : olhar(Math.round(sorteio(-5, 5)), Math.round(sorteio(-3, 2)))));
    } else if (h === 'tedio') {
      laco(3500, 8000, () => piscar(undefined, true));
      laco(5000, 9000, () => olhar(Math.round(sorteio(-6, 6)), Math.round(sorteio(-3, 0)), 650, 'suave'));
    } else if (h === 'atento') {
      void olhar(0, 0);
      laco(5000, 9000, () => piscar());
    } else if (h === 'duvida') {
      let lado = 1;
      laco(1800, 1800, () => {
        lado = -lado;
        return Promise.all([anim({ inc: lado, 'e.topo': lado > 0 ? 0 : 0.3, 'd.topo': lado > 0 ? 0.3 : 0 }, 260), olhar(lado * 4, -2, 260, 'suave')]).then(() =>
          Math.random() < 0.3 && valendo() ? esperar(300).then(() => piscar()) : undefined,
        );
      });
    } else if (h === 'cochilo') {
      void anim({ inc: 1 }, 4000);
      laco(8000, 14000, () =>
        // O tranco: acorda um instante e cai de novo.
        anim({ inc: 0, 'e.topo': 0.45, 'd.topo': 0.45 }, 150, 'sai')
          .then(() => esperar(500))
          .then(() => anim({ 'e.topo': 0.74, 'd.topo': 0.74 }, 900))
          .then(() => {
            if (valendo()) void anim({ inc: 1 }, 4000);
          }),
      );
    } else if (h === 'dormindo') {
      laco(6000, 10000, () => {
        // A respiração, com o "z" subindo.
        P.z = 0;
        void anim({ z: 1 }, 2400, 'linear').then(() => {
          P.z = -1;
          desenhar();
        });
        return anim({ pulo: -1 }, 1200).then(() => anim({ pulo: 0 }, 1400));
      });
    } else if (h === 'curioso' || h === 'semjeito') {
      void esperar(500).then(() => (valendo() ? piscar(undefined, h === 'curioso') : undefined));
      if (h === 'semjeito') void esperar(900).then(() => (valendo() ? piscar() : undefined));
    } else if (h === 'bocejo') {
      void anim({ 'e.topo': 0.87, 'd.topo': 0.87, pulo: -1 }, 350)
        .then(() => esperar(800))
        .then(() => anim({ 'e.topo': 0.15, 'd.topo': 0.15, pulo: 0 }, 450, 'sai'));
    } else if (h === 'pigarro') {
      const tranco = () => anim({ pulo: 1, 'e.topo': 0.55, 'd.topo': 0.55 }, 90, 'sai').then(() => anim({ pulo: 0, 'e.topo': 0.35, 'd.topo': 0.35 }, 160));
      void olhar(0, 0, 120)
        .then(tranco)
        .then(() => esperar(120))
        .then(tranco);
    }
  }

  // ---------- Momentos (a personalidade dos Olhos) ----------
  const MOMENTOS: Record<Momento, () => void> = {
    carinho: () => {
      void reagir('feliz', 1800);
      void pular(2);
    },
    pulo: () => {
      void reagir('feliz', 1800);
      void pular(6);
    },
    cocegas: () => {
      void reagir('cocegas', 2200);
      let n = 0;
      const vai = () => {
        if (n++ >= 6) return void anim({ inc: 0 }, 120);
        void anim({ inc: n % 2 ? 1 : -1 }, 90, 'sai').then(() => depois(vai, 90));
      };
      vai();
    },
    colo: () => void mudarFundo('pego'),
    solto: () => {
      fundo = 'normal';
      void anim({ pulo: 0 }, 200, 'entra').then(amassar);
      void reagir('surpreso', 900);
    },
    chegada: () => {
      void reagir('feliz', 4000);
      void pular(5);
    },
    porta: () => void reagir('surpreso', 2500),
    aviso: () => {
      fundo = 'atento';
      void reagir('surpreso', 2500);
      void pular(3);
    },
    pergunta: () => {
      fundo = 'duvida';
      void reagir('surpreso', 2500);
      void pular(3);
    },
    resposta: () => {
      fundo = 'normal';
      void reagir('feliz', 1800);
      void pular(2);
    },
    pet: () => void reagir('curioso', 5000),
    voltou: () => {
      fundo = 'normal';
      void reagir('surpreso', 500);
      depois(() => {
        void reagir('feliz', 1500);
        void pular(3);
      }, 520);
    },
  };

  // ---------- Manias (só com ele tranquilo) ----------
  const MANIAS: { id: string; nome: string; fazer: () => Promise<unknown> }[] = [
    { id: 'piscadela', nome: t('Piscadela'), fazer: () => piscar(['d'], true) },
    { id: 'tres', nome: t('Três piscadas'), fazer: () => piscar().then(() => esperar(90)).then(() => piscar()).then(() => esperar(90)).then(() => piscar()) },
    {
      id: 'desconfiado',
      nome: t('Olhar desconfiado'),
      fazer: () =>
        anim(alvosDe('indignado'), 200, 'sai')
          .then(() => olhar(-6, 0, 700, 'suave'))
          .then(() => esperar(500))
          .then(() => olhar(6, 0, 900, 'suave'))
          .then(() => esperar(400))
          .then(() => olhar(0, 0, 400, 'suave')),
    },
    {
      id: 'revira',
      nome: t('Revira os olhos'),
      fazer: () =>
        olhar(-5, -1, 160, 'sai')
          .then(() => olhar(-3, -4, 120, 'linear'))
          .then(() => olhar(3, -4, 160, 'linear'))
          .then(() => olhar(5, -1, 120, 'linear'))
          .then(() => esperar(200))
          .then(() => olhar(0, 0, 300, 'suave')),
    },
    {
      id: 'vesgo',
      nome: t('Vesgo'),
      fazer: () =>
        anim({ 'e.dx': 3, 'd.dx': -3 }, 200, 'sai')
          .then(() => esperar(700))
          .then(() => piscar())
          .then(() => anim({ 'e.dx': 0, 'd.dx': 0 }, 220, 'passa')),
    },
    {
      id: 'persegue',
      nome: t('Persegue algo invisível'),
      fazer: () =>
        olhar(-8, -2, 160)
          .then(() => esperar(200))
          .then(() => olhar(-2, 1, 120))
          .then(() => olhar(5, -3, 120))
          .then(() => olhar(8, 0, 120))
          .then(() => esperar(500))
          .then(() => olhar(0, 0, 200)),
    },
    {
      id: 'mosca',
      nome: t('Caça uma mosca'),
      fazer: () =>
        anim(alvosDe('curioso'), 200)
          .then(() => olhar(-6, -3, 900, 'suave'))
          .then(() => olhar(3, -2, 1200, 'suave'))
          .then(() => anim(alvosDe('surpreso', { ox: 6, oy: 1 }), 110, 'passa'))
          .then(() => esperar(250))
          .then(() => piscar())
          .then(() => olhar(0, 0, 300, 'suave')),
    },
    { id: 'boceja', nome: t('Boceja'), fazer: () => (comportar('bocejo', geracao), esperar(1700)) },
  ];

  // ---------- Música (a dança, com as notas) e robô (o olhar acompanha) ----------
  let batida = 0;
  let relogioMusica = 0;
  let relogioRobo = 0;
  let proximaNota = 0;
  let ladoNota = 1;
  function nota() {
    for (let s = 0; s < 3; s++) {
      const k = (proximaNota + s) % 3;
      if (P[`n${k}`] >= 0 && P[`n${k}`] < 1) continue;
      proximaNota = k + 1;
      const lado = (ladoNota = -ladoNota);
      notas[k] = { lado, tipo: Math.random() < 0.35 ? 'colcheias' : 'colcheia', x: lado < 0 ? CENTRO.e - 15 + Math.round(sorteio(-1, 2)) : CENTRO.d + 10 + Math.round(sorteio(-1, 2)), y: CENTRO.y - 6 + Math.round(P.fy) };
      P[`n${k}`] = 0;
      void anim({ [`n${k}`]: 1 }, 1700, 'linear').then(() => {
        P[`n${k}`] = -1;
        desenhar();
      });
      return;
    }
  }
  function danca() {
    if (!musica) return;
    if (atual === 'normal' && fundo === 'normal') {
      const n = batida++ % 16;
      const par = n % 2 === 0;
      const forte = n >= 12;
      void anim({ pulo: par ? (forte ? -2 : -1) : 0, inc: par ? (forte ? -2 : -1) : forte ? 2 : 1 }, 180, 'sai');
      if (n % 4 === 0) void olhar(-4, -1, 160, 'sai');
      else if (n % 4 === 2) void olhar(4, -1, 160, 'sai');
      if (n === 7) void pular(3);
      if (n % 4 === 1 && Math.random() < 0.55) nota();
      const feliz = forte ? 0.55 : 0;
      if (P['e.base'] !== feliz) void anim({ 'e.base': feliz, 'd.base': feliz }, 140, 'sai');
    }
    relogioMusica = depois(danca, 600);
  }
  let ladoRobo = 1;
  function acompanhaRobo() {
    if (!robo) return;
    if (atual === 'normal' && !musica) {
      ladoRobo = -ladoRobo;
      void olhar(ladoRobo * 5, 2, 380);
    }
    relogioRobo = depois(acompanhaRobo, 2200);
  }

  // ---------- Impressora 3D (de vez em quando, uma camada na frente dele) ----------
  // Com a impressora imprimindo e ele tranquilo: a cada 4 a 6 minutos (a primeira logo), olha para baixo, concentrado, e
  // acompanha o bico de um lado ao outro enquanto a torrezinha sobe; no fim, olha para quem está ali, contente, pisca e
  // a peça some. Uns 5 s; nada roda entre uma vez e outra.
  let relogioImpressora = 0;
  function proximaImpressao(ms: number) {
    clearTimeout(relogioImpressora);
    relogioImpressora = depois(() => {
      if (!impressora) return;
      if (atual === 'normal' && fundo === 'normal' && !musica) void imprimir();
      proximaImpressao(sorteio(4, 6) * 60e3);
    }, ms);
  }
  function imprimir() {
    clearTimeout(relogioReacao);
    geracao++;
    const g = geracao;
    atual = 'normal';
    ouvinte(atual, fundo);
    const valendo = () => vivo && g === geracao;
    const L = PECA[0].length;
    // O olho mexe só 1 pixel (perto assim, encostaria na peça); quem acompanha o bico é a pupila.
    let p: Promise<unknown> = Promise.all([anim({ ox: -1, oy: 1, px: -2, py: 2 }, 260, 'sai'), anim({ 'e.topo': 0.28, 'd.topo': 0.28 }, 260)]).then(() => {
      P.pc = 0;
      P.bico = 0;
      desenhar();
    });
    for (let c = 0; c < PECA.length; c++) {
      const ida = c % 2 === 0;
      // A camada leva o tempo do caminho do bico; os olhos vão junto, de um lado ao outro.
      p = p.then(() => (valendo() ? Promise.all([anim({ pc: c + 1 }, 90 * L, 'linear'), anim({ ox: ida ? 1 : -1, px: ida ? 2 : -2, py: 2 - Math.floor(c / 2) }, 90 * L, 'linear')]) : undefined));
    }
    return p
      .then(() => {
        if (!valendo()) return;
        P.bico = -1;
        desenhar();
        // Pronta: olha para a peça um instante e depois para quem está ali, contente.
        return anim({ ox: 0, px: 0, py: 1 }, 200, 'suave')
          .then(() => esperar(350))
          .then(() => Promise.all([anim({ ox: 0, oy: 0, px: 0, py: 0 }, 220, 'passa'), anim({ 'e.topo': 0, 'd.topo': 0, 'e.base': 0.55, 'd.base': 0.55 }, 200, 'sai')]))
          .then(() => pular(2))
          .then(() => esperar(700));
      })
      .then(() => {
        if (!valendo()) return;
        // Pisca, e com o olho fechado a peça sai da mesa.
        return anim({ 'e.base': 0, 'd.base': 0 }, 150)
          .then(() => anim({ 'e.topo': 0.87, 'd.topo': 0.87 }, 80, 'entra'))
          .then(() => {
            P.pc = -1;
            return esperar(60);
          })
          .then(() => anim({ 'e.topo': 0, 'd.topo': 0 }, 140, 'sai'));
      })
      .then(() => {
        if (g === geracao) void entrar('normal', 200);
      });
  }

  // ---------- O toque (como no celular) ----------
  let toque: { t: number; andou: number; x: number; y: number } | null = null;
  let relogioColo = 0;
  let ultimoToque = 0;
  let esfregaDesde = 0;
  let esfregado = 0;
  let segurando = false;
  const olharPara = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    void olhar(Math.round(Math.max(-1, Math.min(1, x)) * 7), Math.round(Math.max(-1, Math.min(1, y)) * 4), 90, 'sai');
  };
  const desceu = (e: PointerEvent) => {
    toque = { t: Date.now(), andou: 0, x: e.clientX, y: e.clientY };
    palco.setPointerCapture(e.pointerId);
    olharPara(e);
    relogioColo = depois(() => {
      if (!toque || toque.andou > 30) return;
      segurando = true;
      MOMENTOS.colo();
    }, 600);
  };
  const moveu = (e: PointerEvent) => {
    if (!toque) return;
    const d = Math.hypot(e.clientX - toque.x, e.clientY - toque.y);
    toque.andou += d;
    toque.x = e.clientX;
    toque.y = e.clientY;
    olharPara(e);
    if (Date.now() - esfregaDesde > 1200) {
      esfregaDesde = Date.now();
      esfregado = 0;
    }
    esfregado += d;
    if (!segurando && esfregado > palco.clientWidth * 1.2 && atual !== 'cocegas') {
      esfregado = 0;
      MOMENTOS.cocegas();
    }
  };
  const soltou = () => {
    clearTimeout(relogioColo);
    if (!toque) return;
    const rapido = Date.now() - toque.t < 300 && toque.andou < 20;
    toque = null;
    if (segurando) {
      segurando = false;
      return MOMENTOS.solto();
    }
    if (!rapido) return void olhar(0, 0, 300, 'suave');
    if (Date.now() - ultimoToque < 350) MOMENTOS.pulo();
    else MOMENTOS.carinho();
    ultimoToque = Date.now();
  };
  palco.addEventListener('pointerdown', desceu);
  palco.addEventListener('pointermove', moveu);
  palco.addEventListener('pointerup', soltou);
  palco.addEventListener('pointercancel', soltou);

  desenhar();
  void entrar('normal', 0);

  return {
    fundo: (h) => void mudarFundo(h),
    reagir: (h) => void reagir(h),
    momento: (m) => MOMENTOS[m](),
    manias: MANIAS.map(({ id, nome }) => ({ id, nome })),
    mania(id) {
      const m = MANIAS.find((x) => x.id === id);
      if (!m) return;
      if (fundo !== 'normal') fundo = 'normal';
      clearTimeout(relogioReacao);
      geracao++;
      const g = geracao;
      atual = 'normal';
      ouvinte(atual, fundo);
      void m.fazer().then(() => {
        if (g === geracao) void entrar('normal', 200);
      });
    },
    musica(sim) {
      musica = sim;
      clearTimeout(relogioMusica);
      batida = 0;
      if (sim) danca();
      else {
        void anim({ pulo: 0, inc: 0, 'e.base': 0, 'd.base': 0 }, 200);
        void olhar(0, 0, 200, 'suave');
      }
    },
    robo(sim) {
      robo = sim;
      clearTimeout(relogioRobo);
      if (sim) acompanhaRobo();
      else void olhar(0, 0, 300, 'suave');
    },
    impressora(sim) {
      impressora = sim;
      clearTimeout(relogioImpressora);
      if (sim) proximaImpressao(3000);
    },
    lento: (sim) => void (LENTO = sim ? 4 : 1),
    opcoes: [{ id: 'pupila', nome: t('Pupila') }],
    opcao(id, sim) {
      if (id === 'pupila') pupila = sim;
      desenhar();
    },
    opcaoPadrao: { pupila: true },
    fantasia(f) {
      fantasia = f;
      void anim({ fy: f && f !== 'carnaval' ? 3 : 0 }, 300);
      desenhar();
    },
    ouvir(fn) {
      ouvinte = fn;
      fn(atual, fundo);
    },
    parar() {
      vivo = false;
      relogios.forEach((id) => clearTimeout(id));
      relogios.clear();
      cancelAnimationFrame(quadroPedido);
      palco.removeEventListener('pointerdown', desceu);
      palco.removeEventListener('pointermove', moveu);
      palco.removeEventListener('pointerup', soltou);
      palco.removeEventListener('pointercancel', soltou);
    },
  };
}

