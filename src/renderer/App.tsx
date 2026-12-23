// O Solar inteiro: a instalação (casa ainda não instalada), a entrada e o console com as telas da casa.
import MeuPerfil from './MeuPerfil';
import { DESTA_TELA } from './mordomo/paginas';
import PaginaSpotify from './midia/PaginaSpotify';
import PaginaComputador from './midia/PaginaComputador';
import PaginaBluetooth from './midia/PaginaBluetooth';
import Parede, { ehPainel } from './midia/Parede';
import Avisos from './midia/Avisos';
import { useVoltaParaCasa } from './midia/Volta';
import { saiuNoApp, useMenuNoApp, usaAvatar } from './midia/MenuDoApp';
import MenuGrande, { emOrdem, ICONE_DA_PAGINA, PAGINAS_DO_CELULAR, type BlocoDoMenu } from './midia/MenuGrande';
import Recados from './midia/Recados';
import Previa from './mordomo/Previa';
import PaginaAgenda from './agenda/PaginaAgenda';
import PaginaTempo from './tempo/PaginaTempo';
import PaginaHoje from './hoje/PaginaHoje';
import BomDia from './hoje/BomDia';
import PaginaSeries from './series/PaginaSeries';
import PaginaHistorico from './historico/PaginaHistorico';
import PaginaImpressora from './impressora/PaginaImpressora';
import PaginaRobo from './robo/PaginaRobo';
import PaginaCompras from './compras/PaginaCompras';
import { definirQuem } from './agenda/dados';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Atualizacoes, Avancado, Chaves, Docs, Sobre, Status } from './Avancado';
import Avatares from './avatar/Avatares';
import PaginaAvatar from './avatar/PaginaAvatar';
import Casa, { LogoDoSpotify } from './casa/Casa';
import Dispositivos from './casa/Dispositivos';
import { casa } from './casa/loja';
import { Carregando, Icone, Msg } from './comum';
import Fundo from './Fundo';
import iconeDev from './icone-dev.png';
import iconeSolar from './icone.png';
import Instalador from './Instalador';
import Integracoes from './Integracoes';
import Moradores from './Moradores';
import Perfis, { type PermAba } from './perfis/Perfis';
import Rotinas from './rotinas/Rotinas';
import { chamar, fundoDe, NO_CELULAR, useEvento, useMensagem, type Config, type Estado, type Resposta } from './solar';
import { t, LOCAL, IDIOMA, seguirIdioma } from './idioma';

