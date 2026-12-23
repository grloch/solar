import { t, IDIOMA } from './idioma';
// No celular (o painel, servido pelo Solar da casa: src/main/painel.mjs), não há preload: esta ponte faz o mesmo papel
// do preload.cjs por HTTP. Os pedidos vão a /api/chamar e os avisos chegam por /api/eventos. Sem o Solar (fechado, ou o
// celular fora da rede de casa), uma cortina cobre a tela até ele voltar: o celular não avança sem a casa.
// Importado antes de tudo no main.tsx (o solar.ts lê window.solar ao carregar).
export {};

// Os mesmos do EVENTOS_DO_CELULAR do painel.mjs (o scripts/checar.mjs confere).
const EVENTOS = ['casa:item', 'casa:recarregar', 'casa:ligada', 'casa:ligando', 'casa:desligando', 'sessao:mudou', 'computador:espectro', 'aviso:novo', 'aviso:fim'];

// No app do Android: diz se o menu do app está dentro do da página (sem ele, o botão do canto aparece).
const menuDoApp = (sim: boolean) => {
  const a = (window as { SolarApp?: { menuNaPagina?: (s: boolean) => void } }).SolarApp;
  try {
    a?.menuNaPagina?.(sim);
  } catch {}
};

if (!('solar' in window)) {
  const ouvintes = new Map<string, Set<(dados: unknown) => void>>();
  const avisar = (evento: string, dados: unknown) => ouvintes.get(evento)?.forEach((fn) => fn(dados));
  let fonte: EventSource | null = null;
  let fora = false;

  // A cortina: fora do React, por cima de tudo, enquanto o Solar não responde.
  const cortina = document.createElement('div');
  cortina.className = 'cortina-celular';
  cortina.setAttribute('role', 'alert');
  cortina.innerHTML = t('<div><b>Procurando o Solar da casa</b><p>O painel só funciona com o Solar aberto no computador da casa e com este celular no Wi-Fi de casa.</p></div>');
  // O app do Android mostra a tela dele de "sem conexão" (com o dia guardado e os botões) por cima da cortina.
  const app = () => (window as { SolarApp?: { foraDeCasa?: (s: boolean) => void; guardarDia?: (json: string) => void } }).SolarApp;
  const caiu = () => {
    if (fora) return;
    fora = true;
    app()?.foraDeCasa?.(true);
    document.body.append(cortina);
    menuDoApp(false); // a cortina cobre o menu: o botão do app volta
    fonte?.close();
    fonte = null;
    tentar();
  };
  // Volta a procurar a cada 3 s; quando acha, tira a cortina e a tela recarrega o que mudou.
  const tentar = () =>
    setTimeout(async () => {
      try {
        const r = await fetch('/api/chamar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ canal: 'estado' }) });
        if (!r.ok) throw new Error();
        const { valor } = await r.json();
        fora = false;
        cortina.remove();
        app()?.foraDeCasa?.(false);
        menuDoApp(Boolean(document.querySelector('.lateral')));
        if (valor?.config?.sessao) {
          abrirEventos();
          avisar('casa:recarregar', {});
        } else location.reload(); // saiu nesse meio tempo: volta para a entrada
      } catch {
        tentar();
      }
    }, 3000);

  // O dia de quem está dentro, guardado no app para ver fora de casa: ao entrar e a cada 30 min (só no app, só um morador).
  let guardando = 0;
  const guardarDia = () => {
    if (!app()?.guardarDia || fora) return;
    void fetch('/api/chamar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ canal: 'resumo:texto', idioma: IDIOMA }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => r?.ok && r.valor?.ok && !r.valor.nada && app()?.guardarDia?.(JSON.stringify(r.valor)))
      .catch(() => {});
  };
  // Os avisos só correm com alguém dentro (sem sessão, o Solar recusa).
  const abrirEventos = () => {
    if (fonte) return;
    if (!guardando) {
      guardando = window.setInterval(guardarDia, 30 * 60e3);
      window.setTimeout(guardarDia, 5000);
    }
    fonte = new EventSource('/api/eventos');
    for (const e of EVENTOS) fonte.addEventListener(e, (m) => avisar(e, JSON.parse((m as MessageEvent).data || '{}')));
    fonte.onerror = () => {
      if (fonte?.readyState === EventSource.CLOSED) {
        fonte = null;
        // Fechou de vez: ou o Solar sumiu, ou esta sessão não vale mais.
        fetch('/api/chamar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ canal: 'estado' }) })
          .then((r) => r.json())
          .then(({ valor }) => (valor?.config?.sessao ? abrirEventos() : location.reload()))
          .catch(caiu);
      } else caiu(); // o navegador ia tentar de novo sozinho; a cortina avisa e a procura é a nossa
    };
  };

  async function chamar(canal: string, ...args: unknown[]) {
    if (canal === 'abrir:externo') {
      window.open(String(args[0]), '_blank', 'noopener');
      return;
    }
    let r: Response;
    try {
      r = await fetch('/api/chamar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ canal, args, idioma: IDIOMA }) });
    } catch {
      caiu();
      throw new Error(t('Sem conexão com o Solar da casa.'));
    }
    if (r.status === 401) {
      location.reload(); // a sessão não vale mais (saiu da casa, o painel foi desligado): volta para a entrada
      throw new Error(t('Entre de novo.'));
    }
    const resposta = await r.json().catch(() => ({ ok: false, mensagem: t('Resposta estranha do Solar.') }));
    if (!resposta.ok) throw new Error(resposta.mensagem || t('Não deu certo.'));
    if (canal === 'estado' && resposta.valor?.config?.sessao) abrirEventos();
    if ((canal === 'sessao:entrar' || canal === 'sessao:entrar-painel' || canal === 'sessao:voltar') && resposta.valor?.ok) abrirEventos();
    if (canal === 'sessao:sair') {
      fonte?.close();
      fonte = null;
    }
    return resposta.valor;
  }

  Object.defineProperty(window, 'solar', {
    value: {
      plataforma: 'celular',
      chamar,
      ouvir: (evento: string, fn: (dados: unknown) => void) => {
        if (!ouvintes.has(evento)) ouvintes.set(evento, new Set());
        ouvintes.get(evento)!.add(fn);
        return () => void ouvintes.get(evento)?.delete(fn);
      },
    },
  });
  document.documentElement.dataset.plataforma = 'celular';
  recarregarSozinho();
}

// O celular fica dias com a página aberta: quando o Solar atualiza, as telas novas chegam sozinhas (como no mordomo). A
// cada minuto, confere os scripts do index.html servido com os desta página (o Vite dá nomes novos a cada versão); mudou,
// recarrega. O painel da casa também recarrega uma vez por dia, às 4h (o WebView acumula memória). Nunca com alguém
// usando (1 min sem toque nem tecla, sem campo em edição nem janela aberta) e nunca com o Solar fora do ar (a página
// nova não viria; a cortina já cuida disso).
function recarregarSozinho() {
  const MINUTO = 60e3;
  const abertaEm = Date.now();
  let mexeu = Date.now();
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) document.addEventListener(e, () => (mexeu = Date.now()), { capture: true, passive: true });
  const scripts = (fonte: string) => (fonte.match(/<script\b[^>]*\ssrc="[^"]+"/g) || []).map((s) => s.replace(/^.*\ssrc="/, '').replace(/"$/, '')).join(' ');
  const desta = Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src') || '').join(' ');
  const painel = () => {
    try {
      return (window as { SolarApp?: { modo?: () => string } }).SolarApp?.modo?.() === 'painel';
    } catch {
      return false;
    }
  };
  const ocupado = () => {
    const a = document.activeElement;
    return Date.now() - mexeu < MINUTO || Boolean(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || Boolean(document.querySelector('dialog[open]'));
  };
  setInterval(async () => {
    if (ocupado()) return;
    let servida = '';
    try {
      const r = await fetch('./index.html', { cache: 'no-store' });
      if (!r.ok) return;
      servida = scripts(await r.text());
    } catch {
      return; // Solar fora do ar: tenta no próximo minuto
    }
    const d = new Date();
    if ((servida && servida !== desta) || (painel() && d.getHours() === 4 && Date.now() - abertaEm > 60 * MINUTO)) location.reload();
  }, MINUTO);
}
