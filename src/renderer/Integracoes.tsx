// Integrações: as marcas de aparelhos ligadas à central, pelo Solar. Por enquanto a Tuya; cada marca é um
// cartão com o estado e o botão de conectar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Carregando, Msg } from './comum';
import { chamar, limparErro, useEvento, useMensagem, type Resposta } from './solar';

interface Conta {
  id: string;
  nome?: string;
  estado: string;
}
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

export default function Integracoes({ visivel, abriu }: { visivel: boolean; abriu: (nome: string) => void }) {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [conectando, conectar] = useState(false);
  const noMenu = visivel && conectando ? 'Conectar Tuya' : '';
  useEffect(() => abriu(noMenu), [noMenu, abriu]);
  const [mudancas, setMudancas] = useState<Mudancas | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, avisar] = useMensagem();
  const carregar = useCallback(async () => {
    const r = await chamar<Resposta & { tuya: { contas: Conta[] } }>('integracoes:ler').catch((e) => ({ ok: false, mensagem: limparErro(e), tuya: { contas: [] } }));
    if (!r.ok) return avisar(r.mensagem, 'aviso');
    setContas(r.tuya.contas);
  }, [avisar]);
  const buscando = useRef(false);
  useEffect(() => {
    if (!visivel) return;
    if (!buscando.current) avisar();
    carregar();
  }, [visivel, carregar, avisar]);

  const desconectar = async (c: Conta) => {
    if (!confirm(`Desconectar a conta "${c.nome || 'conta'}" da Tuya? Os aparelhos dela somem do Solar (nada muda no app). Dá para conectar de novo depois.`)) return;
    setOcupado(true);
    avisar('Desconectando...');
    const r = await chamar('integracoes:desconectar', c.id);
    await carregar();
    setOcupado(false);
    avisar(r.ok ? 'Tuya desconectada.' : r.mensagem, r.ok ? 'ok' : 'erro');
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
    <div className="tela" data-tela="integracoes" hidden={!visivel}>
      {!contas && !msg.texto && <Carregando />}
      {(contas || msg.texto) && <><h2>Integrações</h2>
      <p className="sub">Ligue os aparelhos de cada marca à casa. Depois de conectados, eles aparecem em Dispositivos.</p></>}
      <Msg m={msg} />
      {conectando ? (
        <ConectarTuya fechar={async (aviso, tipo) => { conectar(false); if (!aviso) return; await carregar(); avisar(aviso, tipo); }} />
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
              <button id="tuya-comecar" className={tem ? '' : 'primario'} disabled={ocupado} onClick={() => { setMudancas(null); avisar(); conectar(true); }}>{tem ? 'Conectar outra conta' : 'Conectar'}</button>
              {tem && <button id="integ-atualizar" disabled={ocupado} onClick={procurar}>Procurar mudanças</button>}
            </div>
          </section>
          <section className="perfil-cartao"><h3>Xiaomi e impressora 3D Bambu Lab</h3><p className="sub">Em breve.</p></section>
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
    </div>
  );
}
