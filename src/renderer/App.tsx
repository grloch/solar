// O Solar inteiro: a instalação (casa ainda não instalada), a entrada e o console com as telas da casa.
import MeuPerfil from './MeuPerfil';
import { NO_PC } from './mordomo/paginas';
import Previa from './mordomo/Previa';
import PaginaAgenda from './agenda/PaginaAgenda';
import PaginaTempo from './tempo/PaginaTempo';
import PaginaHoje from './hoje/PaginaHoje';
import PaginaSeries from './series/PaginaSeries';
import PaginaHistorico from './historico/PaginaHistorico';
import PaginaImpressora from './impressora/PaginaImpressora';
import PaginaRobo from './robo/PaginaRobo';
import PaginaCompras from './compras/PaginaCompras';
import { definirQuem } from './agenda/dados';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Avancado, Chaves, Docs, Sobre, Status } from './Avancado';
import Casa from './casa/Casa';
import Dispositivos from './casa/Dispositivos';
import { casa } from './casa/loja';
import { Carregando, Msg } from './comum';
import Fundo from './Fundo';
import iconeDev from './icone-dev.png';
import iconeSolar from './icone.png';
import Instalador from './Instalador';
import Integracoes from './Integracoes';
import Moradores from './Moradores';
import Perfis, { type PermAba } from './perfis/Perfis';
import Rotinas from './rotinas/Rotinas';
import { chamar, fundoDe, NO_CELULAR, useEvento, useMensagem, type Config, type Estado, type Resposta } from './solar';

// Cada morador entra com o login dele (o mesmo da central).
function Login({ nomeCasa, icone, aviso, usuario: sugerido, rede, entrou }: { rede: boolean; nomeCasa?: string; icone: string; aviso: string; usuario: string; entrou: () => void }) {
  const [usuario, setUsuario] = useState(sugerido);
  const [senha, setSenha] = useState('');
  const [msg, avisar] = useMensagem();
  useEffect(() => avisar(aviso, aviso && 'aviso'), [aviso, avisar]);
  const entrar = async () => {
    avisar('Entrando...');
    const r = await chamar('sessao:entrar', { usuario, senha });
    if (!r.ok) return avisar(r.mensagem, 'erro');
    entrou();
  };
  return (
    <main className="login-tela">
      <form className="entrar" onSubmit={(e) => { e.preventDefault(); entrar(); }}>
        <img src={icone} alt="" className="logo" />
        <h2>Entrar · {nomeCasa || 'Solar'}</h2>
        <p className="sub">Use o seu usuário e a sua senha da casa.</p>
        <label>Usuário<input id="entrar-usuario" autoComplete="username" spellCheck={false} autoFocus={!sugerido} value={usuario} onChange={(e) => setUsuario(e.target.value)} /></label>
        <label>Senha<input id="entrar-senha" type="password" autoComplete="current-password" autoFocus={Boolean(sugerido)} value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        <Msg m={msg} />
        <div className="acoes"><button className="primario">Entrar</button></div>
        {rede && <button type="button" id="outra-casa" className="link" onClick={async () => (await chamar<boolean | Resposta>('casa:esquecer')) && location.reload()}>Conectar em outra casa</button>}
      </form>
    </main>
  );
}

const ABAS: [string, string, boolean][] = [ // id, nome e se é só do administrador
  ['casa', 'Casa', false], ['dispositivos', 'Dispositivos', false], ['rotinas', 'Rotinas', true], ['moradores', 'Moradores', true],
  ['perfis', 'Perfis', true], ['integracoes', 'Integrações', true], ['status', 'Status', true], ['avancado', 'Avançado', true],
  ['perfil', 'Meu perfil', false],
];
// Avançado agrupa a central, as chaves, a licença e a documentação, num submenu na lateral.
const SUBABAS = [['avancado', 'Central da casa'], ['chaves', 'Chaves'], ['sobre', 'Licença e versão'], ['docs', 'Documentação']];
// Conectado a uma casa que outro Solar cuida, estas telas ficam lá.
const SO_NA_CASA = ['moradores', 'perfis', 'integracoes', 'status', 'chaves'];
// No celular (o painel), ficam de fora as telas de cuidar da casa: elas se fazem no computador.
const SO_NO_PC = [...SO_NA_CASA, 'avancado'];
const ehSubaba = (aba: string) => SUBABAS.some(([id]) => id === aba);

