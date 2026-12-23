// Meu perfil: cada um vê e muda só o próprio. Nome, senha do login, Telegram, o fundo de tela, as chaves pessoais (os segredos só a
// pessoa vê: a tela só sabe se estão preenchidos) e o que as permissões deixam. Perfil e login, só o administrador muda.
import { useEffect, useRef, useState } from 'react';
import ComIndice from './Indice';
import { Carregando, Chave, Icone, Msg, Tela, Topo } from './comum';
import { LogoDoSpotify } from './casa/Casa';
import AssistenteSpotify from './midia/AssistenteSpotify';
import AssistenteGmail from './gmail/AssistenteGmail';
import SenhaDeApp from './gmail/SenhaDeApp';
import { ESTILOS, NOME_ESTILO, useSomEscolhido } from './midia/Visualizador';
import { emOrdem, ICONE_DA_PAGINA, PAGINAS_DO_CELULAR } from './midia/MenuGrande';
import LigarTelegram from './LigarTelegram';
import MinhasAgendas from './agenda/MinhasAgendas';
import MeusFeriados from './agenda/MeusFeriados';
import LocalDoTempo, { type Local } from './tempo/LocalDoTempo';
import { RESUMO_MUDOU, RESUMO_PADRAO, type Quando, type ResumoEscolhido } from './hoje/BomDia';
import { chamar, fundoDe, limparErro, NO_CELULAR, useMensagem, type Config, type Fundo, type Resposta } from './solar';
import { tb } from './rico';
import { t, seguirIdioma, IDIOMA_DO_APARELHO, IDIOMAS } from './idioma';

interface Campo {
  chave: string;
  rotulo: string;
  ajuda?: string;
  segredo?: boolean;
  multilinha?: boolean;
  hora?: boolean; // HH:MM
}
interface Lugar {
  comodo: string;
  nomes: string[];
}
interface Perfil {
  rede: boolean;
  nome: string;
  login: string;
  telegram: boolean;
  local: Local | null;
  perfil: { id: string; nome: string; descricao: string };
  campos: Campo[];
  valores: Record<string, string>;
  preenchidos: string[];
  permissoes: { admin: boolean; proprias: boolean; conjuntos: string[]; controla: Lugar[]; ve: Lugar[]; ocultos: number };
}

function Lugares({ titulo, lista, vazio }: { titulo: string; lista: Lugar[]; vazio: string }) {
  return (
    <div className="perm-lista">
      <h4>{titulo}</h4>
      {!lista.length ? <p className="apagado">{vazio}</p> : (
        <ul>{lista.map((l) => <li key={l.comodo}><b>{l.comodo}</b>: {l.nomes.join(', ')}</li>)}</ul>
      )}
    </div>
  );
}

