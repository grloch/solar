// Computador (só no celular, de administrador), trazido do painel do mordomo: o computador da casa visto de longe.
// Processador, memória, disco e bateria; o que toca nele, com os botões de mídia; e os programas que mais gastam
// (os de mesmo nome juntos), cada um com Encerrar (com confirmação; o que segura o sistema e a casa, não); e a casa
// (a central e a assistente, os contêineres), cada uma com Reiniciar (com confirmação).
import { useCallback, useEffect, useState } from 'react';
import { Carregando, Dialogo, Icone, Msg, Tela, Topo } from '../comum';
import { chamar, useMensagem, type Resposta } from '../solar';

interface Processo { nome: string; cpu: number; memMB: number; quantos: number; podeEncerrar?: boolean }
interface Midia { app: string; titulo: string; artista: string; tocando: boolean; atual: boolean }
type Dados = Resposta & {
  windows?: boolean;
  nome?: string;
  ligadoHaS?: number;
  cpu?: number;
  memoria?: { totalMB: number; usadaMB: number };
  disco?: { totalGB: number; livreGB: number } | null;
  bateria?: { pct: number; carregando: boolean } | null;
  processos?: Processo[];
  midia?: Midia[] | null;
};

interface Servico { id: string; nome: string; estado: string; saude: string; status: string }
const LER_MS = 3000;
const CASA_MS = 15e3;
const comoEsta = (s: Servico) =>
  s.estado !== 'running' ? (s.estado === 'restarting' ? 'Reiniciando' : 'Parado') : s.saude === 'starting' ? 'Ligando' : s.saude === 'unhealthy' ? 'Com problema' : 'Funcionando';

// Os contêineres da casa: o estado de cada um e o Reiniciar, que pede confirmação (a central fica fora um ou dois minutos).
function ACasa({ avisar }: { avisar: (t?: string, tipo?: string) => void }) {
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [reiniciar, setReiniciar] = useState<Servico | null>(null);
  const [indo, setIndo] = useState('');
  const ler = useCallback(() => void chamar<Resposta & { servicos?: Servico[] }>('computador:casa').then((r) => r.ok && setLista(r.servicos || []), () => {}), []);
  useEffect(() => {
    ler();
    const t = setInterval(() => !document.hidden && ler(), CASA_MS);
    return () => clearInterval(t);
  }, [ler]);
  if (!lista?.length) return null;
  const confirmar = async (s: Servico) => {
    setReiniciar(null);
    setIndo(s.id);
    avisar(`Reiniciando: ${s.nome}...`);
    const r = await chamar('computador:reiniciar-servico', s.id).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }) as Resposta);
    setIndo('');
    avisar(r.ok ? `${s.nome}: reiniciada. Pode levar um minuto para tudo voltar.` : r.mensagem, r.ok ? 'ok' : 'erro');
    ler();
  };
  return (
    <section className="pc-casa">
      <h3>A casa</h3>
      <ul>
        {lista.map((s) => (
          <li key={s.id}>
            <span><b>{s.nome}</b><small className={comoEsta(s) === 'Funcionando' ? 'ok' : 'apagado'}>{indo === s.id ? 'Reiniciando...' : comoEsta(s)}</small></span>
            <button disabled={Boolean(indo)} onClick={() => setReiniciar(s)}>Reiniciar</button>
          </li>
        ))}
      </ul>
      {reiniciar && (
        <Dialogo id="pc-reiniciar" titulo={`Reiniciar ${reiniciar.nome}?`} fechar={() => setReiniciar(null)}>
          <p>{reiniciar.id === 'homeassistant' ? 'A central fica fora do ar por um ou dois minutos: as luzes e os aparelhos não respondem nesse meio tempo, e as telas voltam sozinhas.' : 'Os avisos e o bot param por alguns segundos e voltam sozinhos.'}</p>
          <div className="acoes">
            <button onClick={() => setReiniciar(null)}>Cancelar</button>
            <button className="perigo" onClick={() => void confirmar(reiniciar)}>Reiniciar</button>
          </div>
        </Dialogo>
      )}
    </section>
  );
}
const gb = (mb: number) => (mb / 1024).toFixed(1).replace('.', ',');
const ligadoHa = (s: number) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
};

// cheioEBom: a bateria (o perigo é estar vazia); nos outros, o perigo é estar cheio.
function Medidor({ nome, pct, texto, cheioEBom }: { nome: string; pct: number; texto: string; cheioEBom?: boolean }) {
  const uso = cheioEBom ? 100 - pct : pct;
  const nivel = uso >= 85 ? 'alto' : uso >= 70 ? 'medio' : '';
  return (
    <div className="pc-medidor">
      <span className="pc-medidor-nome">{nome}</span>
      <b>{texto}</b>
      <span className={`pc-medidor-barra ${nivel}`} role="meter" aria-label={nome} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></span>
    </div>
  );
}

