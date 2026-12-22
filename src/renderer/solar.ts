// A ponte com o programa (preload.cjs): pedidos (chamar) e avisos (ouvir).
import { useCallback, useEffect, useRef, useState } from 'react';
import { traduzirDados } from './idioma';

declare global {
  interface Window {
    solar: {
      plataforma: string;
      chamar: (canal: string, ...args: unknown[]) => Promise<unknown>;
      ouvir: (evento: string, fn: (dados: any) => void) => () => void;
    };
  }
}

// Quase todo canal responde { ok, mensagem } e mais o que for dele.
export interface Resposta {
  ok: boolean;
  mensagem?: string;
}
export const chamar = <T = Resposta>(canal: string, ...args: unknown[]) => (window.solar.chamar(canal, ...args) as Promise<T>).then(traduzirDados);
export const ouvir: typeof window.solar.ouvir = (evento, fn) => window.solar.ouvir(evento, (d) => fn(traduzirDados(d)));
// Aberto no celular (o painel servido pelo Solar da casa, celular.ts), e não na janela do computador.
export const NO_CELULAR = window.solar.plataforma === 'celular';

export const limparErro = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// Ouve um evento do programa enquanto a tela existir, sempre com a função mais recente.
export function useEvento<T>(evento: string, fn: (dados: T) => void) {
  const atual = useRef(fn);
  atual.current = fn;
  useEffect(() => ouvir(evento, (d) => atual.current(d)), [evento]);
}

export interface Mensagem {
  texto: string;
  tipo: string;
}
export const SEM_MENSAGEM: Mensagem = { texto: '', tipo: '' };
export type Avisar = (texto?: string, tipo?: string) => void;
export function useMensagem(): [Mensagem, Avisar] {
  const [m, guardar] = useState(SEM_MENSAGEM);
  return [m, useCallback((texto = '', tipo = '') => guardar({ texto, tipo }), [])];
}

export interface Config {
  instalado?: boolean;
  casa?: string;
  assistente?: string;
  haUrl?: string;
  destino?: { tipo: string; host?: string };
  sessao?: { moradorId?: string; painelId?: string; nome: string; perfil: string }; // painelId: o painel da casa (o celular na parede, sem morador)
  fundos?: Record<string, { pc?: Fundo; celular?: Fundo }>;
  idioma?: string; // o que quem entrou escolheu em Meu perfil ('' = o do aparelho)
}
// O fundo de tela: as manchas que andam, preto ou branco (o tema claro). Cada morador escolhe em Meu perfil.
export type Fundo = 'animado' | 'preto' | 'branco';
export const fundoDe = (c: Config | undefined, onde: 'pc' | 'celular' = window.solar.plataforma === 'celular' ? 'celular' : 'pc'): Fundo => {
  const quem = c?.sessao?.moradorId || c?.sessao?.nome || '';
  return (quem && c?.fundos?.[quem]?.[onde]) || 'animado';
};

export interface Estado {
  plataforma: string;
  versao: string;
  dev?: boolean;
  config?: Config;
}
