// Integrações: as marcas de aparelhos ligadas à central, pelo Solar (Tuya e impressoras Bambu Lab); cada marca é
// um cartão com o estado e o botão de conectar. As outras da central entram pelo assistente genérico
// (integracoes/Assistente.tsx).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Carregando, Msg, Tela, Topo } from './comum';
import { Assistente, EscolherIntegracao } from './integracoes/Assistente';
import { chamar, limparErro, useEvento, useMensagem, type Resposta } from './solar';

interface Conta {
  id: string;
  nome?: string;
  estado: string;
}
interface Outra {
  id: string;
  nome: string;
  dominio: string;
  integracao: string;
  estado: string;
}
interface Achada2 {
  fluxo: string;
  dominio: string;
  nome: string;
  integracao: string;
}
type Abrindo = false | 'tuya' | 'bambu' | 'escolher' | { dominio?: string; fluxo?: string; nome: string; comecar?: string };
interface Mudanca {
  nome: string;
  antes?: string;
  cena?: boolean;
}
interface Mudancas extends Resposta {
  desde?: string;
  novos: Mudanca[];
  mudados: Mudanca[];
  sairam: Mudanca[];
}
interface PassoTuya extends Resposta {
  fluxo?: string;
  qr?: string;
  aviso?: string;
  lido?: boolean;
}

const GrupoMudancas = ({ titulo, lista }: { titulo: string; lista: Mudanca[] }) =>
  lista.length > 0 && (
    <>
      <p className="perfil-rotulo">{titulo} ({lista.length})</p>
      <ul className="mudancas">{lista.map((i, n) => <li key={n}>{i.antes ? `${i.antes} → ${i.nome}` : i.nome} <small>{i.cena ? 'cena' : 'aparelho'}</small></li>)}</ul>
    </>
  );

// Liga uma conta da Tuya: código de usuário, QR code e a confirmação no app.
function ConectarTuya({ fechar }: { fechar: (aviso?: string, tipo?: string) => void }) {
  const [passo, irPara] = useState<'preparar' | 'codigo' | 'qr'>('preparar');
  const [andamento, setAndamento] = useState('Preparando a central...');
  const [codigo, setCodigo] = useState('');
  const [qr, setQr] = useState('');
  const [vigia, setVigia] = useState(0); // cada QR code novo recomeça a espera
  const [esperando, setEsperando] = useState('');
  const [msg, avisar] = useMensagem();
  const fluxo = useRef('');
  const concluindo = useRef(false);
  useEvento<string>('integracao:andamento', setAndamento);

  const mostrarQr = (novo: string) => {
    setQr(novo);
    irPara('qr');
    setVigia((v) => v + 1);
  };
  useEffect(() => {
    (async () => {
      const r = await chamar<PassoTuya>('integracoes:tuya:comecar');
      if (!r.ok) return avisar(r.mensagem, 'erro');
      fluxo.current = r.fluxo || '';
      if (r.qr) return mostrarQr(r.qr);
      if (r.aviso) avisar(r.aviso, 'aviso');
      irPara('codigo');
    })();
  }, [avisar]);

  const concluir = async () => {
    if (concluindo.current) return;
    concluindo.current = true;
    setVigia(0);
    setEsperando('O app confirmou. Trazendo os aparelhos...');
    avisar('Conferindo com a Tuya e trazendo os aparelhos (cerca de 30 segundos)...');
    const r = await chamar<PassoTuya>('integracoes:tuya:confirmar', fluxo.current).catch((e): PassoTuya => ({ ok: false, mensagem: limparErro(e) }));
    concluindo.current = false;
    if (r.ok) return fechar(r.aviso || 'Tuya conectada! Os aparelhos aparecem em Dispositivos (pode levar um minuto).', r.aviso ? 'aviso' : 'ok');
    if (r.qr) mostrarQr(r.qr); // QR code novo: volta a esperar o app
    avisar(r.mensagem, 'aviso');
  };
  // Com o QR code na tela, pergunta a cada 5 s se o app já leu; leu, conclui sozinho. Para em 5 min (o QR code
  // da Tuya vence).
  useEffect(() => {
    if (!vigia) return;
    const inicio = Date.now();
    setEsperando('Esperando o app...');
    const t = setInterval(async () => {
      if (Date.now() - inicio > 5 * 60e3) {
        clearInterval(t);
        return setEsperando('O QR code pode ter vencido. Se já confirmou no app, clique no botão; senão, cancele e conecte de novo.');
      }
      const r = await chamar<PassoTuya>('integracoes:tuya:lido', fluxo.current);
      if (r.ok && r.lido && fluxo.current) concluir();
    }, 5000);
    return () => clearInterval(t);
  }, [vigia]);

  const enviarCodigo = async () => {
    if (!codigo.trim()) return avisar('Cole o código de usuário do app.', 'erro');
    avisar('Pedindo o QR code à Tuya...');
    const r = await chamar<PassoTuya>('integracoes:tuya:codigo', fluxo.current, codigo.trim());
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar();
    mostrarQr(r.qr || '');
  };
  const cancelar = async () => {
    const aberto = fluxo.current;
    fluxo.current = '';
    setVigia(0);
    if (aberto) await chamar('integracoes:cancelar', aberto);
    fechar();
  };
  return (
    <section className="perfil-cartao" id="tuya-assistente">
      <h3>Conectar a Tuya</h3>
      {passo === 'preparar' && !msg.texto && <Carregando texto={andamento} />}
      {passo === 'codigo' && (
        <>
          <p>No app <b>Smart Life</b> (ou Tuya Smart), toque em <b>Eu</b>, depois na engrenagem de <b>Configurações</b>, em <b>Conta e segurança</b> e em <b>Código de usuário</b>. Copie o código e cole aqui:</p>
          <div className="checks"><input id="tuya-codigo" className="curto" placeholder="Código de usuário" autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value)} /><button className="primario" onClick={enviarCodigo}>Continuar</button></div>
        </>
      )}
      {passo === 'qr' && (
        <>
          <p>No app, toque no <b>+</b> (ou no ícone de leitura, no alto da tela Eu), leia o QR code abaixo e confirme o login no app. O Solar percebe sozinho quando você confirmar.</p>
          <p className="sub">O app vai pedir para autorizar o <b>Home Assistant</b>: é a central que o Solar usa por dentro (o nome vem da Tuya). Pode confirmar.</p>
          <img className="qr" alt="QR code da Tuya" src={qr} />
          <p className="sub">{esperando}</p>
          <div className="checks"><button onClick={concluir}>Já confirmei no app</button></div>
        </>
      )}
      <Msg m={msg} />
      <div className="acoes esquerda"><button onClick={cancelar}>Cancelar</button></div>
    </section>
  );
}