const FUNDOS: [Fundo, string][] = [['animado', t('Animado')], ['preto', t('Preto')], ['branco', t('Branco')]];
const ONDE: ['pc' | 'celular', string, string][] = [
  ['pc', t('No computador'), t('Vale neste Solar, para você.')],
  ['celular', t('No celular'), t('No painel do celular (abaixo).')],
];
// O fundo de tela de cada um: as manchas que andam, preto ou branco (o tema claro); um no computador, outro no celular.
function MeuFundo() {
  const [config, setConfig] = useState<Config | undefined>();
  const [msg, avisar] = useMensagem();
  const ler = () => chamar<{ config?: Config }>('estado').then((e) => setConfig(e.config));
  useEffect(() => void ler(), []);
  const escolher = async (onde: 'pc' | 'celular', fundo: Fundo) => {
    const r = await chamar('perfil:fundo', { onde, fundo }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar('');
    ler();
  };
  return (
    <section className="grupo" id="meu-fundo">
      <h3>{t('Fundo de tela')}</h3>
      {ONDE.map(([onde, titulo, ajuda]) => {
        const atual = fundoDe(config, onde);
        return (
          <div key={onde} className="fundo-linha">
            <div><b>{titulo}</b><small className="apagado">{ajuda}</small></div>
            <div className="linha" role="group" aria-label={titulo}>
              {FUNDOS.map(([f, nome]) => (
                <button key={f} className={`opcao ${atual === f ? 'ativo' : ''}`} aria-pressed={atual === f} data-fundo={`${onde}:${f}`} onClick={() => escolher(onde, f)}>{nome}</button>
              ))}
            </div>
          </div>
        );
      })}
      <Msg m={msg} />
    </section>
  );
}

// O resumo do dia (hoje/BomDia.tsx): de manhã, o de hoje; à noite, o de amanhã; cada um ligado ou não e com a hora.
// Vale em todos os aparelhos da pessoa (fica com ela, no Solar da casa).
function MeuResumo({ rede }: { rede: boolean }) {
  const [escolha, setEscolha] = useState<ResumoEscolhido | null>(null);
  const [horas, setHoras] = useState<ResumoEscolhido>(RESUMO_PADRAO); // a última hora de cada um, para religar com ela
  const [msg, avisar] = useMensagem();
  useEffect(() => void chamar<Resposta & { resumoDoDia?: ResumoEscolhido }>('perfil:preferencias').then((r) => {
    const e = (r.ok && r.resumoDoDia) || RESUMO_PADRAO;
    setEscolha(e);
    setHoras({ manha: e.manha || '06:00', noite: e.noite || '21:00' });
  }, () => setEscolha(RESUMO_PADRAO)), []);
  const gravar = async (nova: ResumoEscolhido) => {
    setEscolha(nova);
    const r = await chamar<Resposta & { resumoDoDia?: ResumoEscolhido }>('perfil:preferencias', { resumoDoDia: nova }).catch((e) => ({ ok: false, mensagem: limparErro(e), resumoDoDia: undefined }));
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar('');
    if (r.resumoDoDia) setEscolha(r.resumoDoDia);
    window.dispatchEvent(new Event(RESUMO_MUDOU));
  };
  const linhas: [Quando, string, string][] = [
    ['manha', t('De manhã'), t('O seu dia de hoje: o tempo, os compromissos, as tarefas e o que pede atenção.')],
    ['noite', t('À noite'), t('O seu dia de amanhã, para se preparar antes de dormir.')],
  ];
  return (
    <section className="grupo" id="meu-resumo">
      <h3>{t('Resumo do dia')}</h3>
      <p className="apagado">{t('Aparece sozinho na primeira vez que você usa o Solar depois da hora escolhida, uma vez por dia, no computador e no celular.')}</p>
      {linhas.map(([q, titulo, ajuda]) => {
        const ligado = Boolean(escolha?.[q]);
        return (
          <div key={q} className="fundo-linha">
            <div><b>{titulo}</b><small className="apagado">{ajuda}</small></div>
            <div className="linha resumo-linha">
              <input type="time" aria-label={t('Hora: {titulo}', { titulo })} value={escolha?.[q] || horas[q] || ''} disabled={!escolha || !ligado || rede}
                onChange={(e) => { const v = e.target.value; if (!/^\d{2}:\d{2}$/.test(v) || !escolha) return; setHoras({ ...horas, [q]: v }); void gravar({ ...escolha, [q]: v }); }} />
              <Chave nome={titulo} ligada={ligado} travada={!escolha || rede} mudar={(sim) => escolha && void gravar({ ...escolha, [q]: sim ? horas[q] || RESUMO_PADRAO.manha : null })} />
            </div>
          </div>
        );
      })}
      {rede && <p className="apagado">{t('Isso se faz no Solar que cuida da casa.')}</p>}
      <Msg m={msg} />
    </section>
  );
}

// O idioma de cada um, no computador e no celular: o do aparelho (sem escolha) ou um dos três. Os nomes dos idiomas
// ficam como cada um se escreve, para quem não lê o idioma atual achar o seu.
function MeuIdioma() {
  const [config, setConfig] = useState<Config | undefined>();
  const [msg, avisar] = useMensagem();
  useEffect(() => void chamar<{ config?: Config }>('estado').then((e) => setConfig(e.config)), []);
  const atual = config ? config.idioma || '' : null;
  const escolher = async (idioma: string) => {
    const r = await chamar('perfil:idioma', idioma).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) return avisar(r.mensagem, 'erro');
    seguirIdioma(idioma);
    setConfig((c) => ({ ...c, idioma }));
  };
  const opcoes: [string, string][] = [['', t('Automático ({idioma})', { idioma: IDIOMAS[IDIOMA_DO_APARELHO] })], ...(Object.entries(IDIOMAS) as [string, string][])];
  return (
    <section className="grupo" id="meu-idioma">
      <h3>{t('Idioma')}</h3>
      <div className="fundo-linha">
        <div><small className="apagado">{t('Vale no computador e no celular, para você. Automático segue o idioma do aparelho.')}</small></div>
        <div className="linha" role="group" aria-label={t('Idioma')}>
          {opcoes.map(([id, nome]) => (
            <button key={id || 'auto'} className={`opcao ${atual === id ? 'ativo' : ''}`} aria-pressed={atual === id} lang={id || undefined} data-idioma={id || 'auto'} disabled={atual === null} onClick={() => escolher(id)}>{nome}</button>
          ))}
        </div>
      </div>
      <Msg m={msg} />
    </section>
  );
}

