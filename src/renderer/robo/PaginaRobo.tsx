// Página Robô aspirador, trazida do mordomo (o cartão do robô no painel): o estado e a bateria, limpar a casa toda ou
// alguns cômodos, pausar e voltar à base, os ajustes da próxima limpeza (como no app) e as peças e os tanques da base,
// com o que o robô pede. Os dados vêm de robo:ler (src/main/robo.mjs) e os pedidos vão por robo:comando, que confere
// a permissão e o que o robô tem. Vários robôs: uma fileira de botões no topo escolhe qual.
import { useEffect, useRef, useState } from 'react';
import { Carregando, Icone, Tela, Topo } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { t, LOCAL } from '../idioma';

interface Robo {
  id: string;
  nome: string;
  nivel: string;
  estado: string;
  estadoTexto: string;
  disponivel: boolean;
  limpando: boolean;
  bateria: number | null;
  carregando: boolean;
  progresso: number | null;
  pode: { comecar: boolean; pausar: boolean; parar: boolean; base: boolean; localizar: boolean };
  modos: { id: string; rotulo: string }[];
  comodos: { id: number; nome: string }[];
  ajustes: { id: string; rotulo: string; valor: string; opcoes: [string, string][] }[];
  pecas: { rotulo: string; pct: number; baixo: boolean }[];
  tanques: { rotulo: string; texto: string; baixo: boolean }[];
  fazer: string[];
  ultima: number | null;
  duracaoMin: number | null;
}
type Dados = Resposta & { robos?: Robo[] };

const LER_MS = 3000;
const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
const quando = (ms: number) => {
  const d = new Date(ms);
  const hoje = new Date();
  const ontem = new Date(Date.now() - 864e5);
  const hora = d.toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === hoje.toDateString()) return t('hoje às {hora}', { hora });
  if (d.toDateString() === ontem.toDateString()) return t('ontem às {hora}', { hora });
  return t('{dia} às {hora}', { dia: d.toLocaleDateString(LOCAL, { day: 'numeric', month: 'short' }), hora });
};
const estadoDe = (r: Robo) => [maiuscula(r.estadoTexto), r.bateria != null ? (r.carregando && r.bateria < 100 ? t('bateria {n}%, carregando', { n: r.bateria }) : t('bateria {n}%', { n: r.bateria })) : null].filter(Boolean).join(' · ');

// Lê os robôs a cada 3 s, com a tela aberta.
function useRobos(ms = LER_MS) {
  const [d, setD] = useState<Dados | null>(null);
  const lendo = useRef(false);
  const ler = () => {
    if (lendo.current) return;
    lendo.current = true;
    chamar<Dados>('robo:ler')
      .then(setD, (e) => setD({ ok: false, mensagem: limparErro(e) }))
      .finally(() => (lendo.current = false));
  };
  useEffect(() => {
    ler();
    const relogio = setInterval(ler, ms);
    return () => clearInterval(relogio);
  }, [ms]);
  return [d, ler] as const;
}

// O que o robô pede (peças no fim, tanques, falha): em amarelo, no topo.
const Pedidos = ({ r }: { r: Robo }) =>
  r.fazer.length ? (
    <ul className="robo-fazer">
      {r.fazer.map((f) => <li key={f}>{maiuscula(f)}</li>)}
    </ul>
  ) : null;

// O resumo na página do aparelho, em Dispositivos: o estado, o que ele pede e o botão para a página do robô.
export function ResumoRobo({ id, abrir }: { id: string; abrir?: () => void }) {
  const [d] = useRobos(LER_MS * 2);
  if (!d) return <Carregando />;
  const r = d.robos?.find((x) => x.id === id);
  if (!r) return null;
  return (
    <section className="robo-resumo">
      <p className={`robo-estado ${r.limpando ? 'limpando' : ''}`}>{estadoDe(r)}</p>
      {r.progresso != null && <p className="apagado">{t('{progresso}% da limpeza', { progresso: r.progresso })}</p>}
      {r.ultima && !r.limpando && <p className="apagado">{t('Última limpeza {quando}', { quando: quando(r.ultima) })}{r.duracaoMin ? t(' · {duracaoMin} min', { duracaoMin: r.duracaoMin }) : ''}</p>}
      <Pedidos r={r} />
      {abrir && <button id="abrir-robo" onClick={abrir}>{r.nivel === 'controlar' ? t('Abrir: cômodos, ajustes e peças') : t('Abrir: peças e tanques')}</button>}
    </section>
  );
}

