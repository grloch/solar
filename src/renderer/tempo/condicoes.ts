// As condições do tempo da central (weather.*): o ícone e o nome de cada uma.
import type { NomeIcone } from '../comum';
import { t } from '../idioma';

export const CONDICOES: Record<string, [NomeIcone, string]> = {
  sunny: ['sol', t('Ensolarado')], 'clear-night': ['lua', t('Céu limpo')], partlycloudy: ['nuvem', t('Parcialmente nublado')], cloudy: ['nuvem', t('Nublado')],
  fog: ['nuvem', t('Neblina')], rainy: ['chuva', t('Chuva')], pouring: ['chuva', t('Chuva forte')], snowy: ['nuvem', t('Neve')], 'snowy-rainy': ['chuva', t('Chuva com neve')], hail: ['chuva', t('Granizo')],
  lightning: ['tempestade', t('Raios')], 'lightning-rainy': ['tempestade', t('Tempestade')], windy: ['vento', t('Ventando')], 'windy-variant': ['vento', t('Ventando')], exceptional: ['nuvem', t('Tempo severo')],
};
export const iconeDe = (c: string | null | undefined): NomeIcone => (CONDICOES[c || ''] || ['nuvem'])[0];
export const nomeDe = (c: string | null | undefined) => (CONDICOES[c || ''] || [, ''])[1];