// A ordem dos blocos do menu do celular (o ☰ de lá), escolhida aqui: arrastando o bloco até o lugar (pedido do dono,
// como o quadro das rotinas) ou pelos botões de para trás e para a frente, sempre à vista; "Voltar ao padrão" desfaz. Vale para todos os celulares da pessoa, na próxima vez que o
// menu abrir. No Solar conectado pela rede, só se vê (a escolha fica no Solar da casa).
function MenuDoCelular({ admin }: { admin: boolean }) {
  const [ordem, setOrdem] = useState<string[] | null>(null);
  const [rede, setRede] = useState(false);
  const [msg, avisar] = useMensagem();
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<number | null>(null); // onde o bloco arrastado vai entrar
  useEffect(() => {
    void chamar<Resposta & { menuCelular?: string[]; rede?: boolean }>('perfil:preferencias').then((r) => {
      if (r.ok) {
        setOrdem(r.menuCelular || []);
        setRede(Boolean(r.rede));
      }
    }, () => {});
  }, []);
  if (!ordem) return null;
  const paginas = emOrdem(PAGINAS_DO_CELULAR.filter((p) => admin || !p.soAdmin), ordem);
  const salvar = async (nova: string[]) => {
    const antes = ordem;
    setOrdem(nova);
    const r = await chamar<Resposta & { menuCelular?: string[] }>('perfil:preferencias', { menuCelular: nova }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) {
      setOrdem(antes);
      avisar(r.mensagem, 'erro');
    } else avisar('');
  };
  const mover = (i: number, passo: number) => {
    const ids = paginas.map((p) => p.id);
    const [id] = ids.splice(i, 1);
    ids.splice(i + passo, 0, id);
    void salvar(ids);
  };
  // Soltou: o bloco entra no lugar do bloco de baixo dele (e os outros andam).
  const soltar = (alvo: number) => {
    const ids = paginas.map((p) => p.id);
    const de = arrastando ? ids.indexOf(arrastando) : -1;
    setArrastando(null);
    setSobre(null);
    if (de < 0 || de === alvo) return;
    const [id] = ids.splice(de, 1);
    ids.splice(alvo, 0, id);
    void salvar(ids);
  };
  return (
    <section className="grupo" id="menu-celular">
      <h3>{t('Menu do celular')}</h3>
      <p className="apagado">{t('A ordem dos blocos do menu (☰) no celular: arraste cada um até o lugar, ou use as setas. Configurações fica sempre no fim. Uma página que você não vê some de lá sozinha.')}</p>
      <ol className="menu-ordem">
        {paginas.map((p, i) => (
          <li
            key={p.id}
            draggable={!rede}
            className={`${arrastando === p.id ? 'arrastando' : ''} ${sobre === i && arrastando !== p.id ? 'alvo' : ''}`}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); setArrastando(p.id); }}
            onDragOver={(e) => { if (!arrastando) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (sobre !== i) setSobre(i); }}
            onDrop={(e) => { e.preventDefault(); soltar(i); }}
            onDragEnd={() => { setArrastando(null); setSobre(null); }}
          >
            <button disabled={rede || i === 0} aria-label={t('{nome} para trás', { nome: p.nome })} title={t('Para trás')} onClick={() => mover(i, -1)}><Icone nome="voltar" /></button>
            <span className="menu-ordem-bloco">{p.id === 'm:spotify' ? <LogoDoSpotify /> : <Icone nome={ICONE_DA_PAGINA[p.id] || 'circulo'} />}<span>{p.nome}</span></span>
            <button className="menu-ordem-frente" disabled={rede || i === paginas.length - 1} aria-label={t('{nome} para a frente', { nome: p.nome })} title={t('Para a frente')} onClick={() => mover(i, 1)}><Icone nome="voltar" /></button>
          </li>
        ))}
      </ol>
      {!rede && <div className="acoes esquerda"><button disabled={!ordem.length} onClick={() => salvar([])}>{t('Voltar ao padrão')}</button></div>}
      {rede && <p className="apagado">{t('Isso se escolhe no Solar que cuida da casa.')}</p>}
      <Msg m={msg} />
    </section>
  );
}

interface Painel {
  pode: boolean;
  ligado: boolean;
  semFirewall?: boolean;
  admin: boolean;
  enderecos: string[];
  qr: string;
  qrDoApp?: string;
  enderecoDoApp?: string;
  celulares: number;
}
// O painel no celular: o Solar da casa serve as telas na rede de casa (ligado por padrão; um administrador pode
// desligar). Quem quiser usa o app do Android, que acha o Solar sozinho, ou abre o endereço (o código QR) no celular, e
// entra com o próprio login.
function PainelNoCelular() {
  const [p, setP] = useState<Painel | null>(null);
  const [msg, avisar] = useMensagem();
  const ler = () => chamar<Resposta & Painel>('painel:ler').then(setP, (e) => avisar(limparErro(e), 'erro'));
  useEffect(() => void ler(), []);
  if (!p?.pode) return null;
  const ligar = async (sim: boolean) => {
    avisar(sim ? t('Ligando...') : t('Desligando...'));
    const r = await chamar('painel:ligar', sim).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    ler();
  };
  return (
    <section className="grupo" id="painel-celular">
      <h3>{t('Painel no celular')}</h3>
      {!p.ligado ? (
        <>
          <p className="apagado">{t('Desligado por um administrador. Ligado, o Solar mostra a casa num celular (na parede ou na mão), com o login de cada um e o que o perfil dele deixa; funciona com o Solar aberto neste computador e o celular no Wi-Fi de casa.')}</p>
          {p.admin ? <div className="acoes esquerda"><button id="painel-ligar" onClick={() => ligar(true)}>{t('Ligar o painel no celular')}</button></div> : <p className="apagado">{t('Quem liga é um administrador.')}</p>}
        </>
      ) : (
        <div className="painel-celular">
          {p.qr && <img src={p.qr} alt={t('Código QR do endereço do painel')} className="qr" />}
          <div>
            {p.semFirewall && p.admin && (
              <div className="aviso">
                <p>{t('O Windows ainda não deixa os celulares chegarem ao Solar. Clique abaixo e confirme a permissão do Windows.')}</p>
                <div className="acoes esquerda"><button id="painel-firewall" onClick={() => ligar(true)}>{t('Liberar os celulares no Windows')}</button></div>
              </div>
            )}
            <p>{t('No Android, o app do Solar acha a casa sozinho. Em outro celular, leia o código ou abra no navegador:')}</p>
            {p.enderecos.length ? <ul className="painel-enderecos">{p.enderecos.map((e) => <li key={e}><code>{e}</code></li>)}</ul> : <p className="apagado">{t('Este computador não está em nenhuma rede agora.')}</p>}
            <p className="apagado">{t('Entre com o seu usuário e a sua senha da casa. Para a parede, use um app de quiosque (como o Fully Kiosk) com esse endereço.')}{p.celulares ? ' ' + (p.celulares === 1 ? t('1 celular entrou.') : t('{n} celulares entraram.', { n: p.celulares })) : ''}</p>
            {p.admin && <div className="acoes esquerda"><button id="painel-desligar" onClick={() => ligar(false)}>{t('Desligar (os celulares saem)')}</button></div>}
          </div>
        </div>
      )}
      {p.ligado && p.qrDoApp && (
        <div className="painel-celular painel-app">
          <img src={p.qrDoApp} alt={t('Código QR para baixar o app do Android')} className="qr" />
          <div>
            <h4>{t('O app do Android')}</h4>
            <p>{t('Leia o código com a câmera do celular (no Wi-Fi de casa) e abra o arquivo baixado para instalar. Do Android 5 em diante.')}</p>
            <p className="apagado">{tb('Na primeira vez, o Android pede para permitir a instalação pelo navegador ("Instalar apps desconhecidos"): permita só para ele. Ou abra no celular: {endereco}', { endereco: <code>{p.enderecoDoApp}</code> })}</p>
          </div>
        </div>
      )}
      {p.ligado && p.admin && <PaineisDaCasa />}
      <Msg m={msg} />
    </section>
  );
}