// O que toca no computador (Spotify, navegador, qualquer app que avisa o Windows), com os botões de mídia.
export function MidiaDoComputador({ midia, avisar }: { midia: Midia[]; avisar: (t?: string, tipo?: string) => void }) {
  const [ocupado, setOcupado] = useState('');
  const atual = midia[0];
  const fazer = async (acao: string) => {
    setOcupado(acao);
    const r = await chamar('computador:acao', acao);
    setOcupado('');
    if (!r.ok) avisar(r.mensagem, 'erro');
  };
  return (
    <section className="pc-midia">
      <h3>Tocando no computador</h3>
      {atual?.titulo ? (
        <p className="pc-midia-musica"><b>{atual.titulo}</b>{atual.artista && <span> · {atual.artista}</span>}<small>{atual.app}{atual.tocando ? '' : ' · pausado'}</small></p>
      ) : <p className="sub">Nada tocando agora.</p>}
      <div className="pc-midia-botoes">
        <button aria-label="Anterior" disabled={Boolean(ocupado)} onClick={() => fazer('anterior')}><Icone nome="anterior" /></button>
        <button aria-label={atual?.tocando ? 'Pausar' : 'Tocar'} disabled={Boolean(ocupado)} onClick={() => fazer('alternar')}><Icone nome={atual?.tocando ? 'pause' : 'play'} /></button>
        <button aria-label="Próxima" disabled={Boolean(ocupado)} onClick={() => fazer('proxima')}><Icone nome="proxima" /></button>
        <button aria-label="Baixar o volume do computador" disabled={Boolean(ocupado)} onClick={() => fazer('volmenos')}><Icone nome="volMenos" /></button>
        <button aria-label="Subir o volume do computador" disabled={Boolean(ocupado)} onClick={() => fazer('volmais')}><Icone nome="volMais" /></button>
        <button aria-label="Tirar ou voltar o som do computador" disabled={Boolean(ocupado)} onClick={() => fazer('mudo')}><Icone nome="mudo" /></button>
      </div>
    </section>
  );
}

export default function PaginaComputador() {
  const [d, setD] = useState<Dados | null>(null);
  const [msg, avisar] = useMensagem();
  const [encerrar, setEncerrar] = useState<Processo | null>(null);
  const [encerrando, setEncerrando] = useState(false);
  const ler = useCallback(async () => {
    const r = await chamar<Dados>('computador:ler').catch((e) => ({ ok: false, mensagem: String(e?.message || e) }) as Dados);
    setD((antes) => (r.ok || !antes?.ok ? r : antes)); // uma leitura que falha não apaga a tela
  }, []);
  useEffect(() => {
    ler();
    const t = setInterval(() => !document.hidden && ler(), LER_MS);
    return () => clearInterval(t);
  }, [ler]);
  const confirmar = async (p: Processo) => {
    setEncerrando(true);
    const r = await chamar('computador:encerrar', p.nome).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }) as Resposta);
    setEncerrando(false);
    setEncerrar(null);
    avisar(r.ok ? `${p.nome} encerrado.` : r.mensagem, r.ok ? 'ok' : 'erro');
    void ler();
  };
  let corpo;
  if (!d) corpo = <Carregando texto="Lendo o computador..." />;
  else if (!d.ok) corpo = <p className="erro">{d.mensagem}</p>;
  else {
    const mem = d.memoria;
    const disco = d.disco;
    corpo = (
      <div className="pc">
        <section className="pc-medidores">
          <Medidor nome="Processador" pct={d.cpu || 0} texto={`${d.cpu || 0}%`} />
          {mem && <Medidor nome="Memória" pct={(100 * mem.usadaMB) / mem.totalMB} texto={`${gb(mem.usadaMB)} de ${gb(mem.totalMB)} GB`} />}
          {disco && <Medidor nome="Disco" pct={(100 * (disco.totalGB - disco.livreGB)) / disco.totalGB} texto={`${disco.livreGB} GB livres`} />}
          {d.bateria && <Medidor nome="Bateria" cheioEBom pct={d.bateria.pct} texto={`${d.bateria.pct}%${d.bateria.carregando ? ', carregando' : ''}`} />}
          <p className="sub">{d.nome}{d.ligadoHaS ? ` · ligado há ${ligadoHa(d.ligadoHaS)}` : ''}</p>
        </section>
        {d.windows && d.midia && <MidiaDoComputador midia={d.midia} avisar={avisar} />}
        <ACasa avisar={avisar} />
        <section className="pc-processos">
          <h3>Programas que mais gastam</h3>
          <table>
            <thead><tr><th>Programa</th><th>CPU</th><th>Memória</th><th><span className="oculto">Encerrar</span></th></tr></thead>
            <tbody>
              {(d.processos || []).map((p) => (
                <tr key={p.nome}><td>{p.nome}{p.quantos > 1 && <small> ({p.quantos})</small>}</td><td>{p.cpu}%</td><td>{p.memMB >= 1024 ? `${gb(p.memMB)} GB` : `${p.memMB} MB`}</td><td>{p.podeEncerrar && <button className="pc-encerrar" aria-label={`Encerrar ${p.nome}`} onClick={() => setEncerrar(p)}>Encerrar</button>}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <Msg m={msg} />
        {encerrar && (
          <Dialogo id="pc-encerrar" titulo={`Encerrar ${encerrar.nome}?`} fechar={() => setEncerrar(null)}>
            <p>{encerrar.quantos > 1 ? `Fecha os ${encerrar.quantos} processos dele` : 'Fecha o programa'} no computador, na hora. O que não foi salvo nele se perde.</p>
            <div className="acoes">
              <button onClick={() => setEncerrar(null)}>Cancelar</button>
              <button className="perigo" disabled={encerrando} onClick={() => void confirmar(encerrar)}>{encerrando ? 'Encerrando...' : 'Encerrar'}</button>
            </div>
          </Dialogo>
        )}
      </div>
    );
  }
  return (
    <Tela id="computador">
      <Topo><h2>Computador</h2></Topo>
      {corpo}
    </Tela>
  );
}
