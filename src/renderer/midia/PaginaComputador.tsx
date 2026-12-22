// Computador (só no celular, de administrador), trazido do painel do mordomo: o computador da casa visto de longe.
// Processador, memória, disco e bateria; o que toca nele, com os botões de mídia; e os programas que mais gastam
// (os de mesmo nome juntos), cada um com Encerrar (com confirmação; o que segura o sistema e a casa, não); e a casa
// (a central e a assistente, os contêineres), cada uma com Reiniciar (com confirmação).
import { useCallback, useEffect, useState } from 'react';
import { Carregando, Dialogo, Icone, Msg, Tela, Topo } from '../comum';
import { chamar, useMensagem, type Resposta } from '../solar';
import { t, LOCAL } from '../idioma';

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
  s.estado !== 'running' ? (s.estado === 'restarting' ? t('Reiniciando') : t('Parado')) : s.saude === 'starting' ? t('Ligando') : s.saude === 'unhealthy' ? t('Com problema') : t('Funcionando');

// Os contêineres da casa: o estado de cada um e o Reiniciar, que pede confirmação (a central fica fora um ou dois minutos).
function ACasa({ avisar }: { avisar: (item?: string, tipo?: string) => void }) {
  const [lista, setLista] = useState<Servico[] | null>(null);
  const [reiniciar, setReiniciar] = useState<Servico | null>(null);
  const [indo, setIndo] = useState('');
  const ler = useCallback(() => void chamar<Resposta & { servicos?: Servico[] }>('computador:casa').then((r) => r.ok && setLista(r.servicos || []), () => {}), []);
  useEffect(() => {
    ler();
    const relogio = setInterval(() => !document.hidden && ler(), CASA_MS);
    return () => clearInterval(relogio);
  }, [ler]);
  if (!lista?.length) return null;
  const confirmar = async (s: Servico) => {
    setReiniciar(null);
    setIndo(s.id);
    avisar(t('Reiniciando: {nome}...', { nome: s.nome }));
    const r = await chamar('computador:reiniciar-servico', s.id).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }) as Resposta);
    setIndo('');
    avisar(r.ok ? t('{nome}: reiniciada. Pode levar um minuto para tudo voltar.', { nome: s.nome }) : r.mensagem, r.ok ? 'ok' : 'erro');
    ler();
  };
  return (
    <section className="pc-casa">
      <h3>{t('A casa')}</h3>
      <ul>
        {lista.map((s) => (
          <li key={s.id}>
            <span><b>{s.nome}</b><small className={comoEsta(s) === 'Funcionando' ? 'ok' : 'apagado'}>{indo === s.id ? t('Reiniciando...') : comoEsta(s)}</small></span>
            <button disabled={Boolean(indo)} onClick={() => setReiniciar(s)}>{t('Reiniciar')}</button>
          </li>
        ))}
      </ul>
      {reiniciar && (
        <Dialogo id="pc-reiniciar" titulo={t('Reiniciar {nome}?', { nome: reiniciar.nome })} fechar={() => setReiniciar(null)}>
          <p>{reiniciar.id === 'homeassistant' ? t('A central fica fora do ar por um ou dois minutos: as luzes e os aparelhos não respondem nesse meio tempo, e as telas voltam sozinhas.') : t('Os avisos e o bot param por alguns segundos e voltam sozinhos.')}</p>
          <div className="acoes">
            <button onClick={() => setReiniciar(null)}>{t('Cancelar')}</button>
            <button className="perigo" onClick={() => void confirmar(reiniciar)}>{t('Reiniciar')}</button>
          </div>
        </Dialogo>
      )}
    </section>
  );
}
const gb = (mb: number) => (mb / 1024).toLocaleString(LOCAL, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ligadoHa = (s: number) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? t('{h} h {m} min', { h, m }) : `${m} min`;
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
export function MidiaDoComputador({ midia, avisar }: { midia: Midia[]; avisar: (item?: string, tipo?: string) => void }) {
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
      <h3>{t('Tocando no computador')}</h3>
      {atual?.titulo ? (
        <p className="pc-midia-musica"><b>{atual.titulo}</b>{atual.artista && <span> · {atual.artista}</span>}<small>{atual.app}{atual.tocando ? '' : t(' · pausado')}</small></p>
      ) : <p className="sub">{t('Nada tocando agora.')}</p>}
      <div className="pc-midia-botoes">
        <button aria-label={t('Anterior')} disabled={Boolean(ocupado)} onClick={() => fazer('anterior')}><Icone nome="anterior" /></button>
        <button aria-label={atual?.tocando ? t('Pausar') : t('Tocar')} disabled={Boolean(ocupado)} onClick={() => fazer('alternar')}><Icone nome={atual?.tocando ? 'pause' : 'play'} /></button>
        <button aria-label={t('Próxima')} disabled={Boolean(ocupado)} onClick={() => fazer('proxima')}><Icone nome="proxima" /></button>
        <button aria-label={t('Baixar o volume do computador')} disabled={Boolean(ocupado)} onClick={() => fazer('volmenos')}><Icone nome="volMenos" /></button>
        <button aria-label={t('Subir o volume do computador')} disabled={Boolean(ocupado)} onClick={() => fazer('volmais')}><Icone nome="volMais" /></button>
        <button aria-label={t('Tirar ou voltar o som do computador')} disabled={Boolean(ocupado)} onClick={() => fazer('mudo')}><Icone nome="mudo" /></button>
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
    const relogio = setInterval(() => !document.hidden && ler(), LER_MS);
    return () => clearInterval(relogio);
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
  if (!d) corpo = <Carregando texto={t('Lendo o computador...')} />;
  else if (!d.ok) corpo = <p className="erro">{d.mensagem}</p>;
  else {
    const mem = d.memoria;
    const disco = d.disco;
    corpo = (
      <div className="pc">
        <section className="pc-medidores">
          <Medidor nome={t('Processador')} pct={d.cpu || 0} texto={`${d.cpu || 0}%`} />
          {mem && <Medidor nome={t('Memória')} pct={(100 * mem.usadaMB) / mem.totalMB} texto={t('{gb} de {gb2} GB', { gb: gb(mem.usadaMB), gb2: gb(mem.totalMB) })} />}
          {disco && <Medidor nome={t('Disco')} pct={(100 * (disco.totalGB - disco.livreGB)) / disco.totalGB} texto={t('{livreGB} GB livres', { livreGB: disco.livreGB })} />}
          {d.bateria && <Medidor nome={t('Bateria')} cheioEBom pct={d.bateria.pct} texto={`${d.bateria.pct}%${d.bateria.carregando ? t(', carregando') : ''}`} />}
          <p className="sub">{d.nome}{d.ligadoHaS ? t(' · ligado há {ligadoHa}', { ligadoHa: ligadoHa(d.ligadoHaS) }) : ''}</p>
        </section>
        {d.windows && d.midia && <MidiaDoComputador midia={d.midia} avisar={avisar} />}
        <ACasa avisar={avisar} />
        <section className="pc-processos">
          <h3>{t('Programas que mais gastam')}</h3>
          <table>
            <thead><tr><th>{t('Programa')}</th><th>CPU</th><th>{t('Memória')}</th><th><span className="oculto">{t('Encerrar')}</span></th></tr></thead>
            <tbody>
              {(d.processos || []).map((p) => (
                <tr key={p.nome}><td>{p.nome}{p.quantos > 1 && <small> ({p.quantos})</small>}</td><td>{p.cpu}%</td><td>{p.memMB >= 1024 ? `${gb(p.memMB)} GB` : `${p.memMB} MB`}</td><td>{p.podeEncerrar && <button className="pc-encerrar" aria-label={t('Encerrar {nome}', { nome: p.nome })} onClick={() => setEncerrar(p)}>{t('Encerrar')}</button>}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <Msg m={msg} />
        {encerrar && (
          <Dialogo id="pc-encerrar" titulo={t('Encerrar {nome}?', { nome: encerrar.nome })} fechar={() => setEncerrar(null)}>
            <p>{encerrar.quantos > 1 ? t('Fecha os {quantos} processos dele no computador, na hora. O que não foi salvo nele se perde.', { quantos: encerrar.quantos }) : t('Fecha o programa no computador, na hora. O que não foi salvo nele se perde.')}</p>
            <div className="acoes">
              <button onClick={() => setEncerrar(null)}>{t('Cancelar')}</button>
              <button className="perigo" disabled={encerrando} onClick={() => void confirmar(encerrar)}>{encerrando ? t('Encerrando...') : t('Encerrar')}</button>
            </div>
          </Dialogo>
        )}
      </div>
    );
  }
  return (
    <Tela id="computador">
      <Topo><h2>{t('Computador')}</h2></Topo>
      {corpo}
    </Tela>
  );
}