// Abrir o Solar quando o computador liga (minimizado; a casa liga junto). Só no Solar instalado e no computador.
function EsteComputador() {
  const [d, setD] = useState<{ pode: boolean; ligado: boolean; mexe: boolean; esconde: boolean } | null>(null);
  const [msg, avisar] = useMensagem();
  useEffect(() => void chamar<Resposta & { pode: boolean; ligado: boolean; mexe: boolean; esconde: boolean }>('inicio:ler').then(setD, () => setD(null)), []);
  if (!d) return null;
  const esconder = async (sim: boolean) => {
    const r = await chamar<Resposta & { esconde: boolean }>('janela:fechar-esconde', sim).catch((e) => ({ ok: false, mensagem: limparErro(e), esconde: d.esconde }));
    setD({ ...d, esconde: r.esconde });
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
  };
  const mudar = async (sim: boolean) => {
    const r = await chamar<Resposta & { ligado: boolean }>('inicio:mudar', sim).catch((e) => ({ ok: false, mensagem: limparErro(e), ligado: d.ligado }));
    setD({ ...d, ligado: r.ligado });
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
  };
  return (
    <section className="grupo" id="este-computador">
      <h3>{t('Este computador')}</h3>
      <div className="vinculo-linha">
        <span>
          {t('Fechar a janela deixa o Solar perto do relógio')}
          <small className="apagado">{' '}{d.esconde ? t('O X esconde a janela e a casa segue ligada; para sair, use Sair no ícone perto do relógio.') : t('O X sai do Solar e desliga a casa.')}</small>
        </span>
        <Chave nome={t('Fechar a janela deixa o Solar perto do relógio')} ligada={d.esconde} mudar={esconder} />
      </div>
      {d.pode && <div className="vinculo-linha">
        <span>
          {t('Abrir o Solar quando o computador ligar')}
          <small className="apagado">{' '}{d.mexe ? t('Ele abre minimizado e liga a casa, sem ninguém precisar clicar.') : t('Ele abre minimizado e liga a casa, sem ninguém precisar clicar. Quem muda é um administrador.')}</small>
        </span>
        <Chave nome={t('Abrir o Solar quando o computador ligar')} ligada={d.ligado} travada={!d.mexe} mudar={mudar} />
      </div>}
      <Msg m={msg} />
    </section>
  );
}

interface PainelDaCasa { id: string; nome: string; rotuloPerfil: string; entrou: boolean }
// Os painéis da casa (o celular na parede, que não é de ninguém): o administrador gera um código com o nome e o perfil,
// e o celular entra com ele, em vez de um usuário e senha. O código vale uma vez, por alguns minutos.
function PaineisDaCasa() {
  const [d, setD] = useState<{ perfis: { id: string; rotulo: string }[]; paineis: PainelDaCasa[]; pendentes: { nome: string; rotuloPerfil: string; expira: number }[] } | null>(null);
  const [nome, setNome] = useState('');
  const [perfil, setPerfil] = useState('');
  const [codigo, setCodigo] = useState<{ codigo: string; nome: string; minutos: number } | null>(null);
  const [msg, avisar] = useMensagem();
  const ler = () => chamar<Resposta & NonNullable<typeof d>>('paineis:ler').then((r) => {
    setD(r);
    setPerfil((p) => p || r.perfis.find((x) => x.id === 'morador')?.id || r.perfis[0]?.id || '');
  }, (e) => avisar(limparErro(e), 'erro'));
  useEffect(() => void ler(), []);
  // Enquanto o código está na tela, confere se o celular já entrou com ele.
  useEffect(() => {
    if (!codigo) return;
    const relogio = setInterval(() => void ler(), 4000);
    return () => clearInterval(relogio);
  }, [codigo]);
  if (!d) return null;
  const gerar = async () => {
    const r = await chamar<Resposta & { codigo: string; minutos: number }>('paineis:codigo', { nome, perfil }).catch((e) => ({ ok: false, mensagem: limparErro(e), codigo: '', minutos: 0 }));
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar('');
    setCodigo({ codigo: r.codigo, nome: nome.trim(), minutos: r.minutos });
    setNome('');
    ler();
  };
  const tirar = async (p: PainelDaCasa) => {
    if (!confirm(t('Tirar o painel "{nome}"? O celular dele volta para a tela de entrar.', { nome: p.nome }))) return;
    const r = await chamar('paineis:tirar', p.id).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    ler();
  };
  const entrouAgora = codigo && !d.pendentes.some((x) => x.nome === codigo.nome);
  return (
    <div className="paineis-da-casa">
      <h4>{t('Painéis da casa')}</h4>
      <p className="apagado">{t('Para o celular na parede, que não é de ninguém: ele entra com um código, em vez de um usuário, e vê e controla o que o perfil escolhido deixa. No painel da casa, os avisos aparecem e são falados.')}</p>
      {d.paineis.length > 0 && (
        <ul className="paineis-lista">
          {d.paineis.map((p) => (
            <li key={p.id}>
              <span><b>{p.nome}</b> <small>{p.rotuloPerfil}{p.entrou ? '' : t(' · saiu')}</small></span>
              <button onClick={() => tirar(p)}>{t('Tirar')}</button>
            </li>
          ))}
        </ul>
      )}
      {codigo && (
        <div className="painel-codigo" aria-live="polite">
          {entrouAgora ? <p>{tb('{nome} entrou.', { nome: <b>{codigo.nome}</b> })}</p> : <>
            <p>{tb('No celular de {nome}, toque em <i>Painel da casa: entrar com código</i> e digite:', { nome: <b>{codigo.nome}</b> })}</p>
            <p className="codigo">{codigo.codigo}</p>
            <p className="apagado">{t('Vale uma vez, pelos próximos {minutos} minutos.', { minutos: codigo.minutos })}</p>
          </>}
          <div className="acoes esquerda"><button onClick={() => setCodigo(null)}>{entrouAgora ? t('Fechar') : t('Esconder o código')}</button></div>
        </div>
      )}
      <form className="painel-novo" onSubmit={(e) => { e.preventDefault(); void gerar(); }}>
        <label>{t('Nome do painel')}<input id="painel-nome" placeholder={t('Ex.: Sala')} maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>{t('Perfil')}<select id="painel-perfil" value={perfil} onChange={(e) => setPerfil(e.target.value)}>{d.perfis.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}</select></label>
        <button id="painel-gerar" className="primario">{t('Gerar o código')}</button>
      </form>
      <Msg m={msg} />
    </div>
  );
}

