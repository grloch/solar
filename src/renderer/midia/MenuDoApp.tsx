// O menu do app do Android dentro do menu do Solar (no celular, com o app): recarregar, a tela inicial do aparelho,
// o modo (painel da casa ou meu celular) e trocar de casa. Com o menu aqui, o botão do canto do app some; ele volta
// sozinho quando a página não tem menu (entrar, Solar fora do ar), para nunca faltar "Trocar de casa".
import { useEffect, useState } from 'react';

declare global {
  interface Window {
    SolarApp?: {
      modo?: () => string;
      falar?: (texto: string) => void;
      versao?: () => string;
      menuNaPagina?: (sim: boolean) => void;
      telaInicial?: () => boolean;
      acao?: (qual: string) => void;
    };
  }
}

// O app novo (com o menu na página); o antigo segue com o botão do canto.
export const app = () => (typeof window.SolarApp?.acao === 'function' ? window.SolarApp : null);

// A página avisa o app enquanto o menu dela existe.
export function useMenuNoApp() {
  useEffect(() => {
    const a = app();
    a?.menuNaPagina?.(true);
    return () => a?.menuNaPagina?.(false);
  }, []);
}

export interface AcaoDoApp { id: string; nome: string; icone: 'recarregar' | 'casa' | 'celular' | 'trocar'; fazer: () => void }

// As ações do app, para o menu grande (MenuGrande.tsx). Sem o app novo, nenhuma.
export function useAcoesDoApp(fechar: () => void): AcaoDoApp[] {
  const [, reler] = useState(0);
  const a = app();
  if (!a) return [];
  const painel = a.modo?.() === 'painel';
  const inicio = Boolean(a.telaInicial?.());
  const fazer = (qual: string) => () => {
    fechar();
    a.acao?.(qual);
    setTimeout(() => reler((n) => n + 1), 600); // o modo e a tela inicial mudaram
  };
  return [
    { id: 'recarregar', nome: 'Recarregar', icone: 'recarregar', fazer: fazer('recarregar') },
    ...(painel ? [{ id: 'tela-inicial', nome: inicio ? 'Deixar de ser a tela inicial' : 'Usar como tela inicial', icone: 'casa' as const, fazer: fazer('tela-inicial') }] : []),
    { id: 'modo', nome: painel ? 'Usar como meu celular' : 'Usar como painel da casa', icone: 'celular', fazer: fazer('modo') },
    { id: 'trocar-casa', nome: 'Trocar de casa', icone: 'trocar', fazer: fazer('trocar-casa') },
  ];
}
