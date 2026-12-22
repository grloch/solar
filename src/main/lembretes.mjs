// Lembretes das tarefas pelo Telegram. O Solar grava os de cada morador na casa (lembretes/<id>.json); a assistente
// (pacote/assistente/lembretes.mjs) confere a cada 30 s e manda, na hora, pelo bot, para o Telegram dele. Sem
// nada de segredo: só o texto da tarefa e a hora. Concluir a tarefa tira os lembretes dela.
import crypto from 'node:crypto';
import { t } from './traduzir.mjs';

export const arquivoDe = (moradorId) => `lembretes/${String(moradorId).replace(/[^a-z0-9]/gi, '')}.json`;
const MAX = 200;

// Só o que a assistente entende, sem os que passaram há mais de um dia.
export function limpar(d, agora = Date.now()) {
  const lista = Array.isArray(d?.lembretes) ? d.lembretes : [];
  return {
    lembretes: lista
      .filter((l) => l && typeof l.id === 'string' && typeof l.tarefa === 'string' && !Number.isNaN(Date.parse(l.quando)) && Date.parse(l.quando) > agora - 86_400_000)
      .map((l) => ({ id: l.id, tarefa: l.tarefa, texto: String(l.texto || '').slice(0, 500), quando: new Date(l.quando).toISOString() }))
      .sort((a, b) => a.quando.localeCompare(b.quando))
      .slice(0, MAX),
  };
}

// "2026-12-21T14:30" (a hora daqui, como vem do campo da tela) ou um instante ISO.
function instante(quando) {
  const data = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(quando || '')) ? new Date(`${quando}:00`) : new Date(String(quando || ''));
  if (Number.isNaN(data.getTime())) throw new Error(t('Hora do lembrete inválida.'));
  return data.toISOString();
}

// Os lembretes de uma tarefa passam a ser estes (quandos: as horas). Os das outras tarefas ficam.
export function daTarefa(d, tarefa, texto, quandos, agora = Date.now()) {
  const id = String(tarefa || '');
  if (!id) throw new Error(t('Tarefa desconhecida.'));
  const novos = [...new Set((quandos || []).map(instante))].map((quando) => {
    if (Date.parse(quando) < agora - 60_000) throw new Error(t('O lembrete precisa ser para depois de agora.'));
    return { id: crypto.randomUUID(), tarefa: id, texto: String(texto || '').slice(0, 500), quando };
  });
  return limpar({ lembretes: [...limpar(d, agora).lembretes.filter((l) => l.tarefa !== id), ...novos] }, agora);
}
export const semTarefa = (d, tarefa) => limpar({ lembretes: limpar(d).lembretes.filter((l) => l.tarefa !== String(tarefa)) });
// Por tarefa, para a tela: id da tarefa -> as horas (ISO), as que ainda não passaram.
export function porTarefa(d, agora = Date.now()) {
  const m = {};
  for (const l of limpar(d, agora).lembretes) if (Date.parse(l.quando) > agora) (m[l.tarefa] ||= []).push(l.quando);
  return m;
}