// O Spotify de cada um (spotify.mjs): o login abre no navegador do computador e volta ao Solar sozinho. No celular,
// só mostra se está ligado e deixa desligar (o login precisa do computador).
function MeuSpotify() {
  const [e, setE] = useState<(Resposta & { semChave?: boolean; semConta?: boolean; rede?: boolean; conta?: string; faltaPermissao?: boolean }) | null>(null);
  const [religando, setReligando] = useState(false);
  const [msg, avisar] = useMensagem();
  const [assistente, setAssistente] = useState(false);
  // Os gráficos do som no Spotify do celular (quando a música toca num computador): vêm ligados, em barras.
  const { som, mudar: mudarSom } = useSomEscolhido();
  const mudar = (parte: Parameters<typeof mudarSom>[0]) => void mudarSom(parte).then((erro) => erro && avisar(erro, 'erro'));
  const ler = () => chamar<Resposta & { semChave?: boolean; semConta?: boolean; rede?: boolean; conta?: string; faltaPermissao?: boolean }>('spotify:ler').then(setE).catch(() => setE(null));
  useEffect(() => {
    ler();
  }, []);
  if (!e || e.rede) return null;
  const ligado = e.ok && !e.semConta;
  const religar = async () => {
    setReligando(true);
    avisar(t('O Spotify abriu no navegador. Clique em "Concordo" (Agree) lá e volte para cá.'));
    const r = await chamar<Resposta>('spotify:ligar', { renovar: true }).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setReligando(false);
    if (!r.ok) return avisar(t('Não ligou: {mensagem}', { mensagem: r.mensagem }), 'erro');
    avisar(t('Pronto: permissão nova dada.'), 'ok');
    ler();
  };
  const desligar = async () => {
    const r = await chamar('spotify:desligar');
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar(t('Spotify desligado.'), 'ok');
    ler();
  };
  return (
    <section className="grupo" id="meu-spotify">
      <h3>{t('Spotify')}</h3>
      <p className="apagado">{t('A sua conta do Spotify, para ver e controlar a música pelo celular da casa. Controlar pede o Spotify Premium.')}</p>
      <div className="vinculo-linha">
        <span className={ligado ? 'ok' : 'apagado'}>{ligado ? (e.conta ? t('Ligado: {conta}.', { conta: e.conta }) : t('Ligado.')) : e.ok ? t('Não ligado.') : e.mensagem}</span>
        {ligado ? <button onClick={desligar}>{t('Desligar')}</button> : !NO_CELULAR ? <button className="primario" onClick={() => setAssistente(true)}>{t('Ligar o meu Spotify')}</button> : <small className="apagado">{t('Ligue pelo Solar do computador: um passo a passo guia tudo.')}</small>}
      </div>
      {ligado && e.faltaPermissao && !NO_CELULAR && (
        <div className="vinculo-linha">
          <small className="apagado">{t('O Solar ganhou uma novidade (o play começa a última música ouvida) que pede mais uma permissão do Spotify.')}</small>
          <button disabled={religando} onClick={religar}>{religando ? t('Esperando o Spotify...') : t('Ligar de novo')}</button>
        </div>
      )}
      {ligado && som && (
        <>
          <div className="vinculo-linha">
            <span>
              {t('Gráficos do som')}
              <small className="apagado">{' '}{t('No celular, com a música tocando num computador, o som vira gráficos atrás da capa e da letra (o Solar ouve o que sai nas caixas do computador da casa). Desligados, a página fica só com a capa.')}</small>
            </span>
            <Chave nome={t('Gráficos do som')} ligada={som.graficosDoSom} travada={som.rede} mudar={(sim) => mudar({ graficosDoSom: sim })} />
          </div>
          {som.graficosDoSom && (
            <>
              <div className="som-estilos" role="radiogroup" aria-label={t('Estilo dos gráficos')}>
                {ESTILOS.map((v) => (
                  <button key={v} role="radio" aria-checked={som.estiloDoSom === v} className={som.estiloDoSom === v ? 'ativo' : ''} disabled={som.rede} onClick={() => mudar({ estiloDoSom: v })}>
                    <Icone nome="equalizador" />
                    {NOME_ESTILO[v]}
                  </button>
                ))}
              </div>
              <div className="vinculo-linha">
                <span>
                  {t('Protetor de tela com a música')}
                  <small className="apagado">{' '}{t('No celular da parede, tocando num computador, o protetor fica só com os gráficos, a música e os dois próximos compromissos, sem trocar de tela.')}</small>
                </span>
                <Chave nome={t('Protetor de tela com a música')} ligada={som.somNoProtetor} travada={som.rede} mudar={(sim) => mudar({ somNoProtetor: sim })} />
              </div>
            </>
          )}
        </>
      )}
      <Msg m={msg} />
      {assistente && <AssistenteSpotify casaTemApp={!e.semChave} fechar={() => setAssistente(false)} pronto={() => void ler()} />}
    </section>
  );
}

