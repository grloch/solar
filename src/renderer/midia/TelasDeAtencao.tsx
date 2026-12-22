// As telas do protetor para os aparelhos que pedem olho: cada impressora 3D imprimindo, pausada ou que falhou (com a
// câmera) e cada robô aspirador limpando, voltando, parado no meio ou com erro. Só entram no carrossel enquanto estão
// assim; o estado vem da casa (sem pedido nenhum), e os detalhes são lidos só enquanto há alguma.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icone } from '../comum';
import { useCasa } from '../casa/loja';
import { chamar, type Resposta } from '../solar';

const IMPRESSORA_OLHAR = ['running', 'prepare', 'pause', 'failed'];
const ROBO_OLHAR = ['cleaning', 'returning', 'paused', 'error'];
const DETALHES_MS = 30e3;
const FOTO_MS = 10e3;

interface Impressao {
  vigia: string;
  nome: string;
  status: string;
  statusTexto: string;
  peca: string;
  progresso: number;
  fim: number | null;
  camada: number | null;
  camadas: number | null;
  fase: string | null;
  camera: string | null;
}
interface Robo {
  id: string;
  nome: string;
  estado: string;
  estadoTexto: string;
  bateria: number | null;
  carregando: boolean;
  progresso: number | null;
  tanques: { rotulo: string; texto: string; baixo: boolean }[];
}
export type TelaDeAtencao = { tipo: 'impressora'; i: Impressao } | { tipo: 'robo'; r: Robo };

const hm = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// Lê os detalhes de um canal enquanto a chave (os aparelhos que pedem olho) não está vazia.
function useDetalhes<T>(canal: string, campo: string, chave: string): T[] {
  const [lista, setLista] = useState<T[]>([]);
  useEffect(() => {
    if (!chave) {
      setLista([]);
      return;
    }
    let vivo = true;
    const ler = () =>
      chamar<Resposta & Record<string, T[]>>(canal)
        .then((r) => { if (vivo && r.ok) setLista(r[campo] || []); })
        .catch(() => {});
    ler();
    const t = setInterval(ler, DETALHES_MS);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [canal, campo, chave]);
  return lista;
}

export function useTelasDeAtencao(): TelaDeAtencao[] {
  const casa = useCasa();
  const quais = (dominio: string, estados: string[]) => () =>
    [...casa.itens.values()].filter((i) => i.dominio === dominio && estados.includes(i.estado)).map((i) => `${i.id}=${i.estado}`).sort().join(' ');
  const impressoras = useSyncExternalStore(casa.assinar, quais('impressora', IMPRESSORA_OLHAR));
  const robos = useSyncExternalStore(casa.assinar, quais('vacuum', ROBO_OLHAR));
  const dadosI = useDetalhes<Impressao>('impressora:ler', 'impressoras', impressoras);
  const dadosR = useDetalhes<Robo>('robo:ler', 'robos', robos);
  return [
    ...dadosI.filter((i) => impressoras.includes(i.vigia + '=') && IMPRESSORA_OLHAR.includes(i.status)).map((i) => ({ tipo: 'impressora' as const, i })),
    ...dadosR.filter((r) => robos.includes(r.id + '=') && ROBO_OLHAR.includes(r.estado)).map((r) => ({ tipo: 'robo' as const, r })),
  ];
}

export const chaveDaTela = (t: TelaDeAtencao) => (t.tipo === 'impressora' ? `impressora:${t.i.vigia}` : `robo:${t.r.id}`);

// A câmera da impressora, uma foto a cada 10 s enquanto a tela está à vista.
function Camera({ id }: { id: string }) {
  const [foto, setFoto] = useState('');
  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const pegar = async () => {
      const r = await chamar<Resposta & { foto?: string }>('impressora:foto', id).catch(() => null);
      if (!vivo) return;
      if (r?.ok && r.foto) setFoto(r.foto);
      t = setTimeout(pegar, FOTO_MS);
    };
    void pegar();
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [id]);
  return <div className="protetor-camera">{foto ? <img src={foto} alt="" /> : <Icone nome="impressora" />}</div>;
}

function TelaImpressora({ i }: { i: Impressao }) {
  const falhou = i.status === 'failed';
  const pausada = i.status === 'pause';
  const detalhe = [
    i.fase,
    i.fim && !pausada && !falhou ? `termina às ${hm(i.fim)}` : null,
    i.camada != null && i.camadas ? `camada ${i.camada} de ${i.camadas}` : null,
  ].filter(Boolean);
  return (
    <div className={`protetor-aparelho ${falhou ? 'problema' : pausada ? 'pausado' : ''}`}>
      {i.camera && <Camera id={i.camera} />}
      <div className="protetor-aparelho-texto">
        <small><Icone nome="impressora" /> {i.nome}</small>
        <h2>{i.peca || maiuscula(i.statusTexto)}</h2>
        {falhou ? <p className="protetor-aparelho-estado">A impressão falhou</p> : (
          <>
            <p className="protetor-aparelho-pct">{i.progresso}%{pausada && <span> · pausada</span>}</p>
            <span className={`impressora-barra ${pausada ? 'pausada' : ''}`}><span style={{ width: `${i.progresso}%` }} /></span>
          </>
        )}
        {detalhe.map((d) => <p key={d} className="apagado">{d}</p>)}
      </div>
    </div>
  );
}

function TelaRobo({ r }: { r: Robo }) {
  const erro = r.estado === 'error';
  const avisos = r.tanques.filter((t) => t.baixo).map((t) => `${t.rotulo}: ${t.texto}`);
  return (
    <div className={`protetor-aparelho ${erro ? 'problema' : r.estado === 'paused' ? 'pausado' : ''}`}>
      <div className="protetor-camera"><Icone nome="robo" /></div>
      <div className="protetor-aparelho-texto">
        <small><Icone nome="robo" /> {r.nome}</small>
        <h2>{maiuscula(r.estadoTexto)}</h2>
        {r.progresso != null && !erro && (
          <>
            <p className="protetor-aparelho-pct">{r.progresso}%</p>
            <span className="impressora-barra"><span style={{ width: `${r.progresso}%` }} /></span>
          </>
        )}
        {r.bateria != null && <p className="apagado">Bateria {r.bateria}%{r.carregando ? ', carregando' : ''}</p>}
        {avisos.map((a) => <p key={a} className="protetor-aparelho-estado">{a}</p>)}
      </div>
    </div>
  );
}

export function TelaDoAparelho({ t }: { t: TelaDeAtencao }) {
  return t.tipo === 'impressora' ? <TelaImpressora i={t.i} /> : <TelaRobo r={t.r} />;
}
