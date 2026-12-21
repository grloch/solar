// As condições do tempo da central (weather.*): o ícone e o nome de cada uma.
import type { NomeIcone } from '../comum';

export const CONDICOES: Record<string, [NomeIcone, string]> = {
  sunny: ['sol', 'Ensolarado'], 'clear-night': ['lua', 'Céu limpo'], partlycloudy: ['nuvem', 'Parcialmente nublado'], cloudy: ['nuvem', 'Nublado'],
  fog: ['nuvem', 'Neblina'], rainy: ['chuva', 'Chuva'], pouring: ['chuva', 'Chuva forte'], snowy: ['nuvem', 'Neve'], 'snowy-rainy': ['chuva', 'Chuva com neve'], hail: ['chuva', 'Granizo'],
  lightning: ['tempestade', 'Raios'], 'lightning-rainy': ['tempestade', 'Tempestade'], windy: ['vento', 'Ventando'], 'windy-variant': ['vento', 'Ventando'], exceptional: ['nuvem', 'Tempo severo'],
};
export const iconeDe = (c: string | null | undefined): NomeIcone => (CONDICOES[c || ''] || ['nuvem'])[0];
export const nomeDe = (c: string | null | undefined) => (CONDICOES[c || ''] || [, ''])[1];
