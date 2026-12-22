// As regras do painel do mordomo para voltar à Casa sozinho, no celular em modo "Painel da casa" (no "Meu celular" e
// no computador, nada disso liga). Qualquer toque ou tecla recomeça a contagem.
// - Página comum (Hoje, Compras, Dispositivos...): 30 s sem toque, volta à Casa.
// - Tempo, Agenda, Lazer e Histórico (as telas de olhar com calma): 2 min.
// - Computador: 5 min.
// - Spotify: fica enquanto toca; parado, volta 5 min depois.
// - Avatar: fica (é outra visão do painel, que dorme sozinha de madrugada).
// - Janela aberta (Dialogo) ou o menu lateral: fecham com 90 s sem toque (antes, se a página voltar).
// - Na Casa, o que foi rolado (a agenda) volta ao topo depois de 2 min.
// - O alfinete da barra de cima (fixa) segura a página até sair dela.
// - Usado como avatar (menu do app): o avatar faz o papel da Casa, e a Casa volta para ele em 30 s.
import { useEffect, useRef } from 'react';
import { chamar } from '../solar';
import { ehPainel } from './Parede';
import { usaAvatar } from './MenuDoApp';

const COMUM_MS = 30e3;
const CALMA_MS = 2 * 60e3;
const COMPUTADOR_MS = 5 * 60e3;
const SPOTIFY_PARADO_MS = 5 * 60e3;
const JANELA_MS = 90e3;
const TOPO_MS = 2 * 60e3;
const PASSO_MS = 5e3;
const SPOTIFY_LER_MS = 15e3;

const CALMA = ['m:tempo', 'm:agenda', 'm:series', 'm:historico'];

const prazoDa = (aba: string) => (aba === 'm:computador' ? COMPUTADOR_MS : CALMA.includes(aba) ? CALMA_MS : COMUM_MS);

export function useVoltaParaCasa(aba: string, irCasa: () => void, menuAberto: boolean, fecharMenu: () => void, fixa = false) {
  const toque = useRef(Date.now());
  const tocandoAte = useRef(0); // o Spotify tocava até aqui (lido a cada 15 s com a página aberta)
  const atual = useRef({ aba, irCasa, menuAberto, fecharMenu, fixa });
  atual.current = { aba, irCasa, menuAberto, fecharMenu, fixa };

  // Trocar de página também conta como toque (a contagem da nova começa agora).
  useEffect(() => {
    toque.current = Date.now();
  }, [aba]);

  useEffect(() => {
    const tocou = () => void (toque.current = Date.now());
    const opcoes = { capture: true, passive: true };
    for (const e of ['pointerdown', 'keydown', 'input', 'wheel']) window.addEventListener(e, tocou, opcoes);
    const relogio = setInterval(() => {
      if (!ehPainel() && !usaAvatar()) return; // usado como avatar, também no celular pessoal: o descanso é o avatar
      const { aba, irCasa, menuAberto, fecharMenu, fixa } = atual.current;
      if (fixa) return; // fixada pelo alfinete da barra: nada volta nem fecha sozinho
      const parado = Date.now() - toque.current;
      const janelas = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
      if (parado > JANELA_MS) janelas.forEach((j) => j.close());
      if (parado > JANELA_MS && menuAberto) fecharMenu();
      if (aba === 'm:avatar') return;
      if (aba === 'casa' && !usaAvatar()) {
        if (parado > TOPO_MS) document.querySelectorAll('.conteudo, .conteudo *').forEach((el) => { if (el.scrollTop > 0) el.scrollTop = 0; });
        return;
      }
      const prazo = aba === 'm:spotify' ? SPOTIFY_PARADO_MS : prazoDa(aba);
      const desde = aba === 'm:spotify' ? Math.max(toque.current, tocandoAte.current) : toque.current;
      if (Date.now() - desde > prazo) {
        janelas.forEach((j) => j.close());
        if (menuAberto) fecharMenu();
        irCasa();
      }
    }, PASSO_MS);
    return () => {
      clearInterval(relogio);
      for (const e of ['pointerdown', 'keydown', 'input', 'wheel']) window.removeEventListener(e, tocou, opcoes);
    };
  }, []);

  // Com o Spotify aberto, quem toca segura a página: guarda quando foi visto tocando por último.
  useEffect(() => {
    if (aba !== 'm:spotify') return;
    tocandoAte.current = Date.now(); // abriu agora: conta daqui
    let vivo = true;
    const ler = () =>
      chamar<{ ok: boolean; tocando?: boolean }>('spotify:ler')
        .then((r) => { if (vivo && r.ok && r.tocando) tocandoAte.current = Date.now(); })
        .catch(() => {});
    ler();
    const relogio = setInterval(ler, SPOTIFY_LER_MS);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, [aba]);
}
