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
  cortina.innerHTML = '<div><b>Procurando o Solar da casa</b><p>O painel só funciona com o Solar aberto no computador da casa e com este celular no Wi-Fi de casa.</p></div>';
  const caiu = () => {
    if (fora) return;
    fora = true;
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
        menuDoApp(Boolean(document.querySelector('.lateral')));
        if (valor?.config?.sessao) {
          abrirEventos();
          avisar('casa:recarregar', {});
        } else location.reload(); // saiu nesse meio tempo: volta para a entrada
      } catch {
        tentar();
      }
    }, 3000);

  // Os avisos só correm com alguém dentro (sem sessão, o Solar recusa).
  const abrirEventos = () => {
    if (fonte) return;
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
      r = await fetch('/api/chamar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ canal, args }) });
    } catch {
      caiu();
      throw new Error('Sem conexão com o Solar da casa.');
    }
    if (r.status === 401) {
      location.reload(); // a sessão não vale mais (saiu da casa, o painel foi desligado): volta para a entrada
      throw new Error('Entre de novo.');
    }
    const resposta = await r.json().catch(() => ({ ok: false, mensagem: 'Resposta estranha do Solar.' }));
    if (!resposta.ok) throw new Error(resposta.mensagem || 'Não deu certo.');
    if (canal === 'estado' && resposta.valor?.config?.sessao) abrirEventos();
    if ((canal === 'sessao:entrar' || canal === 'sessao:entrar-painel') && resposta.valor?.ok) abrirEventos();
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
}