// Cada morador entra com o login dele (o mesmo da central). No celular, o painel da casa (o da parede, que não é de
// ninguém) entra com o código que um administrador gera em Meu perfil.
function Login({ nomeCasa, icone, aviso, usuario: sugerido, rede, entrou }: { rede: boolean; nomeCasa?: string; icone: string; aviso: string; usuario: string; entrou: () => void }) {
  const [usuario, setUsuario] = useState(sugerido);
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [comCodigo, setComCodigo] = useState(false);
  const [msg, avisar] = useMensagem();
  useEffect(() => avisar(aviso, aviso && 'aviso'), [aviso, avisar]);
  // Quem saiu há menos de 12 h volta sem a senha (Trocar de usuário).
  const [lembradas, setLembradas] = useState<{ chave: string; nome: string }[]>([]);
  useEffect(() => {
    void chamar<{ chave: string; nome: string }[]>('sessao:lembradas').then((l) => setLembradas(Array.isArray(l) ? l : []), () => {});
  }, []);
  const voltar = async (chave: string) => {
    avisar(t('Entrando...'));
    const r = await chamar<Resposta>('sessao:voltar', { chave }).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }));
    if (!r.ok) {
      setLembradas((l) => l.filter((x) => x.chave !== chave));
      return avisar(r.mensagem, 'erro');
    }
    entrou();
  };
  const esquecer = async (chave: string) => {
    await chamar('sessao:esquecer-lembrada', { chave }).catch(() => {});
    setLembradas((l) => l.filter((x) => x.chave !== chave));
  };
  const entrar = async () => {
    avisar(t('Entrando...'));
    const r = comCodigo ? await chamar('sessao:entrar-painel', { codigo }) : await chamar('sessao:entrar', { usuario, senha });
    if (!r.ok) return avisar(r.mensagem, 'erro');
    entrou();
  };
  const trocar = () => {
    setComCodigo((c) => !c);
    avisar('');
  };
  return (
    <main className="login-tela">
      <form className="entrar" onSubmit={(e) => { e.preventDefault(); entrar(); }}>
        <img src={icone} alt="" className="logo" />
        <h2>{t('Entrar · {casa}', { casa: nomeCasa || t('Solar') })}</h2>
        {!comCodigo && lembradas.length > 0 && (
          <div className="entrar-lembradas">
            {lembradas.map((l) => (
              <div key={l.chave} className="entrar-lembrada">
                <button type="button" className="primario" onClick={() => void voltar(l.chave)}>{t('Entrar de novo como {nome}', { nome: l.nome })}</button>
                <button type="button" className="link" onClick={() => void esquecer(l.chave)}>{t('Esquecer')}</button>
              </div>
            ))}
            <p className="sub">{t('Sem a senha por 12 horas depois de sair.')}</p>
          </div>
        )}
        {comCodigo ? <>
          <p className="sub">{t('O código do painel da casa: um administrador gera em Meu perfil, no Solar do computador.')}</p>
          <label>{t('Código')}<input id="entrar-codigo" className="entrar-codigo" autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus placeholder="XXXX-XXXX" maxLength={12} value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} /></label>
        </> : <>
          <p className="sub">{t('Use o seu usuário e a sua senha da casa.')}</p>
          <label>{t('Usuário')}<input id="entrar-usuario" autoComplete="username" spellCheck={false} autoFocus={!sugerido} value={usuario} onChange={(e) => setUsuario(e.target.value)} /></label>
          <label>{t('Senha')}<input id="entrar-senha" type="password" autoComplete="current-password" autoFocus={Boolean(sugerido)} value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        </>}
        <Msg m={msg} />
        <div className="acoes"><button className="primario">{t('Entrar')}</button></div>
        {NO_CELULAR && <button type="button" id="entrar-trocar" className="link" onClick={trocar}>{comCodigo ? t('Entrar com usuário e senha') : t('Painel da casa: entrar com código')}</button>}
        {rede && <button type="button" id="outra-casa" className="link" onClick={async () => (await chamar<boolean | Resposta>('casa:esquecer')) && location.reload()}>{t('Conectar em outra casa')}</button>}
      </form>
    </main>
  );
}

const ABAS: [string, string, boolean][] = [ // id, nome e se é só do administrador
  ['casa', t('Casa'), false], ['dispositivos', t('Dispositivos'), false], ['perfil', t('Meu perfil'), false],
  ['avancado', t('Avançado'), true],
];
// Avançado agrupa o cuidar da casa (a central, os moradores, os perfis, as rotinas, as integrações, o status), as chaves, as prévias dos avatares, a versão e a documentação, num submenu na lateral.
const SUBABAS = [['avancado', t('Central da casa')], ['moradores', t('Moradores')], ['perfis', t('Perfis')], ['rotinas', t('Rotinas')], ['integracoes', t('Integrações')], ['status', t('Status')], ['chaves', t('Chaves')], ['avatares', t('Avatares')], ['sobre', t('Versão')], ['atualizacoes', t('Procurar atualizações')], ['docs', t('Documentação')]];
// Conectado a uma casa que outro Solar cuida, estas telas ficam lá.
const SO_NA_CASA = ['moradores', 'perfis', 'integracoes', 'status', 'chaves'];
// No celular (o painel), ficam de fora as telas de cuidar da casa: elas se fazem no computador.
const SO_NO_PC = [...SO_NA_CASA, 'avancado'];
const BARRA_MS = 6000; // usado como avatar: quanto a barra fica à vista depois dos três toques no canto
const ehSubaba = (aba: string) => SUBABAS.some(([id]) => id === aba);