// O Gmail de cada um (só leitura): os não lidos na Hoje e no resumo do dia. Liga pelo passo a passo, no computador.
function MeuGmail() {
  const [e, setE] = useState<(Resposta & { semConta?: boolean; rede?: boolean; email?: string }) | null>(null);
  // O passo a passo aberto: o fácil (a senha de app) ou o outro (o app no Google Cloud, só no computador).
  const [assistente, setAssistente] = useState<'senha' | 'google' | null>(null);
  const [msg, avisar] = useMensagem();
  const ler = () => chamar<Resposta & { semConta?: boolean; rede?: boolean; email?: string }>('gmail:ler').then(setE, () => setE(null));
  useEffect(() => void ler(), []);
  if (!e || e.rede) return null;
  const ligado = e.ok && !e.semConta;
  const desligar = async () => {
    const r = await chamar('gmail:desligar').catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar(t('Gmail desligado.'), 'ok');
    ler();
  };
  return (
    <section className="grupo" id="meu-gmail">
      <h3>{t('E-mail')}</h3>
      <p className="apagado">{t('O seu Gmail, só para ler: os e-mails não lidos aparecem na página Hoje e no resumo do dia. O Solar nunca manda, apaga nem muda nada.')}</p>
      <div className="vinculo-linha">
        <span className={ligado ? 'ok' : 'apagado'}>{ligado ? (e.email ? t('Ligado: {conta}.', { conta: e.email }) : t('Ligado.')) : e.ok ? t('Não ligado.') : e.mensagem}</span>
        {ligado ? <button onClick={desligar}>{t('Desligar')}</button> : <button className="primario" onClick={() => setAssistente('senha')}>{t('Ligar o meu Gmail')}</button>}
      </div>
      <Msg m={msg} />
      {assistente === 'senha' && <SenhaDeApp fechar={() => setAssistente(null)} pronto={() => void ler()} outroJeito={NO_CELULAR ? undefined : () => setAssistente('google')} />}
      {assistente === 'google' && <AssistenteGmail fechar={() => setAssistente(null)} pronto={() => void ler()} />}
    </section>
  );
}

export type Duolingo = Resposta & { semUsuario?: boolean; usuario?: string; sequencia?: number | null; feitaHoje?: boolean; lembrete?: string; passouDaHora?: boolean; erro?: string };
// Como está o Duolingo de quem usa, relido a cada vez que o perfil é salvo (chave muda): assim se vê se o usuário serve.
function EstadoDoDuolingo({ chave }: { chave: unknown }) {
  const [d, setD] = useState<Duolingo | null>(null);
  useEffect(() => {
    void chamar<Duolingo>('duolingo:ler', { forcar: true }).then(setD, () => setD(null));
  }, [chave]);
  if (!d?.ok || d.semUsuario) return null;
  if (d.erro) return <p className="erro">{d.erro}</p>;
  const dias = d.sequencia || 0;
  return (
    <p className="ok">
      {dias === 1 ? t('Sequência de 1 dia.') : t('Sequência de {dias} dias.', { dias })}{' '}
      {d.feitaHoje ? t('A lição de hoje está feita.') : t('A lição de hoje ainda falta; o lembrete chega às {hora}, se ela continuar faltando.', { hora: d.lembrete || '20:00' })}
    </p>
  );
}

