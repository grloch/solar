// A instalação, um passo por vez: chave, onde, casa, serviços e instalar.
import { useEffect, useRef, useState } from 'react';
import { CamposEnv, ColarEnv, useCamposEnv } from './CamposEnv';
import { Carregando, Msg } from './comum';
import { SEM_MENSAGEM, chamar, limparErro, useEvento, useMensagem, type Estado, type Mensagem, type Resposta } from './solar';

const PASSOS = [['rede', 'Rede'], ['licenca', 'Chave'], ['destino', 'Onde'], ['casa', 'Casa'], ['chaves', 'Serviços'], ['instalar', 'Instalar']];
const DICA_LOCAL: Record<string, string> = {
  win32: 'Windows: roda no Ubuntu do WSL (o Solar ajuda a instalar).',
  darwin: 'Mac: precisa do Docker Desktop ou do Colima.',
  linux: 'Linux: usa o Docker do sistema.',
};

// Etapas em linguagem de gente; o peso diz quanto cada uma vale na barra geral.
const ETAPAS = [
  { id: 'licenca', nome: 'Conferindo a chave da casa', peso: 2 },
  { id: 'preparar', nome: 'Preparando a casa', peso: 3 },
  { id: 'baixar', nome: 'Baixando a central da casa', det: 'O maior passo: cerca de 1 GB na primeira vez.', peso: 60 },
  { id: 'ligar', nome: 'Ligando a casa', peso: 5 },
  { id: 'esperar', nome: 'Esperando a central acordar', det: 'Na primeira vez ela se prepara por 1 a 3 minutos.', peso: 20 },
  { id: 'configurar', nome: 'Configurando a casa e os moradores', peso: 10 },
];
interface Etapa {
  estado?: string;
  desde?: number;
  fracao?: number;
  total?: number;
  baixado?: number;
}
type Progresso = Record<string, Etapa>;
const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2).replace('.', ',')} GB` : `${Math.round(b / 1e6)} MB`);
// Barra geral: etapas feitas inteiras, a do download pela fração, esperar pelo tempo, as outras pela metade.
function porcentagem(progresso: Progresso) {
  const total = ETAPAS.reduce((s, e) => s + e.peso, 0);
  const feito = ETAPAS.reduce((s, e) => {
    const p = progresso[e.id] || {};
    if (p.estado === 'feito') return s + e.peso;
    if (p.estado !== 'andando') return s;
    const f = e.id === 'baixar' ? p.fracao || 0 : e.id === 'esperar' ? Math.min(0.95, 1 - Math.exp(-(Date.now() - (p.desde || 0)) / 60000)) : 0.5;
    return s + e.peso * f;
  }, 0);
  return Math.round((feito / total) * 100);
}
function Etapas({ progresso }: { progresso: Progresso }) {
  const pct = porcentagem(progresso);
  const atual = ETAPAS.find((e) => progresso[e.id]?.estado === 'andando');
  return (
    <>
      <div className="progresso"><div style={{ width: `${pct}%` }} /></div>
      <p className="progresso-texto">{pct >= 100 ? 'Pronto.' : `${pct}%${atual ? ` · ${atual.nome}` : ''}`}</p>
      <ol className="etapas">
        {ETAPAS.map((e) => {
          const p = progresso[e.id] || {};
          let det = p.estado === 'feito' || p.estado === 'erro' ? '' : e.det;
          if (e.id === 'baixar' && p.estado === 'andando' && p.total) det = `${mb(p.baixado || 0)} de ${mb(p.total)} até agora`;
          return <li key={e.id} className={p.estado || ''}><span className="bola" /><span><span className="nome">{e.nome}</span>{det && <span className="det">{det}</span>}</span></li>;
        })}
      </ol>
    </>
  );
}

// Texto que cresce e fica rolado no fim.
export function Registro({ texto }: { texto: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [texto]); // com chaves: o scrollTo novo devolve uma Promise
  return <pre className="registro" ref={ref}>{texto}</pre>;
}

// Passo 0: já existe um Solar na rede? Então este computador só se conecta a ele: sem chave e sem instalar.
interface CasaNaRede {
  id: string;
  casa: string;
  urls: string[];
}
function NaRede({ pronto, instalar }: { pronto: () => void; instalar: () => void }) {
  const [casas, setCasas] = useState<CasaNaRede[] | null>(null);
  const [endereco, setEndereco] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, avisar] = useMensagem();
  const procurar = async () => {
    setCasas(null);
    avisar();
    const achadas = await chamar<CasaNaRede[]>('rede:procurar').catch((e) => {
      avisar(limparErro(e), 'erro');
      return [];
    });
    setCasas(achadas);
  };
  useEffect(() => void procurar(), []);
  const conectar = async (onde: string) => {
    setOcupado(true);
    avisar('Conectando...');
    const r = await chamar('rede:conectar', onde).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    setOcupado(false);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    pronto();
  };
  const achou = Boolean(casas?.length);
  const onde = (c: CasaNaRede) => new URL(c.urls[0]).hostname;
  return (
    <section className="passo" data-passo="rede">
      <h2>{!casas ? 'Procurando um Solar na sua rede' : achou ? 'A sua rede já tem um Solar' : 'Nenhum Solar na sua rede'}</h2>
      <p>{!casas ? 'Se outro computador ou um Raspberry já cuida da casa, este aqui só se conecta a ele.' : achou ? 'Não precisa instalar de novo, nem de chave: conecte e entre com o seu usuário de morador.' : 'Dá para instalar uma casa nova neste computador ou num aparelho da rede. Para isso, você precisa da chave da casa.'}</p>
      {!casas && <Carregando />}
      {casas?.map((c) => (
        <div key={c.id} className="cartao-casa" data-casa={c.id}>
          <span><b>{c.casa}</b><small>{onde(c) === 'localhost' ? 'Neste computador' : onde(c)}</small></span>
          <button className="primario" disabled={ocupado} onClick={() => conectar(c.urls[0])}>Conectar</button>
        </div>
      ))}
      {casas && (
        <details className="grupo">
          <summary>{achou ? 'Outras opções' : 'A casa já tem um Solar e ele não apareceu?'}</summary>
          <p className="sub">Confira se o Solar que cuida da casa está aberto e atualizado. Se souber o endereço do aparelho onde ela roda, digite aqui.</p>
          <form className="criar" onSubmit={(e) => { e.preventDefault(); conectar(endereco); }}>
            <input id="rede-endereco" aria-label="Endereço da casa" placeholder="192.168.0.50" spellCheck={false} value={endereco} onChange={(e) => setEndereco(e.target.value)} />
            <button id="rede-conectar" disabled={ocupado}>Conectar</button>
          </form>
          {achou && <p className="sub">Trocou o computador que cuidava da casa? <button id="rede-assumir" className="link" onClick={instalar}>Cuidar dela a partir deste</button>. Precisa da chave, e a casa continua no mesmo aparelho.</p>}
        </details>
      )}
      <Msg m={msg} />
      {casas && (
        <div className="acoes">
          <button id="rede-procurar" disabled={ocupado} onClick={procurar}>Procurar de novo</button>
          {!achou && <button id="rede-instalar" className="primario" disabled={ocupado} onClick={instalar}>Instalar uma casa nova</button>}
        </div>
      )}
    </section>
  );
}

export default function Instalador({ estado, icone, pronto }: { estado: Estado; icone: string; pronto: () => void }) {
  const [passo, irPara] = useState('rede');
  const n = PASSOS.findIndex(([p]) => p === passo);
  const voltar = () => irPara(PASSOS[Math.max(0, n - 1)][0]);

  // Passo 1: chave
  const [chave, setChave] = useState('');
  const [chaveMsg, avisarChave] = useMensagem();
  const conferirChave = async () => {
    try {
      const c = await chamar<{ nome: string; validade?: string }>('licenca:ler', chave);
      avisarChave(`Chave da casa "${c.nome}"${c.validade ? `, válida até ${c.validade}` : ''}.`, 'ok');
      setCasa((v) => ({ ...v, casa: v.casa || c.nome }));
      setTimeout(() => irPara('destino'), 600);
    } catch (e) {
      avisarChave(limparErro(e), 'erro');
    }
  };

  // Passo 2: destino
  const [destino, setDestino] = useState({ tipo: 'local', portaHa: '', host: '', usuario: '', porta: '' });
  const [ambiente, setAmbiente] = useState<Mensagem | null>(null);
  const [falta, setFalta] = useState('');
  const [conferido, setConferido] = useState(''); // '', 'falta' ou 'pronto'
  const [conferindo, setConferindo] = useState(false);
  const mudarDestino = (novo: Partial<typeof destino>) => {
    setDestino({ ...destino, ...novo });
    setConferido(''); // mudou onde: o que foi conferido não vale mais
    setFalta('');
    if (novo.tipo) setAmbiente(null);
  };
  const oDestino = () => {
    const portaHa = Number(destino.portaHa.trim()) || undefined;
    if (destino.tipo === 'local') return { tipo: 'local', portaHa };
    return { tipo: 'ssh', portaHa, host: destino.host.trim(), usuario: destino.usuario.trim(), porta: destino.porta.trim() || undefined };
  };
  const conferirAmbiente = async () => {
    if (destino.tipo === 'ssh' && !destino.host.trim()) return setAmbiente({ texto: 'Diga o endereço do aparelho.', tipo: 'erro' });
    if (conferido === 'pronto') return irPara('casa');
    setAmbiente({ texto: 'Conferindo...', tipo: '' });
    setConferindo(true);
    try {
      const r = await chamar<{ pronto: boolean; docker: string; compose: string; arquitetura: string; falta: string; explicacao: string }>('ambiente:detectar', oDestino());
      setConferido(r.pronto ? 'pronto' : 'falta');
      setFalta(r.pronto ? '' : r.falta);
      setAmbiente(r.pronto ? { texto: `Tudo certo: Docker ${r.docker}, Compose ${r.compose} (${r.arquitetura}).`, tipo: 'ok' } : { texto: r.explicacao, tipo: 'aviso' });
    } catch (e) {
      setAmbiente({ texto: limparErro(e), tipo: 'erro' });
    }
    setConferindo(false);
  };
  const prepararAmbiente = async () => setAmbiente({ texto: await chamar<string>('ambiente:preparar', oDestino(), falta), tipo: 'aviso' });

  // Passo 3: casa
  const [casa, setCasa] = useState({ casa: estado.config?.casa || '', assistente: estado.config?.assistente || '', nome: '', usuario: '', senha: '', senha2: '' });
  const [casaMsg, avisarCasa] = useMensagem();
  const texto = (k: keyof typeof casa) => ({ value: casa[k], onChange: (e: { target: HTMLInputElement }) => setCasa({ ...casa, [k]: e.target.value }) });
  const admin = { nome: casa.nome.trim(), usuario: casa.usuario.trim().toLowerCase(), senha: casa.senha };
  const seguirCasa = () => {
    const erro =
      !casa.casa.trim() ? 'Dê um nome para a casa.'
      : !casa.assistente.trim() ? 'Dê um nome para a assistente.'
      : !admin.nome || !admin.usuario ? 'Preencha o seu nome e o usuário.'
      : !/^[a-z0-9._-]+$/.test(admin.usuario) ? 'Usuário só com letras minúsculas, números, ponto, traço ou sublinhado.'
      : admin.senha.length < 8 ? 'A senha precisa de pelo menos 8 caracteres.'
      : admin.senha !== casa.senha2 ? 'As senhas não conferem.'
      : '';
    avisarCasa(erro, 'erro');
    if (!erro) irPara('chaves');
  };

  // Passo 4: serviços
  const env = useCamposEnv('vão para o seu morador');
  useEffect(() => void env.carregar(), [env.carregar]);

  // Passo 5: instalar
  const [progresso, setProgresso] = useState<Progresso>({});
  const [registro, setRegistro] = useState('');
  const [resultado, setResultado] = useState<Resposta | null>(null);
  const [, redesenhar] = useState(0);
  useEvento<{ id: string; estado: string }>('instalar:etapa', ({ id, ...extra }) =>
    setProgresso((p) => ({ ...p, [id]: { ...p[id], ...extra, desde: p[id]?.estado === extra.estado ? p[id].desde : Date.now() } })),
  );
  useEvento<string>('instalar:log', (t) => setRegistro((r) => r + t));
  const andando = passo === 'instalar' && !resultado;
  useEffect(() => {
    if (!andando) return;
    const t = setInterval(() => redesenhar((x) => x + 1), 2000); // "esperar" anda pelo tempo
    return () => clearInterval(t);
  }, [andando]);
  const instalar = async () => {
    irPara('instalar');
    setProgresso({});
    setRegistro('');
    setResultado(null);
    const dados = { licenca: chave.trim(), destino: oDestino(), casa: casa.casa.trim(), assistente: casa.assistente.trim(), admin, colado: env.colado, valores: env.limpos() };
    const r = await chamar('instalar', dados).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) setProgresso((p) => Object.fromEntries(Object.entries(p).map(([id, e]) => [id, e.estado === 'andando' ? { ...e, estado: 'erro' } : e])));
    setResultado(r);
  };

  return (
    <main className="instalador">
      <header className="topo">
        <img src={icone} alt="" className="logo" />
        <div><h1>Solar</h1><p className="sub">A casa num programa só.</p></div>
        <ol className="passos">{PASSOS.map(([id, nome], j) => <li key={id} className={j < n ? 'feito' : j === n ? 'atual' : ''}>{nome}</li>)}</ol>
      </header>

      {passo === 'rede' && <NaRede pronto={pronto} instalar={() => irPara('licenca')} />}

      {passo === 'licenca' && (
        <section className="passo" data-passo="licenca">
          <h2>Chave da casa</h2>
          <p>Cada casa tem a sua chave. Cole aqui a chave que você recebeu.</p>
          <textarea id="chave" rows={3} placeholder="SOLAR-..." spellCheck={false} value={chave} onChange={(e) => setChave(e.target.value)} />
          <Msg m={chaveMsg} />
          <div className="acoes"><button onClick={voltar}>Voltar</button><button id="chave-seguir" className="primario" onClick={conferirChave}>Conferir e seguir</button></div>
        </section>
      )}

      {passo === 'destino' && (
        <section className="passo" data-passo="destino">
          <h2>Onde a casa vai rodar</h2>
          <p>O Solar instala o Home Assistant e a assistente em contêineres. A casa funciona enquanto o Solar estiver aberto: fechar o Solar desliga tudo.</p>
          <div className="opcoes">
            <label className="opcao"><input type="radio" name="destino" checked={destino.tipo === 'local'} onChange={() => mudarDestino({ tipo: 'local' })} /><span><b>Este computador</b><small>{DICA_LOCAL[estado.plataforma]}</small></span></label>
            <label className="opcao"><input type="radio" name="destino" checked={destino.tipo === 'ssh'} onChange={() => mudarDestino({ tipo: 'ssh' })} /><span><b>Outro aparelho na rede</b><small>Ex.: um Raspberry Pi 4 ou 5 (64 bits) com Linux, por SSH.</small></span></label>
          </div>
          {destino.tipo === 'ssh' && (
            <div className="grade">
              <label>Endereço<input id="ssh-host" placeholder="192.168.0.50" value={destino.host} onChange={(e) => mudarDestino({ host: e.target.value })} /></label>
              <label>Usuário<input id="ssh-usuario" placeholder="pi" value={destino.usuario} onChange={(e) => mudarDestino({ usuario: e.target.value })} /></label>
              <label>Porta<input id="ssh-porta" placeholder="22" value={destino.porta} onChange={(e) => mudarDestino({ porta: e.target.value })} /></label>
            </div>
          )}
          <details className="grupo">
            <summary>Avançado</summary>
            <div className="grade">
              <label>Porta do Home Assistant<input id="porta-ha" placeholder="8123" inputMode="numeric" value={destino.portaHa} onChange={(e) => mudarDestino({ portaHa: e.target.value })} />
                <small>Troque só se a 8123 já estiver em uso (por exemplo, outro Home Assistant no mesmo aparelho).</small></label>
            </div>
          </details>
          {ambiente && <div className={`caixa ${ambiente.tipo}`}>{ambiente.texto}</div>}
          <div className="acoes">
            <button onClick={voltar}>Voltar</button>
            {falta && falta !== 'ssh' && <button onClick={prepararAmbiente}>Instalar o que falta</button>}
            <button id="ambiente-conferir" className="primario" disabled={conferindo} onClick={conferirAmbiente}>{conferido === 'pronto' ? 'Seguir' : conferido ? 'Conferir de novo' : 'Conferir'}</button>
          </div>
        </section>
      )}

      {passo === 'casa' && (
        <section className="passo" data-passo="casa">
          <h2>A casa</h2>
          <div className="grade">
            <label>Nome da casa<input id="casa-nome" placeholder="Ex.: Casa da Ana" {...texto('casa')} /></label>
            <label>Nome da assistente<input id="casa-assistente" placeholder="Ex.: Aurora" {...texto('assistente')} /><small>É como ela se apresenta no bot, no painel e na voz.</small></label>
          </div>
          <h3>Seu acesso ao Home Assistant</h3>
          <p className="sub">O Solar cria esse usuário para você. Guarde a senha: é com ela que você entra pelo navegador ou pelo app do HA. Você é o primeiro morador; os outros (cada um com o seu mordomo, agendas e avisos) entram depois, em <b>Moradores</b>.</p>
          <div className="grade">
            <label>Seu nome<input id="admin-nome" {...texto('nome')} /></label>
            <label>Usuário<input id="admin-usuario" autoComplete="off" {...texto('usuario')} /></label>
            <label>Senha<input id="admin-senha" type="password" autoComplete="new-password" {...texto('senha')} /></label>
            <label>Repita a senha<input id="admin-senha2" type="password" autoComplete="new-password" {...texto('senha2')} /></label>
          </div>
          <Msg m={casaMsg} />
          <div className="acoes"><button onClick={voltar}>Voltar</button><button id="casa-seguir" className="primario" onClick={seguirCasa}>Seguir</button></div>
        </section>
      )}

      {passo === 'chaves' && (
        <section className="passo" data-passo="chaves">
          <h2>Chaves dos serviços (opcional)</h2>
          <p>Telegram, Tuya, agenda... Tudo opcional: o que ficar em branco só não é usado, e dá para preencher depois em <b>Chaves</b>.</p>
          <CamposEnv env={env} />
          <ColarEnv env={env} titulo="Já tem um .env de outra instalação? Cole aqui e os campos acima se preenchem" placeholder={'TELEGRAM_TOKEN=...\nTUYA_ACCESS_ID=...'} />
          <div className="acoes"><button onClick={voltar}>Voltar</button><button id="chaves-seguir" className="primario" onClick={instalar}>Instalar a casa</button></div>
        </section>
      )}

      {passo === 'instalar' && (
        <section className="passo" data-passo="instalar">
          <h2>Instalando a casa</h2>
          <p className="sub">Na primeira vez leva alguns minutos, conforme a internet. Pode deixar a janela aberta e ir fazer outra coisa.</p>
          <Etapas progresso={progresso} />
          <Msg m={!resultado ? SEM_MENSAGEM : resultado.ok ? { texto: 'A casa está no ar.', tipo: 'ok' } : { texto: resultado.mensagem || '', tipo: 'erro' }} />
          <details className="caixa detalhes" open={resultado?.ok === false}>
            <summary>Detalhes técnicos</summary>
            <Registro texto={registro} />
          </details>
          <div className="acoes">
            {resultado && !resultado.ok && <button onClick={() => irPara('chaves')}>Voltar e corrigir</button>}
            {resultado?.ok && <button className="primario" onClick={pronto}>Abrir a casa</button>}
          </div>
        </section>
      )}
    </main>
  );
}