// Um item do menu lateral com submenu: o nome abre a tela (e expande o grupo, se estava fechado); a seta ao lado só
// abre e fecha o grupo, sem trocar de tela.
function Grupo({ nome, aberto, mudar, children, botao }: { nome: string; aberto: boolean; mudar: (aberto: boolean) => void; children: React.ReactNode; botao: React.ReactElement }) {
  return (
    <>
      <div className="aba-linha">
        {botao}
        <button className={`aba-seta ${aberto ? 'aberta' : ''}`} aria-expanded={aberto} aria-label={`${aberto ? 'Fechar' : 'Abrir'} ${nome}`} title={aberto ? 'Fechar' : 'Abrir'} onClick={() => mudar(!aberto)}>
          <span aria-hidden="true" />
        </button>
      </div>
      {aberto && children}
    </>
  );
}

interface Faixa {
  texto: string;
  tipo: string;
  botao?: { rotulo: string; acao: () => void };
}

// visivel: falso quando a tela de entrar está por cima (as telas guardam o que a pessoa estava fazendo).
function Console({ config, versao, icone, faixa, visivel, sair }: { config: Config; versao: string; icone: string; faixa: Faixa | null; visivel: boolean; sair: () => void }) {
  const sessao = config.sessao!;
  definirQuem(sessao.moradorId || sessao.nome); // o ajuste da agenda é de cada pessoa
  const admin = sessao.perfil === 'admin';
  // Sublinks de Casa: os só de administrador e os que pedem um aparelho (Impressora 3D só com impressora à vista).
  // Acompanha só a lista dos domínios presentes (texto), para não redesenhar a cada mudança de estado.
  const dominios = useSyncExternalStore(casa.assinar, () => [...new Set([...casa.itens.values(), ...casa.escondidos].map((i) => i.dominio).concat(casa.listas ? ['todo'] : []))].sort().join(' '));
  const sublinks = NO_PC.filter((p) => (admin || !p.soAdmin) && (!p.precisa || dominios.split(' ').includes(p.precisa)));
  // As impressoras que a pessoa vê (id do aparelho e nome): com mais de uma, cada uma vira um sublink da Impressora 3D.
  const listaImpressoras = useSyncExternalStore(casa.assinar, () =>
    JSON.stringify([...casa.itens.values(), ...casa.escondidos].filter((i) => i.dominio === 'impressora').map((i) => [i.id, i.nome]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))),
  );
  const impressoras = JSON.parse(listaImpressoras) as [string, string][];
  const [impressora, setImpressora] = useState<string | null>(null);
  const [robo, setRobo] = useState<string | null>(null); // o robô que a página abre (vindo de Dispositivos)
  const impressoraAberta = impressoras.some(([id]) => id === impressora) ? impressora : impressoras[0]?.[0] ?? null;
  const daqui = (id: string) => (NO_CELULAR ? !SO_NO_PC.includes(id) : config.destino?.tipo !== 'rede' || !SO_NA_CASA.includes(id));
  const [menu, abrirMenu] = useState(false); // no celular, o menu lateral abre por cima da tela
  const [aba, setAba] = useState('casa');
  const [volta, setVolta] = useState(0); // clicou de novo na aba aberta: a tela volta para o começo dela
  const [ultimaSubaba, setUltima] = useState('avancado');
  const [permAba, setPermAba] = useState<PermAba>('perfis');
  const [abertas, setAbertas] = useState<string[]>([]); // telas que continuam vivas depois de abertas
  const [onde, setOnde] = useState(''); // a subpágina aberta (uma rotina, um perfil), para mostrar no menu
  const sub = ehSubaba(aba);
  // Grupos do menu abertos ou fechados à mão (guardado neste computador). Sem escolha: a Casa fica aberta, e os
  // outros só enquanto a pessoa está neles.
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('menu.abertos') || '{}');
    } catch {
      return {};
    }
  });
  const expandir = (id: string, aberto: boolean) =>
    setExpandidos((e) => {
      const novo = { ...e, [id]: aberto };
      localStorage.setItem('menu.abertos', JSON.stringify(novo));
      return novo;
    });
  const padrao: Record<string, boolean> = { casa: true, perfis: aba === 'perfis', avancado: sub, impressora: aba === 'm:impressora' };
  const aberto = (id: string) => expandidos[id] ?? padrao[id] ?? false;
  const daCasa = aba === 'casa' || aba === 'dispositivos' || aba === 'm:hoje'; // a Hoje usa a casa (o que pede atenção)

  const abrir = (id: string) => {
    const nova = id === 'avancado' && !ehSubaba(aba) ? ultimaSubaba : id;
    abrirMenu(false);
    if (nova === aba) return setVolta((v) => v + 1);
    if (ehSubaba(nova)) setUltima(nova);
    setAbertas((l) => (l.includes(nova) ? l : [...l, nova]));
    setAba(nova);
  };
  useEffect(() => casa.ligar(), []);
  useEffect(() => {
    casa.ativa = visivel && daCasa;
    if (casa.ativa) casa.carregar();
  }, [aba, visivel, daCasa]);
  useEvento<{ erro?: string }>('casa:ligada', (a) => void (!a.erro && casa.ativa && casa.carregar()));

  // Rotinas e Integrações seguem vivas ao trocar de tela: uma mudança por salvar, uma conexão em andamento.
  const viva = (id: string) => aba === id || abertas.includes(id);
  const aqui = onde && <div className="aqui" aria-current="page" title={onde}>{onde}</div>;
  return (
    <div className={`console ${menu ? 'menu-aberto' : ''}`} hidden={!visivel} onKeyDown={(e) => menu && e.key === 'Escape' && abrirMenu(false)}>
      {fundoDe(config) === 'animado' && <Fundo />}
      {NO_CELULAR && (
        <header className="celular-topo">
          <button className="celular-menu" aria-label="Menu" aria-expanded={menu} onClick={() => abrirMenu(!menu)}><span /><span /><span /></button>
          <span>{config.casa || 'Solar'}</span>
        </header>
      )}
      {NO_CELULAR && menu && <div className="celular-veu" onClick={() => abrirMenu(false)} />}
      <nav className="lateral">
        <div className="marca"><img src={icone} alt="" className="logo pequeno" /><span>{config.casa || 'Solar'}</span></div>
        {ABAS.filter(([id, , so]) => (admin || !so) && daqui(id)).map(([id, nome]) => {
          const botao = <button className={`aba ${(sub ? 'avancado' : aba) === id ? 'ativa' : ''}`} data-aba={id} onClick={() => { abrir(id === 'avancado' && sub ? aba : id); if (['casa', 'perfis', 'avancado'].includes(id)) expandir(id, true); }}>{nome}</button>;
          return (
            <div key={id} className="aba-grupo">
              {id === 'casa' ? (
                // As páginas do mordomo (mordomo/paginas.ts): sublinks de Casa (id "m:<página>").
                <Grupo nome={nome} aberto={aberto('casa')} mudar={(a) => expandir('casa', a)} botao={botao}>
                  <div className="submenu">
                    {sublinks.map((p) => {
                      const link = <button data-aba={`m:${p.id}`} className={aba === `m:${p.id}` ? 'ativa' : ''} onClick={() => { abrir(`m:${p.id}`); if (p.id === 'impressora') expandir('impressora', true); }}>{p.nome}</button>;
                      return (
                        <div key={p.id} className="aba-grupo">
                          {p.id === 'impressora' && impressoras.length > 1 ? (
                            <Grupo nome={p.nome} aberto={aberto('impressora')} mudar={(a) => expandir('impressora', a)} botao={link}>
                              <div className="submenu">
                                {impressoras.map(([vigia, nomeDela]) => <button key={vigia} data-impressora={vigia} className={aba === 'm:impressora' && vigia === impressoraAberta ? 'ativa' : ''} aria-current={aba === 'm:impressora' && vigia === impressoraAberta ? 'page' : undefined} onClick={() => { setImpressora(vigia); abrir('m:impressora'); }}>{nomeDela}</button>)}
                              </div>
                            </Grupo>
                          ) : link}
                        </div>
                      );
                    })}
                  </div>
                </Grupo>
              ) : id === 'perfis' ? (
                <Grupo nome={nome} aberto={aberto('perfis')} mudar={(a) => expandir('perfis', a)} botao={botao}>
                  <div className="submenu">
                    {([['perfis', 'Perfis'], ['permissoes', 'Permissões']] as [PermAba, string][]).map(([p, n]) => (
                      <div key={p} className="aba-grupo">
                        <button data-perm-aba={p} className={aba === 'perfis' && permAba === p ? 'ativa' : ''} onClick={() => { setPermAba(p); if (aba === 'perfis') setVolta((v) => v + 1); else abrir('perfis'); }}>{n}</button>
                        {aba === 'perfis' && permAba === p && aqui && <div className="submenu">{aqui}</div>}
                      </div>
                    ))}
                  </div>
                </Grupo>
              ) : id === 'avancado' ? (
                <Grupo nome={nome} aberto={aberto('avancado')} mudar={(a) => expandir('avancado', a)} botao={botao}>
                  <div className="submenu">{SUBABAS.filter(([s]) => daqui(s)).map(([s, n]) => <button key={s} data-subaba={s} className={aba === s ? 'ativa' : ''} onClick={() => abrir(s)}>{n}</button>)}</div>
                </Grupo>
              ) : (
                <>
                  {botao}
                  {['dispositivos', 'rotinas', 'integracoes'].includes(id) && aba === id && aqui && <div className="submenu">{aqui}</div>}
                </>
              )}
            </div>
          );
        })}
        <div className="rodape"><div id="quem-sou">{sessao.nome}</div><button id="trocar-usuario" className="link" onClick={sair}>Trocar de usuário</button><div id="rodape">{config.assistente && `${config.assistente} · `}v{versao}</div></div>
      </nav>
      <section className={`conteudo ${aba === 'casa' ? 'sobre-fundo' : ''}`}>
        {faixa?.texto && <div className={`faixa ${faixa.tipo}`}>{faixa.texto}{faixa.botao && <button onClick={faixa.botao.acao}>{faixa.botao.rotulo}</button>}</div>}
        {aba === 'casa' && <Casa nome={sessao.nome} irAgenda={() => abrir('m:agenda')} irPerfil={() => abrir('perfil')} irTempo={() => abrir('m:tempo')} />}
        {aba === 'm:tempo' && <PaginaTempo />}
        {aba === 'm:series' && <PaginaSeries irPerfil={() => abrir('perfil')} />}
        {aba === 'm:hoje' && <PaginaHoje irPerfil={() => abrir('perfil')} irAgenda={() => abrir('m:agenda')} />}
        {aba === 'm:agenda' && <PaginaAgenda irPerfil={() => abrir('perfil')} />}
        {aba === 'm:historico' && admin && <PaginaHistorico />}
        {aba === 'm:compras' && <PaginaCompras />}
        {aba === 'm:impressora' && <PaginaImpressora vigia={impressoraAberta} />}
        {aba === 'm:robo' && <PaginaRobo id={robo} escolher={setRobo} />}
        {aba === 'dispositivos' && <Dispositivos volta={volta} abriu={setOnde} irImpressora={(id) => (setImpressora(id), abrir('m:impressora'))} irRobo={(id) => (setRobo(id), abrir('m:robo'))} />}
        {viva('rotinas') && <Rotinas visivel={visivel && aba === 'rotinas'} volta={volta} abriu={setOnde} irMoradores={() => abrir('moradores')} />}
        {aba === 'perfil' && <MeuPerfil />}
        {aba.startsWith('m:') && !['m:agenda', 'm:tempo', 'm:hoje', 'm:series', 'm:historico', 'm:impressora', 'm:robo', 'm:compras'].includes(aba) && <Previa id={aba.slice(2)} />}
        {aba === 'moradores' && <Moradores />}
        {aba === 'perfis' && <Perfis aba={permAba} mudarAba={setPermAba} volta={volta} abriu={setOnde} />}
        {viva('integracoes') && <Integracoes visivel={aba === 'integracoes'} abriu={setOnde} />}
        {aba === 'status' && <Status />}
        {aba === 'avancado' && <Avancado visivel={visivel} faixa={faixa?.texto || ''} />}
        {aba === 'chaves' && <Chaves />}
        {aba === 'docs' && <Docs />}
        {aba === 'sobre' && <Sobre />}
      </section>
    </div>
  );
}