type Aviso = ReturnType<typeof useMensagem>[1];
// O botão Salvar de uma seção, com a mensagem dela.
function BotaoSalvar({ salvar, id }: { salvar: (aviso: Aviso) => Promise<void> | void; id?: string }) {
  const [msg, avisar] = useMensagem();
  return (
    <>
      <Msg m={msg} />
      <div className="acoes esquerda"><button id={id} className="primario" onClick={() => void salvar(avisar)}>{t('Salvar')}</button></div>
    </>
  );
}
// As chaves de uma seção (tokens, MAC): só você vê as senhas e os tokens; o administrador só sabe se estão preenchidos.
function Campos({ campos, dados, valores, mudar, salvar }: { campos: Campo[]; dados: Perfil; valores: Record<string, string>; mudar: (chave: string, v: string) => void; salvar: (aviso: Aviso) => Promise<void> | void }) {
  if (!campos.length) return null;
  return (
    <>
      <div className="grade">
        {campos.map((c) => {
          const preenchido = dados.preenchidos.includes(c.chave);
          const comuns = { 'data-campo': c.chave, value: valores[c.chave] || '', disabled: dados.rede, onChange: (e: { target: { value: string } }) => mudar(c.chave, e.target.value) };
          const dica = c.segredo && preenchido ? t('preenchido') : '';
          return (
            <label key={c.chave} className={c.multilinha ? 'largo' : ''}>
              {c.rotulo}
              {c.multilinha ? <textarea {...comuns} rows={2} spellCheck={false} placeholder={dica} /> : <input {...comuns} type={c.segredo ? 'password' : c.hora ? 'time' : 'text'} placeholder={dica} autoComplete="off" spellCheck={false} />}
              {c.ajuda && <small>{c.ajuda}</small>}
            </label>
          );
        })}
      </div>
      {campos.some((c) => c.segredo) && <p className="apagado pequeno">{t('Só você vê as senhas e os tokens daqui: o administrador só sabe se estão preenchidos. Em branco, o que já estava continua.')}</p>}
      {dados.rede ? <p className="apagado">{t('O nome e as chaves se mudam no Solar que cuida da casa.')}</p> : <BotaoSalvar salvar={salvar} />}
    </>
  );
}

