// A ponte com o programa (preload.cjs): pedidos (chamar) e avisos (ouvir).
import { useCallback, useEffect, useRef, useState } from 'react';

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
export const chamar = <T = Resposta>(canal: string, ...args: unknown[]) => window.solar.chamar(canal, ...args) as Promise<T>;
export const { ouvir } = window.solar;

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
  sessao?: { moradorId?: string; nome: string; perfil: string };
  licencaEstado?: { mensagem?: string; em?: string };
}
export interface Estado {
  plataforma: string;
  versao: string;
  dev?: boolean;
  config?: Config;
}