export default function App() {
  const [estado, setEstado] = useState<Estado | null>(null);
  // Chega quando o acesso da casa caiu: aí só um administrador reconecta.
  const [pedido, pedirEntrada] = useState<{ usuario: string } | null>(null);
  const [faixa, setFaixa] = useState<Faixa | null>(null);
  const [entradas, setEntradas] = useState(0);
  const avisar = (texto: string, tipo = '', botao?: Faixa['botao']) => setFaixa({ texto, tipo, botao });

  const iniciar = useCallback(async () => {
    const e = await chamar<Estado>('estado');
    if (e.config?.instalado) document.title = `Solar · ${e.config.casa}`;
    setEstado(e);
    pedirEntrada(null);
  }, []);
  const iniciado = useRef(false);
  useEffect(() => {
    if (!iniciado.current) iniciar();
    iniciado.current = true;
  }, [iniciar]);

  // Mudou o próprio nome em Meu perfil: o rodapé acompanha.
  useEvento('sessao:mudou', () => void chamar<Estado>('estado').then(setEstado));
  useEvento<{ usuario?: string }>('casa:entrar', ({ usuario }) => pedirEntrada({ usuario: usuario || '' }));
  useEvento<{ estado: string; mensagem: string }>('licenca:estado', (l) => {
    if (l.estado === 'cortada' || l.estado === 'vencida') avisar(`${l.mensagem} A assistente parou; o Home Assistant segue funcionando.`, 'erro');
    else if (l.estado === 'sem_lista') avisar(l.mensagem, 'aviso');
    else avisar('');
  });
  useEvento<{ estado: string; versao: string }>('atualizacao', (a) => {
    if (a.estado === 'pronta') avisar(`Versão ${a.versao} do Solar pronta.`, 'aviso', { rotulo: 'Reiniciar e atualizar', acao: () => chamar('atualizacao:instalar') });
  });
  useEvento<{ texto?: string; para?: string }>('casa:atualizando', (a) => avisar(a.texto || `Atualizando a casa para a versão ${a.para}...`, 'aviso'));
  useEvento<{ erro?: string }>('casa:atualizada', (a) => avisar(a.erro ? `A atualização da casa falhou: ${a.erro}` : '', 'erro'));
  useEvento('casa:ligando', () => avisar('Ligando a casa...', 'aviso'));
  useEvento<{ erro?: string }>('casa:ligada', (a) => avisar(a.erro ? `A casa não ligou: ${a.erro}` : '', 'erro'));
  useEvento('casa:desligando', () => avisar('Desligando a casa...', 'aviso'));

  // O fundo de quem entrou (Meu perfil): o estilo.css troca as cores pelo data-fundo do <html>.
  const fundo = fundoDe(estado?.config);
  useEffect(() => {
    document.documentElement.dataset.fundo = fundo;
  }, [fundo]);

  if (!estado) return <><div className="barra-titulo" /><div className="tela-toda"><Carregando /></div></>;
  const icone = estado.dev ? iconeDev : iconeSolar;
  const { config } = estado;
  const entrar = !config?.sessao || pedido;
  const rede = config?.destino?.tipo === 'rede';
  return (
    <>
      {/* Faixa invisível no topo: arrasta a janela. Os botões de janela o sistema desenha por cima (no Mac, à esquerda). */}
      <div className="barra-titulo" />
      {!config?.instalado ? <Instalador estado={estado} icone={icone} pronto={iniciar} /> : (
        <>
          {entrar && <Login key={pedido?.usuario || ''} nomeCasa={config.casa} icone={icone} usuario={pedido?.usuario || ''} rede={rede} aviso={!pedido ? '' : rede ? 'O seu acesso não vale mais. Entre de novo.' : 'A casa precisa que um administrador entre de novo para reconectar.'} entrou={() => { setEntradas((n) => n + 1); iniciar(); }} />}
          {config.sessao && <Console key={`${entradas}:${config.sessao.nome}`} config={config} versao={estado.versao} icone={icone} faixa={faixa} visivel={!pedido} sair={async () => { await chamar('sessao:sair'); iniciar(); }} />}
        </>
      )}
    </>
  );
}