// Liga uma impressora Bambu Lab pela rede local: IP, número de série e código de acesso, todos no visor dela.
interface Achada {
  ip: string;
  serie: string;
  modelo: string;
  nome: string;
  conectada: boolean;
}
function ConectarBambu({ fechar }: { fechar: (aviso?: string, tipo?: string) => void }) {
  const [dados, setDados] = useState({ ip: '', serie: '', codigo: '' });
  const [achadas, setAchadas] = useState<Achada[] | null>(null);
  // Ao abrir, procura as impressoras que se anunciam na rede: escolher uma preenche o IP e o número de série.
  const procurar = useCallback(async () => {
    setAchadas(null);
    const r = await chamar<Resposta & { impressoras: Achada[] }>('integracoes:bambu:procurar').catch(() => null);
    const lista = r?.ok ? r.impressoras : [];
    setAchadas(lista);
    const livres = lista.filter((p) => !p.conectada);
    if (livres.length === 1) setDados((d) => (d.ip || d.serie ? d : { ...d, ip: livres[0].ip, serie: livres[0].serie }));
  }, []);
  useEffect(() => void procurar(), [procurar]);
  const [enviando, setEnviando] = useState(false);
  const [msg, avisar] = useMensagem();
  const aberto = useRef(false); // só mostra o andamento da conexão desta janela
  useEvento<string>('integracao:andamento', (t) => aberto.current && avisar(t));
  const mudar = (campo: keyof typeof dados) => (e: { target: { value: string } }) => setDados((d) => ({ ...d, [campo]: e.target.value }));
  const conectar = async () => {
    if (!dados.ip.trim() || !dados.serie.trim() || !dados.codigo.trim()) return avisar('Preencha os três campos.', 'erro');
    setEnviando(true);
    aberto.current = true;
    avisar('Preparando a central (na primeira impressora ela reinicia, cerca de 1 minuto)...');
    type Ligou = Resposta & { nova?: boolean };
    const r = await chamar<Ligou>('integracoes:bambu:conectar', dados).catch((e): Ligou => ({ ok: false, mensagem: limparErro(e) }));
    aberto.current = false;
    setEnviando(false);
    if (r.ok) return fechar(r.nova === false ? 'Essa impressora já estava conectada: os dados foram atualizados.' : 'Impressora conectada! Ela aparece em Dispositivos (pode levar um minuto).', 'ok');
    avisar(r.mensagem, 'erro');
  };
  return (
    <section className="perfil-cartao" id="bambu-assistente">
      <h3>Conectar uma impressora Bambu Lab</h3>
      <p>A impressora precisa estar ligada e na mesma rede da casa. O Solar procura as impressoras na rede e traz o IP e o número de série; o <b>código de acesso</b> só aparece no visor. Se precisar achar tudo à mão, está no visor, em <b>Configurações</b> (a engrenagem): o <b>IP</b> e o <b>código de acesso</b> ficam em <b>WLAN</b> (ou <b>Rede</b>), e o <b>número de série</b> em <b>Dispositivo</b> (também está na etiqueta atrás da impressora).</p>
      <p className="sub">A conexão é pela rede local, sem conta da Bambu. Nos firmwares mais novos, a impressora pode recusar a conexão ou os comandos (pausar, parar, luz) se o <b>modo LAN</b> e o <b>modo de desenvolvedor</b> não estiverem ligados no visor. Se o roteador trocar o IP da impressora, conecte de novo com o IP novo (vale reservar um IP para ela no roteador).</p>
      <div className="bambu-achadas">
        {achadas === null ? <Carregando texto="Procurando impressoras na rede (alguns segundos)..." /> : (
          <>
            <p className="perfil-rotulo">{achadas.length ? 'Achadas na rede: escolha uma para preencher o IP e o número de série' : 'Nenhuma impressora se anunciou na rede. Confira se ela está ligada e na mesma rede, ou preencha à mão.'}</p>
            {achadas.map((p) => {
              const escolhida = dados.serie.trim().toUpperCase() === p.serie;
              return (
                <button key={p.serie} className={`bambu-achada ${escolhida ? 'ativo' : ''}`} disabled={enviando} aria-pressed={escolhida} onClick={() => setDados((d) => ({ ...d, ip: p.ip, serie: p.serie }))}>
                  <b>{p.nome || p.modelo || 'Impressora'}</b>
                  <small>{[p.modelo, p.ip, p.serie].filter(Boolean).join(' · ')}{p.conectada ? ' · já conectada' : ''}</small>
                </button>
              );
            })}
            <button className="bambu-procurar" disabled={enviando} onClick={procurar}>Procurar de novo</button>
          </>
        )}
      </div>
      <div className="grade">
        <label>IP da impressora<input id="bambu-ip" placeholder="Ex.: 192.168.0.50" value={dados.ip} onChange={mudar('ip')} disabled={enviando} spellCheck={false} /></label>
        <label>Número de série<input id="bambu-serie" placeholder="Letras e números" value={dados.serie} onChange={mudar('serie')} disabled={enviando} spellCheck={false} /></label>
        <label>Código de acesso<input id="bambu-codigo" autoFocus type="password" autoComplete="off" placeholder="8 letras e números" value={dados.codigo} onChange={mudar('codigo')} disabled={enviando} onKeyDown={(e) => e.key === 'Enter' && conectar()} /><small>Fica só na central; o Solar não guarda.</small></label>
      </div>
      <Msg m={msg} />
      <div className="acoes esquerda">
        <button className="primario" disabled={enviando} onClick={conectar}>{enviando ? 'Conectando...' : 'Conectar'}</button>
        <button disabled={enviando} onClick={() => fechar()}>Cancelar</button>
      </div>
    </section>
  );
}