function Painel({ r, recarregar }: { r: Robo; recarregar: () => void }) {
  const [esperando, setEsperando] = useState('');
  const [msg, setMsg] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [escolhidos, setEscolhidos] = useState<number[]>([]);
  const controla = r.nivel === 'controlar' && r.disponivel;

  async function mandar(chave: string, acao: string, valor: unknown, pronto: string) {
    setMsg(null);
    setEsperando(chave);
    const resp = await chamar<Resposta>('robo:comando', r.id, acao, valor).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    setEsperando('');
    setMsg(resp.ok ? { texto: pronto } : { texto: resp.mensagem || t('O robô não respondeu.'), erro: true });
    recarregar();
  }
  const marcar = (id: number) => setEscolhidos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const limparComodos = async () => {
    await mandar('comodos', 'comodos', escolhidos, escolhidos.length === 1 ? t('Pedido enviado: 1 cômodo.') : t('Pedido enviado: {length} cômodos.', { length: escolhidos.length }));
    setEscolhidos([]);
  };
  const ocupado = !!esperando;

  return (
    <>
      <div className="robo-topo">
        <span className={`robo-icone ${r.limpando ? 'ligado' : ''}`}><Icone nome="robo" /></span>
        <div>
          <p className={`robo-estado grande ${r.limpando ? 'limpando' : ''}`}>{estadoDe(r)}</p>
          {r.progresso != null && (
            <div className="impressora-barra" role="progressbar" aria-label={t('Andamento da limpeza')} aria-valuenow={r.progresso} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${r.progresso}%` }} />
            </div>
          )}
          {r.ultima && !r.limpando && <p className="apagado">{t('Última limpeza {quando}', { quando: quando(r.ultima) })}{r.duracaoMin ? t(' · {duracaoMin} min', { duracaoMin: r.duracaoMin }) : ''}</p>}
        </div>
      </div>
      <Pedidos r={r} />

      {r.nivel === 'ver' && <p className="sub">{t('Você só pode ver este robô.')}</p>}
      {controla && (
        <>
          <div className="impressora-botoes">
            {r.limpando ? (
              <>
                {r.pode.pausar && <button disabled={ocupado} onClick={() => mandar('pausar', 'pausar', null, t('Pedido enviado: pausar.'))}>{t('Pausar')}</button>}
                {r.pode.base && <button disabled={ocupado} onClick={() => mandar('base', 'base', null, t('Pedido enviado: voltar à base.'))}>{t('Voltar à base')}</button>}
              </>
            ) : (
              <>
                {r.estado === 'paused' && r.pode.comecar && <button className="primario" disabled={ocupado} onClick={() => mandar('comecar', 'comecar', null, t('Pedido enviado: continuar.'))}>{t('Continuar')}</button>}
                {r.estado !== 'docked' && r.pode.base && <button disabled={ocupado} onClick={() => mandar('base', 'base', null, t('Pedido enviado: voltar à base.'))}>{t('Voltar à base')}</button>}
              </>
            )}
            {r.pode.localizar && <button disabled={ocupado} onClick={() => mandar('localizar', 'localizar', null, t('O robô vai avisar onde está.'))}>{t('Onde está?')}</button>}
          </div>

          <section className="robo-secao">
            <h3>{t('Limpar a casa toda')}</h3>
            <div className="impressora-botoes">
              {r.modos.length
                ? r.modos.map((m) => <button key={m.id} disabled={ocupado || r.limpando} onClick={() => mandar(m.id, 'modo', m.id, t('Pedido enviado: {toLowerCase}.', { toLowerCase: m.rotulo.toLowerCase() }))}>{m.rotulo}</button>)
                : r.pode.comecar && <button disabled={ocupado || r.limpando} onClick={() => mandar('comecar', 'comecar', null, t('Pedido enviado: limpar a casa.'))}>{t('Começar')}</button>}
            </div>
          </section>

          {r.comodos.length > 0 && (
            <section className="robo-secao">
              <h3>{t('Cômodos')}</h3>
              <div className="robo-comodos">
                {r.comodos.map((c) => <button key={c.id} aria-pressed={escolhidos.includes(c.id)} className={escolhidos.includes(c.id) ? 'ativo' : ''} onClick={() => marcar(c.id)}>{c.nome}</button>)}
              </div>
              <div className="impressora-botoes">
                <button className="primario" disabled={ocupado || r.limpando || !escolhidos.length} onClick={limparComodos}>
                  {escolhidos.length ? (escolhidos.length === 1 ? t('Limpar 1 cômodo') : t('Limpar {n} cômodos', { n: escolhidos.length })) : t('Escolha os cômodos')}
                </button>
              </div>
            </section>
          )}

          {r.ajustes.length > 0 && (
            <section className="robo-secao">
              <h3>{t('Ajustes da limpeza')}</h3>
              <p className="sub">{t('Valem para a próxima limpeza, da casa toda ou dos cômodos.')}</p>
              {r.ajustes.map((a) => (
                <div key={a.id} className="robo-ajuste" role="group" aria-label={a.rotulo}>
                  <span>{a.rotulo}</span>
                  <div className="robo-opcoes">
                    {a.opcoes.map(([valor, texto]) => (
                      <button key={valor} aria-pressed={a.valor === valor} className={a.valor === valor ? 'ativo' : ''} disabled={ocupado} onClick={() => a.valor !== valor && mandar(a.id + valor, 'ajuste', { id: a.id, opcao: valor }, `${a.rotulo}: ${texto.toLowerCase()}.`)}>{texto}</button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      {msg && <p className={msg.erro ? 'erro' : 'apagado'} role="status">{msg.texto}</p>}

      {(r.pecas.length > 0 || r.tanques.length > 0) && (
        <section className="robo-secao">
          <h3>{t('Peças e base')}</h3>
          <div className="robo-pecas">
            {r.pecas.map((p) => (
              <div key={p.rotulo} className={`robo-peca ${p.baixo ? 'baixo' : ''}`}>
                <span>{p.rotulo}</span>
                <b>{p.pct}%</b>
                <span className="robo-peca-barra" role="meter" aria-label={p.rotulo} aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${p.pct}%` }} /></span>
              </div>
            ))}
            {r.tanques.map((item) => (
              <div key={item.rotulo} className={`robo-peca ${item.baixo ? 'baixo' : ''}`}>
                <span>{item.rotulo}</span>
                <b>{item.texto}</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function PaginaRobo({ id, escolher }: { id: string | null; escolher: (id: string) => void }) {
  const [d, ler] = useRobos();
  const lista = d?.robos || [];
  const r = lista.find((x) => x.id === id) ?? lista[0];
  return (
    <Tela id="robo">
      <Topo><h2>{t('Robô aspirador')}</h2></Topo>
      {!d ? <Carregando />
        : !d.ok ? <p className="aviso">{t('Não deu para falar com a central: {mensagem}', { mensagem: d.mensagem })}</p>
        : !r ? <p className="apagado">{t('Nenhum robô aspirador à vista. Um administrador conecta o robô em Integrações (a Xiaomi, por exemplo); quem vê cada um segue as permissões.')}</p>
        : (
          <>
            {lista.length > 1 && (
              <div className="robo-comodos robo-escolha" role="group" aria-label={t('Qual robô')}>
                {lista.map((x) => <button key={x.id} aria-pressed={x.id === r.id} className={x.id === r.id ? 'ativo' : ''} onClick={() => escolher(x.id)}>{x.nome}</button>)}
              </div>
            )}
            <div key={r.id} className="robo troca">
              {lista.length === 1 && <p className="apagado impressora-nome">{r.nome}</p>}
              <Painel r={r} recarregar={ler} />
            </div>
          </>
        )}
    </Tela>
  );
}
