// A barra de cima do celular, no lugar do nome da casa: um recado de cada vez, trocando a cada 8 s. Primeiro o que pede
// atenção (porta aberta, pilha fraca, a areia), depois o compromisso que está acontecendo ou começa em até 1 hora e as
// impressoras e robôs em andamento. Sem recado, o nome da página aberta (na Casa, nada).
import { useEffect, useMemo, useState } from 'react';
import { Icone, type NomeIcone } from '../comum';
import { useAtencao } from '../casa/atencao';
import { useAgenda, useAgora } from '../agenda/dados';
import { useTelasDeAtencao } from './TelasDeAtencao';
import { t, LOCAL } from '../idioma';

const TROCA_MS = 8e3;
const LOGO_MS = 60 * 60e3;

interface Recado { id: string; icone: NomeIcone; texto: string; urgente?: boolean }

const hm = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });
const emQuanto = (ms: number) => {
  const min = Math.max(1, Math.round(ms / 60e3));
  return min < 60 ? t('em {min} min', { min }) : t('em 1 h');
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
        texto: e.inicio <= agoraMs ? t('Agora: {titulo}, até {hm}', { titulo: e.titulo, hm: hm(e.fim) }) : `${e.titulo} ${emQuanto(e.inicio - agoraMs)}`,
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
    ...aparelhos.map((item): Recado =>
      item.tipo === 'impressora'
        ? { id: `im:${item.i.vigia}`, icone: 'impressora', texto: item.i.status === 'failed' ? t('{nome}: a impressão falhou', { nome: item.i.nome }) : `${item.i.peca || item.i.nome}: ${item.i.progresso}%${item.i.fim && item.i.status === 'running' ? t(', termina às {hm}', { hm: hm(item.i.fim) }) : item.i.status === 'pause' ? t(', pausada') : ''}`, urgente: item.i.status === 'failed' }
        : { id: `ro:${item.r.id}`, icone: 'robo', texto: `${item.r.nome}: ${item.r.estadoTexto}${item.r.progresso != null ? `, ${item.r.progresso}%` : ''}`, urgente: item.r.estado === 'error' },
    ),
  ];
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (recados.length < 2) return;
    const relogio = setInterval(() => setVez((v) => v + 1), TROCA_MS);
    return () => clearInterval(relogio);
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