export default function Integracoes({ visivel, abriu }: { visivel: boolean; abriu: (nome: string) => void }) {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [impressoras, setImpressoras] = useState<Conta[]>([]);
  const [outras, setOutras] = useState<Outra[]>([]);
  const [xiaomi, setXiaomi] = useState<Conta[]>([]);
  const [achadas, setAchadas] = useState<Achada2[]>([]);
  const [conectando, conectar] = useState<Abrindo>(false);
  const noMenu = !visivel || !conectando ? '' : conectando === 'tuya' ? 'Conectar Tuya' : conectando === 'bambu' ? 'Conectar impressora' : conectando === 'escolher' ? 'Outra integração' : `Conectar ${conectando.nome}`;
  useEffect(() => abriu(noMenu), [noMenu, abriu]);
  const [mudancas, setMudancas] = useState<Mudancas | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, avisar] = useMensagem();
  const carregar = useCallback(async () => {
    type Lido = Resposta & { tuya: { contas: Conta[] }; bambu?: { impressoras: Conta[] }; outras?: Outra[]; achadas?: Achada2[]; xiaomi?: { contas: Conta[] } };
    const r = await chamar<Lido>('integracoes:ler').catch((e): Lido => ({ ok: false, mensagem: limparErro(e), tuya: { contas: [] } }));
    if (!r.ok) return avisar(r.mensagem, 'aviso');
    setContas(r.tuya.contas);
    setImpressoras(r.bambu?.impressoras || []);
    setOutras(r.outras || []);
    setXiaomi(r.xiaomi?.contas || []);
    setAchadas(r.achadas || []);
  }, [avisar]);
  const buscando = useRef(false);
  useEffect(() => {
    if (!visivel) return;
    if (!buscando.current) avisar();
    carregar();
  }, [visivel, carregar, avisar]);

  const desconectar = async (c: Conta, impressora: boolean | 'outra' = false) => {
    const pergunta = impressora === 'outra'
      ? `Desconectar "${c.nome}"? Os aparelhos dela somem do Solar. Dá para conectar de novo depois.`
      : impressora
      ? `Desconectar a impressora "${c.nome || 'impressora'}"? Ela some do Solar (nada muda na impressora). Dá para conectar de novo depois.`
      : `Desconectar a conta "${c.nome || 'conta'}" da Tuya? Os aparelhos dela somem do Solar (nada muda no app). Dá para conectar de novo depois.`;
    if (!confirm(pergunta)) return;
    setOcupado(true);
    avisar('Desconectando...');
    const r = await chamar('integracoes:desconectar', c.id);
    await carregar();
    setOcupado(false);
    avisar(r.ok ? (impressora === 'outra' ? `${c.nome} desconectado.` : impressora ? 'Impressora desconectada.' : 'Tuya desconectada.') : r.mensagem, r.ok ? 'ok' : 'erro');
  };
  // O que entrou, mudou de nome ou saiu da conta desde a última busca.
  const procurar = async () => {
    setMudancas(null);
    setOcupado(true);
    buscando.current = true;
    avisar('Procurando mudanças na Tuya. Pode levar até um minuto; os aparelhos dela ficam sem resposta por alguns segundos.');
    const r = await chamar<Mudancas>('integracoes:atualizar').catch((e) => ({ ok: false, mensagem: limparErro(e) }) as Mudancas);
    buscando.current = false;
    setOcupado(false);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    avisar();
    setMudancas(r);
  };
  const tem = Boolean(contas?.length);
  return (
    <Tela id="integracoes" hidden={!visivel}>
      {!contas && !msg.texto && <Carregando />}
      {(contas || msg.texto) && <Topo><h2>Integrações</h2>
      <p className="sub">Ligue os aparelhos de cada marca à casa. Depois de conectados, eles aparecem em Dispositivos.</p></Topo>}
      <Msg m={msg} />
      {conectando === 'tuya' ? (
        <ConectarTuya fechar={async (aviso, tipo) => { conectar(false); if (!aviso) return; await carregar(); avisar(aviso, tipo); }} />
      ) : conectando === 'bambu' ? (
        <ConectarBambu fechar={async (aviso, tipo) => { conectar(false); if (!aviso) return; await carregar(); avisar(aviso, tipo); }} />
      ) : conectando === 'escolher' ? (
        <EscolherIntegracao fechar={() => conectar(false)} escolher={(i) => conectar({ dominio: i.dominio, nome: i.nome })} />
      ) : conectando ? (
        <Assistente {...conectando} fechar={async (aviso, tipo) => { conectar(false); await carregar(); if (aviso) avisar(aviso, tipo); }} />
      ) : contas && (
        <>
          <section className="perfil-cartao">
            <h3>Tuya (Smart Life)</h3>
            <p className="sub">Lâmpadas, tomadas, fechaduras, pote de ração e outros aparelhos que usam o app Smart Life ou Tuya Smart.</p>
            {contas.map((c) => {
              const ok = c.estado === 'loaded';
              return <div key={c.id} className="integ-conta"><span className={`integ-estado ${ok ? 'ok' : ''}`}>Conectada: {c.nome || 'conta'}{!ok && ' (com problema)'}</span><button disabled={ocupado} onClick={() => desconectar(c)}>Desconectar</button></div>;
            })}
            {!tem && <p className="integ-estado">Não conectada</p>}
            <div className="acoes esquerda">
              <button id="tuya-comecar" className={tem ? '' : 'primario'} disabled={ocupado} onClick={() => { setMudancas(null); avisar(); conectar('tuya'); }}>{tem ? 'Conectar outra conta' : 'Conectar'}</button>
              {tem && <button id="integ-atualizar" disabled={ocupado} onClick={procurar}>Procurar mudanças</button>}
            </div>
          </section>
          <section className="perfil-cartao" id="integ-bambu">
            <h3>Impressoras 3D Bambu Lab</h3>
            <p className="sub">Câmera, andamento da impressão, temperaturas, filamentos do AMS, luz e os botões de pausar e parar. Pode conectar quantas impressoras quiser; cada uma vira um aparelho em Dispositivos, e quem a vê segue as permissões.</p>
            {impressoras.map((c) => {
              const ok = c.estado === 'loaded';
              return <div key={c.id} className="integ-conta"><span className={`integ-estado ${ok ? 'ok' : ''}`}>Conectada: {c.nome || 'impressora'}{!ok && ' (com problema)'}</span><button disabled={ocupado} onClick={() => desconectar(c, true)}>Desconectar</button></div>;
            })}
            {!impressoras.length && <p className="integ-estado">Nenhuma impressora conectada</p>}
            <div className="acoes esquerda">
              <button id="bambu-comecar" className={impressoras.length ? '' : 'primario'} disabled={ocupado} onClick={() => { setMudancas(null); avisar(); conectar('bambu'); }}>{impressoras.length ? 'Conectar outra impressora' : 'Conectar uma impressora'}</button>
            </div>
          </section>
          <section className="perfil-cartao" id="integ-xiaomi">
            <h3>Xiaomi (Mi Home)</h3>
            <p className="sub">Robô aspirador, luminárias e outros aparelhos do app Xiaomi Home (Mi Home). Funciona pela nuvem da Xiaomi: sem internet, eles não respondem. Tenha à mão a conta do app e a região dela (no app: Perfil › Configurações › Região).</p>
            {xiaomi.map((c) => {
              const ok = c.estado === 'loaded';
              return <div key={c.id} className="integ-conta"><span className={`integ-estado ${ok ? 'ok' : ''}`}>Conectada: {c.nome || 'conta'}{!ok && ' (com problema)'}</span><button disabled={ocupado} onClick={() => desconectar(c, 'outra')}>Desconectar</button></div>;
            })}
            {!xiaomi.length && <p className="integ-estado">Não conectada</p>}
            <div className="acoes esquerda">
              <button id="xiaomi-comecar" className={xiaomi.length ? '' : 'primario'} disabled={ocupado} onClick={() => { setMudancas(null); avisar(); conectar({ nome: 'Xiaomi', comecar: 'integracoes:xiaomi:comecar' }); }}>{xiaomi.length ? 'Conectar outra conta' : 'Conectar'}</button>
            </div>
          </section>
          <section className="perfil-cartao" id="integ-outras">
            <h3>Outras integrações</h3>
            <p className="sub">Qualquer marca ou serviço que a central da casa conhece (Shelly, Philips Hue, Spotify, Google e centenas de outras), pelo assistente da própria marca.</p>
            {achadas.map((a) => (
              <div key={a.fluxo} className="integ-conta">
                <span className="integ-estado">Achada na rede: {a.nome}{a.nome !== a.integracao ? ` (${a.integracao})` : ''}</span>
                <button disabled={ocupado} onClick={() => { setMudancas(null); avisar(); conectar({ fluxo: a.fluxo, nome: a.integracao }); }}>Configurar</button>
              </div>
            ))}
            {outras.map((c) => {
              const ok = c.estado === 'loaded';
              return (
                <div key={c.id} className="integ-conta">
                  <span className={`integ-estado ${ok ? 'ok' : ''}`}>{c.nome}{c.nome !== c.integracao ? ` · ${c.integracao}` : ''}{!ok && ' (com problema)'}</span>
                  <button disabled={ocupado} onClick={() => desconectar(c, 'outra')}>Desconectar</button>
                </div>
              );
            })}
            <div className="acoes esquerda">
              <button id="outra-comecar" disabled={ocupado} onClick={() => { setMudancas(null); avisar(); conectar('escolher'); }}>Adicionar outra integração</button>
            </div>
          </section>
        </>
      )}
      {mudancas && (
        <section className="perfil-cartao" id="integ-mudancas">
          <h3>{mudancas.novos.length + mudancas.mudados.length + mudancas.sairam.length ? 'O que mudou' : 'Nada mudou'}</h3>
          <p className="sub">{mudancas.desde ? `Desde a busca de ${new Date(mudancas.desde).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` : 'Primeira busca: as próximas comparam com esta.'}</p>
          <GrupoMudancas titulo="Adicionados" lista={mudancas.novos} />
          <GrupoMudancas titulo="Mudaram de nome" lista={mudancas.mudados} />
          <GrupoMudancas titulo="Excluídos" lista={mudancas.sairam} />
        </section>
      )}
    </Tela>
  );
}
