// A barra de cima do celular, no lugar do nome da casa: um recado de cada vez, trocando a cada 8 s. Primeiro o que pede
// atenção (porta aberta, pilha fraca, a areia), depois o compromisso que está acontecendo ou começa em até 1 hora e as
// impressoras e robôs em andamento. Sem recado, o nome da página aberta (na Casa, nada).
import { useEffect, useMemo, useState } from 'react';
import { Icone, type NomeIcone } from '../comum';
import { useAtencao } from '../casa/atencao';
import { useAgenda, useAgora } from '../agenda/dados';
import { useTelasDeAtencao } from './TelasDeAtencao';

const TROCA_MS = 8e3;
const LOGO_MS = 60 * 60e3;

interface Recado { id: string; icone: NomeIcone; texto: string; urgente?: boolean }

const hm = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const emQuanto = (ms: number) => {
  const min = Math.max(1, Math.round(ms / 60e3));
  return min < 60 ? `em ${min} min` : 'em 1 h';
};

function useCompromissos(): Recado[] {
  const agora = useAgora();
  const dia = new Date(agora);
  dia.setHours(0, 0, 0, 0);
  const de = dia.getTime();
  const { dados } = useAgenda(de, de + 2 * 864e5);
  return useMemo(() => {
    const eventos = (dados?.eventos || []).filter((e) => !e.diaTodo && !e.cancelado && !e.recusado);
    const agoraMs = Date.now();
    return eventos
      .filter((e) => e.fim > agoraMs && e.inicio - agoraMs < LOGO_MS)
      .sort((a, b) => a.inicio - b.inicio)
      .slice(0, 2)
      .map((e) => ({
        id: `ev:${e.id}`,
        icone: 'agenda' as const,
        texto: e.inicio <= agoraMs ? `Agora: ${e.titulo}, até ${hm(e.fim)}` : `${e.titulo} ${emQuanto(e.inicio - agoraMs)}`,
        urgente: e.inicio > agoraMs && e.inicio - agoraMs <= 10 * 60e3,
      }));
    // agora muda de minuto em minuto: refaz junto
  }, [dados, agora]);
}

export default function Recados({ pagina }: { pagina: string }) {
  const atencao = useAtencao();
  const compromissos = useCompromissos();
  const aparelhos = useTelasDeAtencao();
  const recados: Recado[] = [
    ...atencao.map((a) => ({ id: `at:${a.id}`, icone: a.icone as NomeIcone, texto: a.detalhe ? `${a.texto}: ${a.detalhe}` : a.texto, urgente: a.urgente })),
    ...compromissos,
    ...aparelhos.map((t): Recado =>
      t.tipo === 'impressora'
        ? { id: `im:${t.i.vigia}`, icone: 'impressora', texto: t.i.status === 'failed' ? `${t.i.nome}: a impressão falhou` : `${t.i.peca || t.i.nome}: ${t.i.progresso}%${t.i.fim && t.i.status === 'running' ? `, termina às ${hm(t.i.fim)}` : t.i.status === 'pause' ? ', pausada' : ''}`, urgente: t.i.status === 'failed' }
        : { id: `ro:${t.r.id}`, icone: 'robo', texto: `${t.r.nome}: ${t.r.estadoTexto}${t.r.progresso != null ? `, ${t.r.progresso}%` : ''}`, urgente: t.r.estado === 'error' },
    ),
  ];
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (recados.length < 2) return;
    const t = setInterval(() => setVez((v) => v + 1), TROCA_MS);
    return () => clearInterval(t);
  }, [recados.length]);
  const r = recados.length ? recados[vez % recados.length] : null;
  if (!r) return <span className="recados">{pagina}</span>;
  return (
    <span className="recados" role="status">
      <span key={r.id} className={`recado ${r.urgente ? 'urgente' : ''}`}>
        <Icone nome={r.icone} />
        <span>{r.texto}</span>
      </span>
      {recados.length > 1 && <small>{(vez % recados.length) + 1}/{recados.length}</small>}
    </span>
  );
}