// Um item do menu lateral com submenu: o nome abre a tela (e expande o grupo, se estava fechado); a seta ao lado só
// abre e fecha o grupo, sem trocar de tela.
function Grupo({ nome, aberto, mudar, children, botao }: { nome: string; aberto: boolean; mudar: (aberto: boolean) => void; children: React.ReactNode; botao: React.ReactElement }) {
  return (
    <>
      <div className="aba-linha">
        {botao}
        <button className={`aba-seta ${aberto ? 'aberta' : ''}`} aria-expanded={aberto} aria-label={`${aberto ? t('Fechar') : t('Abrir')} ${nome}`} title={aberto ? t('Fechar') : t('Abrir')} onClick={() => mudar(!aberto)}>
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
  useMenuNoApp(); // no app do Android, o menu dele fica aqui dentro (MenuDoApp)
  const sessao = config.sessao!;
  definirQuem(sessao.moradorId || sessao.nome); // o ajuste da agenda é de cada pessoa
  const admin = sessao.perfil === 'admin';
  // Sublinks de Casa: os só de administrador e os que pedem um aparelho (Impressora 3D só com impressora à vista).
  // Acompanha só a lista dos domínios presentes (texto), para não redesenhar a cada mudança de estado.
  const dominios = useSyncExternalStore(casa.assinar, () => [...new Set([...casa.itens.values(), ...casa.escondidos].map((i) => i.dominio).concat(casa.listas ? ['todo'] : []))].sort().join(' '));
  const painelDaCasa = Boolean(sessao.painelId); // o celular na parede, sem morador: as páginas de uma pessoa ficam de fora
  const sublinks = DESTA_TELA.filter((p) => (admin || !p.soAdmin) && (!p.precisa || dominios.split(' ').includes(p.precisa)) && !(painelDaCasa && p.deMorador));
  // As impressoras que a pessoa vê (id do aparelho e nome): com mais de uma, cada uma vira um sublink da Impressora 3D.
  const listaImpressoras = useSyncExternalStore(casa.assinar, () =>
    JSON.stringify([...casa.itens.values(), ...casa.escondidos].filter((i) => i.dominio === 'impressora').map((i) => [i.id, i.nome]).sort((a, b) => a[1].localeCompare(b[1], LOCAL))),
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
  const padrao: Record<string, boolean> = { casa: true, avancado: sub, impressora: aba === 'm:impressora' };
  const aberto = (id: string) => expandidos[id] ?? padrao[id] ?? false;
  const daCasa = aba === 'casa' || aba === 'dispositivos' || aba === 'm:hoje'; // a Hoje usa a casa (o que pede atenção)

  const caminho = useRef<string[]>([]); // as telas abertas antes, para o voltar do celular
  const abrir = (id: string, voltando = false) => {
    const nova = id === 'avancado' && !ehSubaba(aba) ? ultimaSubaba : id;
    abrirMenu(false);
    if (nova === aba) return setVolta((v) => v + 1);
    if (!voltando) caminho.current = [...caminho.current.filter((x) => x !== aba), aba].slice(-20);
    if (ehSubaba(nova)) setUltima(nova);
    setAbertas((l) => (l.includes(nova) ? l : [...l, nova]));
    setAba(nova);
  };
  // O voltar do Android (o app chama window.solarVoltar): fecha a janela aberta, depois o menu, depois volta à tela
  // anterior e, por fim, à Casa. Devolve false quando não há para onde voltar (aí o app decide: sai ou fica).
  const voltar = useRef<() => boolean>(() => false);
  // A home: a Casa, ou o avatar no celular usado como avatar (menu do app).
  const inicio = NO_CELULAR && usaAvatar() ? 'm:avatar' : 'casa';
  voltar.current = () => {
    const janelas = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
    const janela = janelas[janelas.length - 1]; // sem Array.at: o Chrome 87 não tem
    if (janela) return janela.close(), true;
    if (menu) return abrirMenu(false), true;
    const anterior = caminho.current.pop();
    if (anterior && anterior !== aba) return abrir(anterior, true), true;
    if (aba !== inicio) return abrir(inicio, true), true;
    return false;
  };
  useEffect(() => {
    if (!NO_CELULAR) return;
    (window as Window & { solarVoltar?: () => boolean }).solarVoltar = () => voltar.current();
  }, []);
  // No painel da casa, volta sozinho à Casa (as regras do mordomo, em midia/Volta.ts).
  // O alfinete da barra de cima segura a página aberta (só até sair dela, como no mordomo).
  const [fixa, setFixa] = useState(false);
  useEffect(() => setFixa(false), [aba]);
  useVoltaParaCasa(aba, () => ((caminho.current = []), abrir(inicio, true)), menu, () => abrirMenu(false), fixa);
  // O menu do app pede uma página ("Usar como avatar"); usado como avatar, o app já abre nele.
  const abrirAgora = useRef(abrir);
  abrirAgora.current = abrir;
  useEffect(() => {
    if (NO_CELULAR && usaAvatar()) abrirAgora.current('m:avatar');
    const pedido = (e: Event) => abrirAgora.current(String((e as CustomEvent).detail));
    window.addEventListener('solar:abrir', pedido);
    return () => window.removeEventListener('solar:abrir', pedido);
  }, []);
  useEffect(() => casa.ligar(), []);
  useEffect(() => {
    casa.ativa = visivel && daCasa;
    if (casa.ativa) casa.carregar();
  }, [aba, visivel, daCasa]);
  useEvento<{ erro?: string }>('casa:ligada', (a) => void (!a.erro && casa.ativa && casa.carregar()));

  // Rotinas e Integrações seguem vivas ao trocar de tela: uma mudança por salvar, uma conexão em andamento.
  const viva = (id: string) => aba === id || abertas.includes(id);
  // No celular: o nome da página na barra de cima e os blocos do menu grande.
  // Meu perfil é do computador: no celular, nenhuma página leva até ele (os textos dizem onde fica).
  const irPerfil = NO_CELULAR ? undefined : () => abrir('perfil');
  const nomeDaAba = (id: string) => (id.startsWith('m:') ? sublinks.find((p) => `m:${p.id}` === id)?.nome : ABAS.find(([a]) => a === id)?.[1]) || '';
  const bloco = (id: string, nome: string, abrirIsso = () => abrir(id), ativo = aba === id): BlocoDoMenu => ({
    id, nome, ativo, abrir: abrirIsso,
    icone: id === 'm:spotify' ? <LogoDoSpotify /> : ICONE_DA_PAGINA[id] || 'circulo',
  });
  // A ordem escolhida no computador (Meu perfil), relida a cada vez que o menu abre.
  const [ordem, setOrdem] = useState<string[]>([]);
  // O Spotify só entra no menu com a conta da pessoa ligada (liga-se em Meu perfil).
  const [comSpotify, setComSpotify] = useState(false);
  useEffect(() => {
    if (!NO_CELULAR || !menu) return;
    void chamar<Resposta & { menuCelular?: string[] }>('perfil:preferencias').then((r) => r.ok && setOrdem(r.menuCelular || []), () => {});
    void chamar<Resposta & { semChave?: boolean; semConta?: boolean; rede?: boolean }>('spotify:ler').then((r) => setComSpotify(Boolean(r.ok && !r.semChave && !r.semConta && !r.rede)), () => {});
  }, [menu]);
  const visiveis = new Set(['casa', ...sublinks.map((p) => `m:${p.id}`).filter((id) => id !== 'm:spotify' || comSpotify || aba === id), ...(daqui('dispositivos') ? ['dispositivos'] : [])]);
  const blocosDoMenu = !NO_CELULAR ? [] : emOrdem(PAGINAS_DO_CELULAR.filter((p) => visiveis.has(p.id)), ordem).flatMap((p) =>
    p.id === 'm:impressora' && impressoras.length > 1
      ? impressoras.map(([vigia, nomeDela]) => ({ ...bloco('m:impressora', nomeDela, () => { setImpressora(vigia); abrir('m:impressora'); }, aba === 'm:impressora' && vigia === impressoraAberta), id: `imp:${vigia}` }))
      : [bloco(p.id, p.nome)],
  );
  // Usado como avatar (menu do app): na página dele, nem a barra de cima nem o voltar. Três toques no canto de baixo, à
  // direita, mostram a barra por alguns segundos: o quarto toque é no menu, se a pessoa quiser; senão, ela some.
  const [barra, setBarra] = useState(false);
  useEffect(() => {
    if (!barra || menu) return;
    const relogio = setTimeout(() => setBarra(false), BARRA_MS);
    return () => clearTimeout(relogio);
  }, [barra, menu]);
  const soAvatar = NO_CELULAR && aba === 'm:avatar' && usaAvatar() && !menu && !barra;
  const aqui = onde && <div className="aqui" aria-current="page" title={onde}>{onde}</div>;
  return (
    <div className={`console ${menu ? 'menu-aberto' : ''} ${NO_CELULAR && aba !== inicio && !soAvatar ? 'com-voltar' : ''} ${soAvatar ? 'so-avatar' : ''}`} hidden={!visivel} onKeyDown={(e) => menu && e.key === 'Escape' && abrirMenu(false)}>
      {fundoDe(config) === 'animado' && <Fundo />}
      {/* O voltar do celular, igual ao do Spotify: a borda esquerda inteira, abaixo da barra de cima (menos na Casa). */}
      {NO_CELULAR && aba !== inicio && aba !== 'm:spotify' && !soAvatar && <button className="celular-voltar" aria-label={t('Voltar')} onClick={() => void voltar.current()}><Icone nome="voltar" /></button>}
      {NO_CELULAR && !soAvatar && (
        <header className="celular-topo">
          <button className="celular-menu" aria-label={t('Menu')} aria-expanded={menu} onClick={() => abrirMenu(!menu)}><span /><span /><span /></button>
          <Recados pagina={aba === 'casa' ? '' : nomeDaAba(aba)} />
          {aba !== 'casa' && ehPainel() && (
            <button className={`celular-fixar ${fixa ? 'ativo' : ''}`} aria-pressed={fixa} aria-label={fixa ? t('Soltar a página (volta sozinha à Casa)') : t('Fixar a página na tela')} title={fixa ? t('Fixada: não volta sozinha à Casa') : t('Fixar a página na tela')} onClick={() => setFixa(!fixa)}>
              <Icone nome="fixar" />
            </button>
          )}
        </header>
      )}
      {NO_CELULAR && menu && <div className="celular-veu" onClick={() => abrirMenu(false)} />}
      {NO_CELULAR ? (
        <nav className="lateral menu-grande" aria-label={t('Menu')} hidden={!menu}>
          {menu && <MenuGrande blocos={blocosDoMenu} fechar={() => abrirMenu(false)} sair={sair} nome={sessao.nome} versao={`${config.assistente ? `${config.assistente} · ` : ''}v${versao}`} />}
        </nav>
      ) : (
      <nav className="lateral">
        <div className="marca"><img src={icone} alt="" className="logo pequeno" /><span>{config.casa || t('Solar')}</span></div>
        {ABAS.filter(([id, , so]) => (admin || !so) && daqui(id)).map(([id, nome]) => {
          const botao = <button className={`aba ${(sub ? 'avancado' : aba) === id ? 'ativa' : ''}`} data-aba={id} onClick={() => { abrir(id === 'avancado' && sub ? aba : id); if (['casa', 'avancado'].includes(id)) expandir(id, true); }}>{nome}</button>;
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
              ) : id === 'avancado' ? (
                <Grupo nome={nome} aberto={aberto('avancado')} mudar={(a) => expandir('avancado', a)} botao={botao}>
                  <div className="submenu">
                    {SUBABAS.filter(([s]) => daqui(s)).map(([s, n]) => (
                      <div key={s} className="aba-grupo">
                        <button data-subaba={s} className={aba === s ? 'ativa' : ''} onClick={() => abrir(s)}>{n}</button>
                        {s === 'perfis' && aba === s ? (
                          <div className="submenu">
                            {([['perfis', t('Perfis')], ['permissoes', t('Permissões')]] as [PermAba, string][]).map(([p, n]) => (
                              <div key={p} className="aba-grupo">
                                <button data-perm-aba={p} className={permAba === p ? 'ativa' : ''} onClick={() => { setPermAba(p); setVolta((v) => v + 1); }}>{n}</button>
                                {permAba === p && aqui && <div className="submenu">{aqui}</div>}
                              </div>
                            ))}
                          </div>
                        ) : ['rotinas', 'integracoes'].includes(s) && aba === s && aqui && <div className="submenu">{aqui}</div>}
                      </div>
                    ))}
                  </div>
                </Grupo>
              ) : (
                <>
                  {botao}
                  {id === 'dispositivos' && aba === id && aqui && <div className="submenu">{aqui}</div>}
                </>
              )}
            </div>
          );
        })}
        <div className="rodape"><div id="quem-sou">{sessao.nome}</div><button id="trocar-usuario" className="link" onClick={sair}>{t('Trocar de usuário')}</button><div id="rodape">{config.assistente && `${config.assistente} · `}v{versao}</div></div>
      </nav>
      )}
      <section className={`conteudo ${aba === 'casa' ? 'sobre-fundo' : ''}`}>
        {faixa?.texto && <div className={`faixa ${faixa.tipo}`}>{faixa.texto}{faixa.botao && <button onClick={faixa.botao.acao}>{faixa.botao.rotulo}</button>}</div>}
        {aba === 'casa' && <Casa nome={sessao.nome} admin={admin} irSpotify={() => abrir('m:spotify')} irComputador={() => abrir('m:computador')} irAgenda={() => abrir('m:agenda')} irPerfil={irPerfil} irTempo={() => abrir('m:tempo')} irImpressora={(id) => (setImpressora(id), abrir('m:impressora'))} />}
        {aba === 'm:tempo' && <PaginaTempo />}
        {aba === 'm:series' && <PaginaSeries irPerfil={irPerfil} />}
        {aba === 'm:hoje' && <PaginaHoje irPerfil={irPerfil} irAgenda={() => abrir('m:agenda')} />}
        {aba === 'm:agenda' && <PaginaAgenda irPerfil={irPerfil} />}
        {aba === 'm:historico' && admin && <PaginaHistorico />}
        {aba === 'm:compras' && <PaginaCompras />}
        {aba === 'm:impressora' && <PaginaImpressora vigia={impressoraAberta} />}
        {aba === 'm:robo' && <PaginaRobo id={robo} escolher={setRobo} />}
        {aba === 'm:spotify' && NO_CELULAR && <PaginaSpotify irPerfil={irPerfil} voltar={() => void voltar.current()} />}
        {aba === 'm:computador' && NO_CELULAR && admin && <PaginaComputador />}
        {aba === 'm:bluetooth' && NO_CELULAR && <PaginaBluetooth admin={admin} />}
        {aba === 'm:avatar' && NO_CELULAR && <PaginaAvatar mostrarBarra={() => setBarra(true)} />}
        {aba === 'dispositivos' && <Dispositivos volta={volta} abriu={setOnde} irImpressora={(id) => (setImpressora(id), abrir('m:impressora'))} irRobo={(id) => (setRobo(id), abrir('m:robo'))} />}
        {viva('rotinas') && <Rotinas visivel={visivel && aba === 'rotinas'} volta={volta} abriu={setOnde} irMoradores={() => abrir('moradores')} />}
        {aba === 'perfil' && !NO_CELULAR && <MeuPerfil />}
        {aba.startsWith('m:') && !['m:agenda', 'm:tempo', 'm:hoje', 'm:series', 'm:historico', 'm:impressora', 'm:robo', 'm:compras', 'm:spotify', 'm:computador', 'm:bluetooth', 'm:avatar'].includes(aba) && <Previa id={aba.slice(2)} />}
        {aba === 'moradores' && <Moradores />}
        {aba === 'perfis' && <Perfis aba={permAba} mudarAba={setPermAba} volta={volta} abriu={setOnde} />}
        {viva('integracoes') && <Integracoes visivel={aba === 'integracoes'} abriu={setOnde} />}
        {aba === 'status' && <Status />}
        {aba === 'avancado' && <Avancado visivel={visivel} faixa={faixa?.texto || ''} />}
        {aba === 'chaves' && <Chaves />}
        {aba === 'docs' && <Docs />}
        {aba === 'sobre' && <Sobre />}
        {aba === 'atualizacoes' && <Atualizacoes />}
        {aba === 'avatares' && <Avatares />}
      </section>
      <BomDia nome={painelDaCasa ? undefined : sessao.nome} quem={sessao.moradorId || sessao.painelId || sessao.nome} irHoje={sublinks.some((p) => p.id === 'hoje') ? () => abrir('m:hoje') : undefined} />
      {NO_CELULAR && <Parede nome={sessao.nome} aba={aba} />}
      {NO_CELULAR && <Avisos fala={painelDaCasa || ehPainel()} />}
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
    if (e.config?.instalado) document.title = t('Solar · {casa}', { casa: e.config.casa });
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
  useEvento<{ estado: string; versao: string }>('atualizacao', (a) => {
    if (a.estado === 'pronta') avisar(t('Versão {versao} do Solar pronta.', { versao: a.versao }), 'aviso', { rotulo: t('Reiniciar e atualizar'), acao: () => chamar('atualizacao:instalar') });
  });
  useEvento<{ texto?: string; para?: string }>('casa:atualizando', (a) => avisar(a.texto || t('Atualizando a casa para a versão {para}...', { para: a.para }), 'aviso'));
  useEvento<{ erro?: string }>('casa:atualizada', (a) => avisar(a.erro ? t('A atualização da casa falhou: {erro}', { erro: a.erro }) : '', 'erro'));
  useEvento('casa:ligando', () => avisar(t('Ligando a casa...'), 'aviso'));
  useEvento<{ erro?: string }>('casa:ligada', (a) => avisar(a.erro ? t('A casa não ligou: {erro}', { erro: a.erro }) : '', 'erro'));
  useEvento('casa:desligando', () => avisar(t('Desligando a casa...'), 'aviso'));

  // O idioma de quem entrou (Meu perfil): se for outro que o desta tela, ela recarrega nele. O computador diz ao Solar
  // qual é o desta tela, para as mensagens dele saírem no mesmo (o celular manda o dele em cada pedido).
  const carregou = Boolean(estado);
  const idiomaEscolhido = estado?.config?.idioma || '';
  useEffect(() => {
    if (!carregou) return;
    window.SolarApp?.idioma?.(idiomaEscolhido); // o app do Android: o menu e as notificações dele
    seguirIdioma(idiomaEscolhido);
  }, [carregou, idiomaEscolhido]);
  useEffect(() => {
    if (!NO_CELULAR) void chamar('idioma:aparelho', IDIOMA).catch(() => {});
  }, []);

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
          {entrar && <Login key={pedido?.usuario || ''} nomeCasa={config.casa} icone={icone} usuario={pedido?.usuario || ''} rede={rede} aviso={!pedido ? '' : rede ? t('O seu acesso não vale mais. Entre de novo.') : t('A casa precisa que um administrador entre de novo para reconectar.')} entrou={() => { setEntradas((n) => n + 1); iniciar(); }} />}
          {config.sessao && <Console key={`${entradas}:${config.sessao.nome}`} config={config} versao={estado.versao} icone={icone} faixa={faixa} visivel={!pedido} sair={async () => { await chamar('sessao:sair'); saiuNoApp(); iniciar(); }} />}
        </>
      )}
    </>
  );
}
