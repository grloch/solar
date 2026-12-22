// Meu perfil: cada um vê e muda só o próprio. Nome, senha do login, Telegram, o fundo de tela, as chaves pessoais (os segredos só a
// pessoa vê: a tela só sabe se estão preenchidos) e o que as permissões deixam. Perfil e login, só o administrador muda.
import { useEffect, useRef, useState } from 'react';
import ComIndice from './Indice';
import { Carregando, Chave, Icone, Msg, Tela, Topo } from './comum';
import { LogoDoSpotify } from './casa/Casa';
import AssistenteSpotify from './midia/AssistenteSpotify';
import { ESTILOS, NOME_ESTILO, useSomEscolhido } from './midia/Visualizador';
import { emOrdem, ICONE_DA_PAGINA, PAGINAS_DO_CELULAR } from './midia/MenuGrande';
import LigarTelegram from './LigarTelegram';
import MinhasAgendas from './agenda/MinhasAgendas';
import MeusFeriados from './agenda/MeusFeriados';
import LocalDoTempo, { type Local } from './tempo/LocalDoTempo';
import { chamar, fundoDe, limparErro, NO_CELULAR, useMensagem, type Config, type Fundo, type Resposta } from './solar';

interface Campo {
  chave: string;
  rotulo: string;
  ajuda?: string;
  segredo?: boolean;
  multilinha?: boolean;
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

const FUNDOS: [Fundo, string][] = [['animado', 'Animado'], ['preto', 'Preto'], ['branco', 'Branco']];
const ONDE: ['pc' | 'celular', string, string][] = [
  ['pc', 'No computador', 'Vale neste Solar, para você.'],
  ['celular', 'No celular', 'No painel do celular (abaixo).'],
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
      <h3>Fundo de tela</h3>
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
      <h3>Menu do celular</h3>
      <p className="apagado">A ordem dos blocos do menu (☰) no celular: arraste cada um até o lugar, ou use as setas. Configurações fica sempre no fim. Uma página que você não vê some de lá sozinha.</p>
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
            <button disabled={rede || i === 0} aria-label={`${p.nome} para trás`} title="Para trás" onClick={() => mover(i, -1)}><Icone nome="voltar" /></button>
            <span className="menu-ordem-bloco">{p.id === 'm:spotify' ? <LogoDoSpotify /> : <Icone nome={ICONE_DA_PAGINA[p.id] || 'circulo'} />}<span>{p.nome}</span></span>
            <button className="menu-ordem-frente" disabled={rede || i === paginas.length - 1} aria-label={`${p.nome} para a frente`} title="Para a frente" onClick={() => mover(i, 1)}><Icone nome="voltar" /></button>
          </li>
        ))}
      </ol>
      {!rede && <div className="acoes esquerda"><button disabled={!ordem.length} onClick={() => salvar([])}>Voltar ao padrão</button></div>}
      {rede && <p className="apagado">Isso se escolhe no Solar que cuida da casa.</p>}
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
    avisar(sim ? 'Ligando...' : 'Desligando...');
    const r = await chamar('painel:ligar', sim).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    ler();
  };
  return (
    <section className="grupo" id="painel-celular">
      <h3>Painel no celular</h3>
      {!p.ligado ? (
        <>
          <p className="apagado">Desligado por um administrador. Ligado, o Solar mostra a casa num celular (na parede ou na mão), com o login de cada um e o que o perfil dele deixa; funciona com o Solar aberto neste computador e o celular no Wi-Fi de casa.</p>
          {p.admin ? <div className="acoes esquerda"><button id="painel-ligar" onClick={() => ligar(true)}>Ligar o painel no celular</button></div> : <p className="apagado">Quem liga é um administrador.</p>}
        </>
      ) : (
        <div className="painel-celular">
          {p.qr && <img src={p.qr} alt="Código QR do endereço do painel" className="qr" />}
          <div>
            {p.semFirewall && p.admin && (
              <div className="aviso">
                <p>O Windows ainda não deixa os celulares chegarem ao Solar. Clique abaixo e confirme a permissão do Windows.</p>
                <div className="acoes esquerda"><button id="painel-firewall" onClick={() => ligar(true)}>Liberar os celulares no Windows</button></div>
              </div>
            )}
            <p>No Android, o app do Solar acha a casa sozinho. Em outro celular, leia o código ou abra no navegador:</p>
            {p.enderecos.length ? <ul className="painel-enderecos">{p.enderecos.map((e) => <li key={e}><code>{e}</code></li>)}</ul> : <p className="apagado">Este computador não está em nenhuma rede agora.</p>}
            <p className="apagado">Entre com o seu usuário e a sua senha da casa. Para a parede, use um app de quiosque (como o Fully Kiosk) com esse endereço. {p.celulares ? `${p.celulares} ${p.celulares === 1 ? 'celular entrou' : 'celulares entraram'}.` : ''}</p>
            {p.admin && <div className="acoes esquerda"><button id="painel-desligar" onClick={() => ligar(false)}>Desligar (os celulares saem)</button></div>}
          </div>
        </div>
      )}
      {p.ligado && p.qrDoApp && (
        <div className="painel-celular painel-app">
          <img src={p.qrDoApp} alt="Código QR para baixar o app do Android" className="qr" />
          <div>
            <h4>O app do Android</h4>
            <p>Leia o código com a câmera do celular (no Wi-Fi de casa) e abra o arquivo baixado para instalar. Do Android 5 em diante.</p>
            <p className="apagado">Na primeira vez, o Android pede para permitir a instalação pelo navegador ("Instalar apps desconhecidos"): permita só para ele. Ou abra no celular: <code>{p.enderecoDoApp}</code></p>
          </div>
        </div>
      )}
      {p.ligado && p.admin && <PaineisDaCasa />}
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
    const t = setInterval(() => void ler(), 4000);
    return () => clearInterval(t);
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
    if (!confirm(`Tirar o painel "${p.nome}"? O celular dele volta para a tela de entrar.`)) return;
    const r = await chamar('paineis:tirar', p.id).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    ler();
  };
  const entrouAgora = codigo && !d.pendentes.some((x) => x.nome === codigo.nome);
  return (
    <div className="paineis-da-casa">
      <h4>Painéis da casa</h4>
      <p className="apagado">Para o celular na parede, que não é de ninguém: ele entra com um código, em vez de um usuário, e vê e controla o que o perfil escolhido deixa. No painel da casa, os avisos aparecem e são falados.</p>
      {d.paineis.length > 0 && (
        <ul className="paineis-lista">
          {d.paineis.map((p) => (
            <li key={p.id}>
              <span><b>{p.nome}</b> <small>{p.rotuloPerfil}{p.entrou ? '' : ' · saiu'}</small></span>
              <button onClick={() => tirar(p)}>Tirar</button>
            </li>
          ))}
        </ul>
      )}
      {codigo && (
        <div className="painel-codigo" aria-live="polite">
          {entrouAgora ? <p><b>{codigo.nome}</b> entrou.</p> : <>
            <p>No celular de <b>{codigo.nome}</b>, toque em <i>Painel da casa: entrar com código</i> e digite:</p>
            <p className="codigo">{codigo.codigo}</p>
            <p className="apagado">Vale uma vez, pelos próximos {codigo.minutos} minutos.</p>
          </>}
          <div className="acoes esquerda"><button onClick={() => setCodigo(null)}>{entrouAgora ? 'Fechar' : 'Esconder o código'}</button></div>
        </div>
      )}
      <form className="painel-novo" onSubmit={(e) => { e.preventDefault(); void gerar(); }}>
        <label>Nome do painel<input id="painel-nome" placeholder="Ex.: Sala" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Perfil<select id="painel-perfil" value={perfil} onChange={(e) => setPerfil(e.target.value)}>{d.perfis.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}</select></label>
        <button id="painel-gerar" className="primario">Gerar o código</button>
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
    avisar('O Spotify abriu no navegador. Clique em "Concordo" (Agree) lá e volte para cá.');
    const r = await chamar<Resposta>('spotify:ligar', { renovar: true }).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setReligando(false);
    if (!r.ok) return avisar(`Não ligou: ${r.mensagem}`, 'erro');
    avisar('Pronto: permissão nova dada.', 'ok');
    ler();
  };
  const desligar = async () => {
    const r = await chamar('spotify:desligar');
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar('Spotify desligado.', 'ok');
    ler();
  };
  return (
    <section className="grupo" id="meu-spotify">
      <h3>Spotify</h3>
      <p className="apagado">A sua conta do Spotify, para ver e controlar a música pelo celular da casa. Controlar pede o Spotify Premium.</p>
      <div className="vinculo-linha">
        <span className={ligado ? 'ok' : 'apagado'}>{ligado ? `Ligado${e.conta ? `: ${e.conta}` : ''}.` : e.ok ? 'Não ligado.' : e.mensagem}</span>
        {ligado ? <button onClick={desligar}>Desligar</button> : !NO_CELULAR ? <button className="primario" onClick={() => setAssistente(true)}>Ligar o meu Spotify</button> : <small className="apagado">Ligue pelo Solar do computador: um passo a passo guia tudo.</small>}
      </div>
      {ligado && e.faltaPermissao && !NO_CELULAR && (
        <div className="vinculo-linha">
          <small className="apagado">O Solar ganhou uma novidade (o play começa a última música ouvida) que pede mais uma permissão do Spotify.</small>
          <button disabled={religando} onClick={religar}>{religando ? 'Esperando o Spotify...' : 'Ligar de novo'}</button>
        </div>
      )}
      {ligado && som && (
        <>
          <div className="vinculo-linha">
            <span>
              Gráficos do som
              <small className="apagado"> No celular, com a música tocando num computador, o som vira gráficos atrás da capa e da letra (o Solar ouve o que sai nas caixas do computador da casa). Desligados, a página fica só com a capa.</small>
            </span>
            <Chave nome="Gráficos do som" ligada={som.graficosDoSom} travada={som.rede} mudar={(sim) => mudar({ graficosDoSom: sim })} />
          </div>
          {som.graficosDoSom && (
            <>
              <div className="som-estilos" role="radiogroup" aria-label="Estilo dos gráficos">
                {ESTILOS.map((v) => (
                  <button key={v} role="radio" aria-checked={som.estiloDoSom === v} className={som.estiloDoSom === v ? 'ativo' : ''} disabled={som.rede} onClick={() => mudar({ estiloDoSom: v })}>
                    <Icone nome="equalizador" />
                    {NOME_ESTILO[v]}
                  </button>
                ))}
              </div>
              <div className="vinculo-linha">
                <span>
                  Protetor de tela com a música
                  <small className="apagado"> No celular da parede, tocando num computador, o protetor fica só com os gráficos, a música e os dois próximos compromissos, sem trocar de tela.</small>
                </span>
                <Chave nome="Protetor de tela com a música" ligada={som.somNoProtetor} travada={som.rede} mudar={(sim) => mudar({ somNoProtetor: sim })} />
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

  const salvar = async () => {
    if (!String(valores.nome || '').trim()) return avisar('O nome não pode ficar em branco.', 'erro');
    avisar('Salvando...');
    const r = await chamar<Resposta>('perfil:salvar', valores).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      ler();
    }
  };
  const trocarSenha = async () => {
    if (senha.nova !== senha.repetir) return avisarSenha('A senha nova e a repetição não são iguais.', 'erro');
    avisarSenha('Trocando a senha...');
    const r = await chamar<Resposta>('perfil:senha', { atual: senha.atual, nova: senha.nova }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisarSenha(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) setSenha({ atual: '', nova: '', repetir: '' });
  };

  const secoes = useRef<HTMLDivElement>(null);
  if (!dados) return <Tela id="meu-perfil">{msg.texto ? <Msg m={msg} /> : <Carregando />}</Tela>;
  const p = dados.permissoes;
  const mudar = (chave: string, v: string) => setValores((x) => ({ ...x, [chave]: v }));
  return (
    <Tela id="meu-perfil">
      <Topo><h2>Meu perfil</h2></Topo>
      <ComIndice alvo={secoes} rotulo="Partes de Meu perfil">

      <section className="grupo">
        <h3>Quem sou</h3>
        <div className="grade">
          <label>Nome<input data-campo="nome" value={valores.nome || ''} onChange={(e) => mudar('nome', e.target.value)} disabled={dados.rede} /></label>
          <label>Perfil<input value={dados.perfil.nome} disabled /><small>{dados.perfil.descricao} Quem muda o perfil é um administrador.</small></label>
          <label>Login<input value={dados.login || 'Sem login'} disabled /><small>O login não muda; a senha, sim (abaixo).</small></label>
        </div>
      </section>

      <section className="grupo">
        <h3>Senha</h3>
        {!dados.login ? <p className="apagado">Você ainda não tem login. Um administrador cria em Moradores.</p> : (
          <>
            <div className="grade">
              <label>Senha atual<input id="senha-atual" type="password" autoComplete="current-password" value={senha.atual} onChange={(e) => setSenha({ ...senha, atual: e.target.value })} /></label>
              <label>Senha nova<input id="senha-nova" type="password" autoComplete="new-password" value={senha.nova} onChange={(e) => setSenha({ ...senha, nova: e.target.value })} /><small>Pelo menos 8 caracteres. Vale no Solar e no app da casa.</small></label>
              <label>Repita a senha nova<input id="senha-repetir" type="password" autoComplete="new-password" value={senha.repetir} onChange={(e) => setSenha({ ...senha, repetir: e.target.value })} /></label>
            </div>
            <Msg m={msgSenha} />
            <div className="acoes esquerda"><button id="trocar-senha" onClick={trocarSenha} disabled={!senha.atual || !senha.nova || !senha.repetir}>Trocar a senha</button></div>
          </>
        )}
      </section>

      {!dados.rede && (
        <section className="grupo">
          <h3>Telegram</h3>
          <div className="vinculo-linha">
            <span className={dados.telegram ? 'ok' : 'apagado'}>{dados.telegram ? 'Ligado: os avisos chegam lá e você fala com o bot.' : 'Não ligado.'}</span>
            <button onClick={() => abrirTelegram(true)}>{dados.telegram ? 'Ligar outro ou desligar' : 'Ligar o meu Telegram'}</button>
          </div>
        </section>
      )}
      {telegram && <LigarTelegram fechar={() => { abrirTelegram(false); ler(); }} mudou={ler} />}

      <MeuSpotify />
      <MeuFundo />
      {!NO_CELULAR && <PainelNoCelular />}
      {!NO_CELULAR && <MenuDoCelular admin={p.admin} />}
      <MinhasAgendas rede={dados.rede} />
      <MeusFeriados />
      <LocalDoTempo local={dados.local} rede={dados.rede} mudou={ler} />

      <section className="grupo">
        <h3>Minhas chaves</h3>
        <p className="apagado">Só você vê as senhas e os tokens daqui: o administrador só sabe se estão preenchidos. Em branco, o que já estava continua.</p>
        <div className="grade">
          {dados.campos.map((c) => {
            const preenchido = dados.preenchidos.includes(c.chave);
            const comuns = { 'data-campo': c.chave, value: valores[c.chave] || '', disabled: dados.rede, onChange: (e: { target: { value: string } }) => mudar(c.chave, e.target.value) };
            const dica = c.segredo && preenchido ? 'preenchido' : '';
            return (
              <label key={c.chave} className={c.multilinha ? 'largo' : ''}>
                {c.rotulo}
                {c.multilinha ? <textarea {...comuns} rows={2} spellCheck={false} placeholder={dica} /> : <input {...comuns} type={c.segredo ? 'password' : 'text'} placeholder={dica} autoComplete="off" spellCheck={false} />}
                {c.ajuda && <small>{c.ajuda}</small>}
              </label>
            );
          })}
        </div>
        <Msg m={msg} />
        {dados.rede ? <p className="apagado">O nome e as chaves se mudam no Solar que cuida da casa.</p> : (
          <div className="acoes esquerda"><button id="perfil-salvar" className="primario" onClick={salvar}>Salvar</button></div>
        )}
      </section>

      <section className="grupo">
        <h3>O que eu posso</h3>
        {p.admin ? <p>Como administrador, você vê e controla tudo na casa, e mexe no Solar (moradores, chaves, rotinas).</p> : (
          <>
            <p>
              Você segue o perfil <b>{dados.perfil.nome}</b>
              {p.proprias ? ', com regras próprias definidas por um administrador' : ''}
              {p.conjuntos.length ? ` e ${p.conjuntos.length === 1 ? 'o conjunto' : 'os conjuntos'} ${p.conjuntos.join(', ')}` : ''}.
              {p.ocultos ? ` ${p.ocultos} ${p.ocultos === 1 ? 'aparelho fica escondido' : 'aparelhos ficam escondidos'} para você.` : ''}
            </p>
            <Lugares titulo="Controla" lista={p.controla} vazio="Nenhum aparelho." />
            <Lugares titulo="Só vê" lista={p.ve} vazio="Nenhum aparelho." />
          </>
        )}
      </section>
      </ComIndice>
    </Tela>
  );
}
