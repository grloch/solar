// Os streamings da página Lazer, trazidos do mordomo (lib/streamings.ts): clicar abre o site, e
// os que a pessoa assina (perfil:preferencias, no moradores.json) vêm primeiro e ficam em destaque no "onde assistir"
// das séries. Logos: Simple Icons (CC0, na cor da marca, ou de branco quando ela é escura) e, sem eles lá, os do
// Wikimedia Commons (Disney+ e Globoplay).
import appletv from './streamings/appletv.svg';
import crunchyroll from './streamings/crunchyroll.svg';
import disney from './streamings/disney.svg';
import globoplay from './streamings/globoplay.svg';
import hbomax from './streamings/hbomax.svg';
import mubi from './streamings/mubi.svg';
import netflix from './streamings/netflix.svg';
import paramount from './streamings/paramount.svg';
import prime from './streamings/prime.svg';
import youtube from './streamings/youtube.svg';
import { t } from '../idioma';

// largo: logo em faixa estreita (Prime Video, Max), que precisa de mais altura. tmdb: como o TMDB escreve o nome dele no
// "onde assistir" (o mesmo serviço aparece com nomes diferentes: "Max", "HBO Max"; "Disney Plus", "Disney+").
// branco: logo branco, que no fundo branco (Meu perfil) fica preto.
export interface Streaming { id: string; nome: string; url: string; logo: string; largo?: boolean; branco?: boolean; tmdb: RegExp }

export const STREAMINGS: Streaming[] = [
  { id: 'netflix', nome: t('Netflix'), url: 'https://www.netflix.com/browse', logo: netflix, tmdb: /^netflix/i },
  { id: 'prime', nome: t('Prime Video'), url: 'https://www.primevideo.com/', logo: prime, largo: true, tmdb: /prime video/i },
  { id: 'hbomax', nome: t('HBO Max'), url: 'https://play.hbomax.com/', logo: hbomax, largo: true, branco: true, tmdb: /^(hbo )?max\b/i },
  { id: 'disney', nome: 'Disney+', url: 'https://www.disneyplus.com/pt-br/home', logo: disney, branco: true, tmdb: /^disney/i },
  { id: 'appletv', nome: t('Apple TV'), url: 'https://tv.apple.com/br', logo: appletv, branco: true, tmdb: /^apple tv/i },
  { id: 'globoplay', nome: t('Globoplay'), url: 'https://globoplay.globo.com/', logo: globoplay, tmdb: /^globo ?play/i },
  { id: 'paramount', nome: 'Paramount+', url: 'https://www.paramountplus.com/br/', logo: paramount, tmdb: /^paramount/i },
  { id: 'crunchyroll', nome: t('Crunchyroll'), url: 'https://www.crunchyroll.com/pt-br', logo: crunchyroll, tmdb: /^crunchyroll/i },
  { id: 'youtube', nome: 'YouTube', url: 'https://www.youtube.com/', logo: youtube, tmdb: /^youtube/i },
  { id: 'mubi', nome: t('Mubi'), url: 'https://mubi.com/pt/br', logo: mubi, branco: true, tmdb: /^mubi/i },
];

// O streaming de um nome do TMDB ("Amazon Prime Video" -> prime); null se não for um dos daqui.
export const streamingDoTmdb = (nome: string) => STREAMINGS.find((s) => s.tmdb.test(nome.trim()))?.id ?? null;
