import { t } from './traduzir.mjs';
// Luzes: o que cada uma faz (brilho, tom de branco, cor) e o que mandar a ela em cada ajuste. Sem Electron: o
// scripts/checar.mjs testa direto.
export const MODOS_DE_COR = ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'];

export function luzDe(a) {
  const modos = a.supported_color_modes || [];
  return {
    regula: modos.some((m) => !['onoff', 'unknown'].includes(m)),
    temp: modos.includes('color_temp'),
    cor: modos.some((m) => MODOS_DE_COR.includes(m)),
    min: a.min_color_temp_kelvin || 2000,
    max: a.max_color_temp_kelvin || 6500,
    brilho: a.brightness ? Math.max(1, Math.round((a.brightness / 255) * 100)) : 0,
    valorTemp: a.color_temp_kelvin || 0,
  };
}

// Tons de branco: em kelvin nas luzes que têm tom de branco; nas que só têm cor, um branco aproximado ([matiz, saturação]).
export const TONS = { quente: [2700, [32, 45]], neutro: [4000, [35, 12]], frio: [6500, [215, 10]] };

// O que mandar à luz para um ajuste, sem mexer no resto: mudar o brilho mantém a cor (ou o tom de branco), e mudar a cor
// mantém o brilho. Há marcas (a Tuya) que, recebendo só o brilho, voltam para o branco, e só a cor, voltam ao brilho
// cheio: por isso vai junto o que a luz já tem. null: a luz não faz este ajuste.
// ajuste: { brilho: 1 a 100 } | { temp: kelvin } | { cor: [matiz, saturação] } | { tom: 'quente' | 'neutro' | 'frio' }
export function dadosDaLuz(e, ajuste = {}) {
  const a = e?.attributes || {};
  const luz = luzDe(a);
  const acesa = e?.state === 'on';
  const entre = (n, min, max) => Math.min(max, Math.max(min, Math.round(Number(n) || 0)));
  const emCor = MODOS_DE_COR.includes(a.color_mode) && Array.isArray(a.hs_color);
  const corAtual = !acesa ? {} : emCor ? { hs_color: a.hs_color } : a.color_mode === 'color_temp' && a.color_temp_kelvin ? { color_temp_kelvin: a.color_temp_kelvin } : {};
  const brilhoAtual = acesa && luz.regula && luz.brilho ? { brightness_pct: luz.brilho } : {};
  if ('brilho' in ajuste) return luz.regula ? { ...corAtual, brightness_pct: entre(ajuste.brilho, 1, 100) } : null;
  if ('temp' in ajuste) return luz.temp ? { color_temp_kelvin: entre(ajuste.temp, luz.min, luz.max), ...brilhoAtual } : null;
  if (Array.isArray(ajuste.cor)) return luz.cor ? { hs_color: [entre(ajuste.cor[0], 0, 360), entre(ajuste.cor[1], 0, 100)], ...brilhoAtual } : null;
  if (ajuste.tom in TONS) {
    const [k, hs] = TONS[ajuste.tom];
    if (luz.temp) return { color_temp_kelvin: entre(k, luz.min, luz.max), ...brilhoAtual };
    return luz.cor ? { hs_color: hs, ...brilhoAtual } : null;
  }
  throw new Error(t('Ajuste desconhecido.'));
}