export default function MeuPerfil() {
  const [dados, setDados] = useState<Perfil | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [senha, setSenha] = useState({ atual: '', nova: '', repetir: '' });
  const [telegram, abrirTelegram] = useState(false);
  const [msg, avisar] = useMensagem();
  const [msgSenha, avisarSenha] = useMensagem();

  const ler = () =>
    chamar<Resposta & Perfil>('perfil:ler').then(
      (r) => {
        if (!r.ok) return avisar(r.mensagem, 'erro');
        setDados(r);
        setValores({ nome: r.nome, ...r.valores });
      },
      (e) => avisar(limparErro(e), 'erro'),
    );
  useEffect(() => void ler(), []);

  // Cada seção tem o seu Salvar, que grava o nome e todas as chaves (as em branco continuam como estavam).
  const salvar = async (aviso: Aviso) => {
    if (!String(valores.nome || '').trim()) return aviso(t('O nome não pode ficar em branco.'), 'erro');
    aviso(t('Salvando...'));
    const r = await chamar<Resposta>('perfil:salvar', valores).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    aviso(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      ler();
    }
  };
  const trocarSenha = async () => {
    if (senha.nova !== senha.repetir) return avisarSenha(t('A senha nova e a repetição não são iguais.'), 'erro');
    avisarSenha(t('Trocando a senha...'));
    const r = await chamar<Resposta>('perfil:senha', { atual: senha.atual, nova: senha.nova }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisarSenha(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) setSenha({ atual: '', nova: '', repetir: '' });
  };

  const secoes = useRef<HTMLDivElement>(null);
  if (!dados) return <Tela id="meu-perfil">{msg.texto ? <Msg m={msg} /> : <Carregando />}</Tela>;
  const p = dados.permissoes;
  const mudar = (chave: string, v: string) => setValores((x) => ({ ...x, [chave]: v }));
  // As chaves de cada seção (o resto da lista, se vier alguma nova, fica em "Outras chaves").
  const NAS_SECOES = ['duolingo_usuario', 'duolingo_lembrete', 'todoist_token', 'telegram_token', 'assistente', 'tmdb_token', 'celular_mac'];
  const campo = (chave: string) => dados.campos.find((c) => c.chave === chave);
  const outras = dados.campos.filter((c) => !NAS_SECOES.includes(c.chave));
  const campos = (chaves: (Campo | undefined)[]) => <Campos campos={chaves.filter((c): c is Campo => Boolean(c))} dados={dados} valores={valores} mudar={mudar} salvar={salvar} />;
  return (
    <Tela id="meu-perfil">
      <Topo><h2>{t('Meu perfil')}</h2></Topo>
      <ComIndice alvo={secoes} rotulo={t('Partes de Meu perfil')}>

      <h2 className="indice-tema">{t('Conta')}</h2>
      <section className="grupo">
        <h3>{t('Quem sou')}</h3>
        <div className="grade">
          <label>{t('Nome')}<input data-campo="nome" value={valores.nome || ''} onChange={(e) => mudar('nome', e.target.value)} disabled={dados.rede} /></label>
          <label>{t('Perfil')}<input value={dados.perfil.nome} disabled /><small>{t('{descricao} Quem muda o perfil é um administrador.', { descricao: dados.perfil.descricao })}</small></label>
          <label>{t('Login')}<input value={dados.login || t('Sem login')} disabled /><small>{t('O login não muda; a senha, sim (abaixo).')}</small></label>
        </div>
        {!dados.rede && <BotaoSalvar salvar={salvar} id="perfil-salvar" />}
      </section>

      <section className="grupo">
        <h3>{t('Senha')}</h3>
        {!dados.login ? <p className="apagado">{t('Você ainda não tem login. Um administrador cria em Moradores.')}</p> : (
          <>
            <div className="grade">
              <label>{t('Senha atual')}<input id="senha-atual" type="password" autoComplete="current-password" value={senha.atual} onChange={(e) => setSenha({ ...senha, atual: e.target.value })} /></label>
              <label>{t('Senha nova')}<input id="senha-nova" type="password" autoComplete="new-password" value={senha.nova} onChange={(e) => setSenha({ ...senha, nova: e.target.value })} /><small>{t('Pelo menos 8 caracteres. Vale no Solar e no app da casa.')}</small></label>
              <label>{t('Repita a senha nova')}<input id="senha-repetir" type="password" autoComplete="new-password" value={senha.repetir} onChange={(e) => setSenha({ ...senha, repetir: e.target.value })} /></label>
            </div>
            <Msg m={msgSenha} />
            <div className="acoes esquerda"><button id="trocar-senha" onClick={trocarSenha} disabled={!senha.atual || !senha.nova || !senha.repetir}>{t('Trocar a senha')}</button></div>
          </>
        )}
      </section>
      <MeuIdioma />
      <MeuFundo />

      <h2 className="indice-tema">{t('Meu dia')}</h2>
      <MeuResumo rede={dados.rede} />
      <MinhasAgendas rede={dados.rede} />
      <MeusFeriados />
      <MeuGmail />
      {campo('todoist_token') && (
        <section className="grupo">
          <h3>{t('Tarefas')}</h3>
          <p className="apagado">{t('As tarefas do Todoist aparecem na página Hoje e no resumo do dia, e os lembretes chegam pelo Telegram.')}</p>
          {campos([campo('todoist_token')])}
        </section>
      )}
      {campo('duolingo_usuario') && (
        <section className="grupo">
          <h3>Duolingo</h3>
          <p className="apagado">{t('Um lembrete à noite, pelo Telegram e no celular, quando a lição do dia ainda falta, para a sequência não zerar. A página Hoje também mostra.')}</p>
          <EstadoDoDuolingo chave={dados} />
          {campos([campo('duolingo_usuario'), campo('duolingo_lembrete')])}
        </section>
      )}
      <LocalDoTempo local={dados.local} rede={dados.rede} mudou={ler} />

      {!dados.rede && <h2 className="indice-tema">{t('Avisos')}</h2>}
      {!dados.rede && (
        <section className="grupo">
          <h3>{t('Telegram')}</h3>
          <div className="vinculo-linha">
            <span className={dados.telegram ? 'ok' : 'apagado'}>{dados.telegram ? t('Ligado: os avisos chegam lá e você fala com o bot.') : t('Não ligado.')}</span>
            <button onClick={() => abrirTelegram(true)}>{dados.telegram ? t('Ligar outro ou desligar') : t('Ligar o meu Telegram')}</button>
          </div>
          {campos([campo('telegram_token'), campo('assistente')])}
        </section>
      )}
      {telegram && <LigarTelegram fechar={() => { abrirTelegram(false); ler(); }} mudou={ler} />}

      <h2 className="indice-tema">{t('Lazer')}</h2>
      <MeuSpotify />
      {campo('tmdb_token') && (
        <section className="grupo">
          <h3>{t('Séries e filmes')}</h3>
          <p className="apagado">{t('As séries que você acompanha e os filmes em cartaz, na página Lazer.')}</p>
          {campos([campo('tmdb_token')])}
        </section>
      )}

      <h2 className="indice-tema">{t('Celular e computador')}</h2>
      {campo('celular_mac') && (
        <section className="grupo">
          <h3>{t('Presença')}</h3>
          <p className="apagado">{t('Como a casa sabe que você chegou ou saiu: pelo celular na rede de casa (o MAC abaixo) ou pelo app do Solar no celular, com a presença ligada nele.')}</p>
          {campos([campo('celular_mac')])}
        </section>
      )}
      {!NO_CELULAR && <PainelNoCelular />}
      {!NO_CELULAR && <MenuDoCelular admin={p.admin} />}
      {!NO_CELULAR && <EsteComputador />}

      {outras.length > 0 && <h2 className="indice-tema">{t('Outros')}</h2>}
      {outras.length > 0 && (
        <section className="grupo">
          <h3>{t('Outras chaves')}</h3>
          {campos(outras)}
        </section>
      )}

      <h2 className="indice-tema">{t('Permissões')}</h2>
      <section className="grupo">
        <h3>{t('O que eu posso')}</h3>
        {p.admin ? <p>{t('Como administrador, você vê e controla tudo na casa, e mexe no Solar (moradores, chaves, rotinas).')}</p> : (
          <>
            <p>
              {(() => {
                const perfil = <b>{dados.perfil.nome}</b>;
                const lista = p.conjuntos.join(', ');
                const n = p.conjuntos.length;
                if (p.proprias) {
                  if (!n) return tb('Você segue o perfil {perfil}, com regras próprias definidas por um administrador.', { perfil });
                  if (n === 1) return tb('Você segue o perfil {perfil}, com regras próprias definidas por um administrador, e o conjunto {lista}.', { perfil, lista });
                  return tb('Você segue o perfil {perfil}, com regras próprias definidas por um administrador, e os conjuntos {lista}.', { perfil, lista });
                }
                if (!n) return tb('Você segue o perfil {perfil}.', { perfil });
                if (n === 1) return tb('Você segue o perfil {perfil} e o conjunto {lista}.', { perfil, lista });
                return tb('Você segue o perfil {perfil} e os conjuntos {lista}.', { perfil, lista });
              })()}
              {p.ocultos ? ' ' + (p.ocultos === 1 ? t('1 aparelho fica escondido para você.') : t('{n} aparelhos ficam escondidos para você.', { n: p.ocultos })) : ''}
            </p>
            <Lugares titulo={t('Controla')} lista={p.controla} vazio={t('Nenhum aparelho.')} />
            <Lugares titulo={t('Só vê')} lista={p.ve} vazio={t('Nenhum aparelho.')} />
          </>
        )}
      </section>
      </ComIndice>
    </Tela>
  );
}
