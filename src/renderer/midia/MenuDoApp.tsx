// O menu do app do Android dentro do menu do Solar (no celular, com o app): recarregar, a tela inicial do aparelho,
// o modo (painel da casa ou meu celular) e trocar de casa. Com o menu aqui, o botão do canto do app some; ele volta
// sozinho quando a página não tem menu (entrar, Solar fora do ar), para nunca faltar "Trocar de casa".
import { useEffect, useState } from 'react';
import { chamar } from '../solar';

declare global {
  interface Window {
    SolarApp?: {
      modo?: () => string;
      falar?: (texto: string) => void;
      versao?: () => string;
      menuNaPagina?: (sim: boolean) => void;
      telaInicial?: () => boolean;
      acao?: (qual: string) => void;
      sessao?: (entrou: boolean) => void;
      avisos?: () => boolean;
      presenca?: () => boolean;
      notificacoes?: () => boolean;
      bateria?: () => boolean;
    };
  }
}

// "Usar como avatar": este aparelho fica no avatar (abre nele e, no painel da casa, volta para ele em vez da Casa).
// Guardado no próprio aparelho, como as outras opções do app.
const AVATAR = 'app.avatar';
export const usaAvatar = () => localStorage.getItem(AVATAR) === '1';

// O app novo (com o menu na página); o antigo segue com o botão do canto.
export const app = () => (typeof window.SolarApp?.acao === 'function' ? window.SolarApp : null);

// A página avisa o app enquanto o menu dela existe, e que alguém entrou: no celular pessoal, o app passa a ouvir os
// avisos da casa com ele fechado (o Vigia, no Android).
export function useMenuNoApp() {
  useEffect(() => {
    const a = app();
    a?.menuNaPagina?.(true);
    a?.sessao?.(true);
    return () => a?.menuNaPagina?.(false);
  }, []);
}
// Saiu: o app para de ouvir os avisos.
export const saiuNoApp = () => app()?.sessao?.(false);

export interface AcaoDoApp { id: string; nome: string; icone: 'recarregar' | 'casa' | 'celular' | 'trocar' | 'sino' | 'pessoa' | 'bateria' | 'olhos'; fazer: () => void }

// As ações do app, para o menu grande (MenuGrande.tsx). Sem o app novo, nenhuma.
export function useAcoesDoApp(fechar: () => void): AcaoDoApp[] {
  const [, reler] = useState(0);
  const a = app();
  if (!a) return [];
  const painel = a.modo?.() === 'painel';
  const inicio = Boolean(a.telaInicial?.());
  const fazer = (qual: string) => () => {
    fechar();
    // Lido antes: o app troca a opção um instante depois (na linha da tela dele).
    const contava = qual === 'presenca' && Boolean(a.presenca?.());
    a.acao?.(qual);
    // Deixou de contar a presença pelo app: o Solar tira o rastreador (ligar de novo volta na próxima conexão).
    if (contava) void chamar('presenca:app', false).catch(() => {});
    setTimeout(() => reler((n) => n + 1), 600); // o modo e a tela inicial mudaram
  };
  const avatar = () => {
    fechar();
    const sim = !usaAvatar();
    localStorage.setItem(AVATAR, sim ? '1' : '0');
    window.dispatchEvent(new CustomEvent('solar:abrir', { detail: sim ? 'm:avatar' : 'casa' }));
    reler((n) => n + 1);
  };
  const avisos = typeof a.avisos === 'function' && a.avisos();
  const bloqueados = avisos && typeof a.notificacoes === 'function' && !a.notificacoes();
  const nomeDosAvisos = bloqueados ? 'Avisos com o app fechado: o Android bloqueou (tocar para liberar)' : avisos ? 'Avisos com o app fechado: ligados' : 'Avisos com o app fechado: desligados';
  // A economia de bateria do Android atrasa os avisos com o celular dormindo: a opção some quando o app está livre dela.
  const bateria = typeof a.bateria === 'function' && !a.bateria() && (avisos || Boolean(a.presenca?.()));
  return [
    { id: 'recarregar', nome: 'Recarregar', icone: 'recarregar', fazer: fazer('recarregar') },
    ...(painel ? [{ id: 'tela-inicial', nome: inicio ? 'Deixar de ser a tela inicial' : 'Usar como tela inicial', icone: 'casa' as const, fazer: fazer('tela-inicial') }] : []),
    // No celular pessoal: os avisos como notificação com o app fechado e a presença pela conexão com o Solar.
    ...(!painel && typeof a.avisos === 'function' ? [
      { id: 'avisos', nome: nomeDosAvisos, icone: 'sino' as const, fazer: fazer('avisos') },
      { id: 'presenca', nome: a.presenca?.() ? 'Contar que estou em casa: ligado' : 'Contar que estou em casa: desligado', icone: 'pessoa' as const, fazer: fazer('presenca') },
      ...(bateria ? [{ id: 'bateria', nome: 'Deixar o app ligado com o celular dormindo', icone: 'bateria' as const, fazer: fazer('bateria') }] : []),
    ] : []),
    { id: 'avatar', nome: usaAvatar() ? 'Deixar de usar como avatar' : 'Usar como avatar', icone: 'olhos', fazer: avatar },
    { id: 'modo', nome: painel ? 'Usar como meu celular' : 'Usar como painel da casa', icone: 'celular', fazer: fazer('modo') },
    { id: 'trocar-casa', nome: 'Trocar de casa', icone: 'trocar', fazer: fazer('trocar-casa') },
  ];
}
