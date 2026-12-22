// Lembretes das tarefas (página Hoje do Solar): o Solar grava os de cada morador em lembretes/<id>.json, na pasta da
// casa; aqui, a cada 30 s, o que chegou na hora vai pelo Telegram para o morador. O que já foi mandado fica em
// lembretes-enviados.json (nos dados da assistente), para não repetir quando ela reinicia. Lembrete que passou da
// hora com a assistente desligada ainda vai, avisando o atraso, até 12 horas depois; mais velho que isso, não.
import fs from 'node:fs';
import path from 'node:path';
import { PASTA, gravarDados, lerDados, moradores, registrar } from './casa.mjs';
import { t } from './traduzir.mjs';

const ATE_MS = 12 * 3_600_000;
const GUARDAR_MS = 3 * 86_400_000;

const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: process.env.TZ || undefined });

// O texto do lembrete (exportado para o teste).
export function mensagem(l, agora = Date.now()) {
  const atraso = agora - Date.parse(l.quando) > 5 * 60_000 ? t(' (era para as {v})', { v: hora(l.quando) }) : '';
  return `Lembrete: ${l.texto}${atraso}`;
}

// O que mandar agora: os lembretes na hora (ou atrasados até ATE_MS) que ainda não foram. Devolve [lembrete].
export function vencidos(lista, enviados, agora = Date.now()) {
  return (Array.isArray(lista) ? lista : []).filter((l) => {
    const instante = Date.parse(l?.quando);
    return l?.id && !Number.isNaN(instante) && instante <= agora && agora - instante <= ATE_MS && !enviados[l.id];
  });
}

function conferir(avisar) {
  const enviados = lerDados('lembretes-enviados.json', {});
  const agora = Date.now();
  let mudou = false;
  for (const m of moradores()) {
    let d = null;
    try {
      d = JSON.parse(fs.readFileSync(path.join(PASTA, 'lembretes', `${String(m.id).replace(/[^a-z0-9]/gi, '')}.json`), 'utf8'));
    } catch {
      continue;
    }
    for (const l of vencidos(d?.lembretes, enviados, agora)) {
      avisar(m.id, () => mensagem(l, agora));
      enviados[l.id] = agora;
      mudou = true;
    }
  }
  for (const [id, em] of Object.entries(enviados))
    if (agora - em > GUARDAR_MS) {
      delete enviados[id];
      mudou = true;
    }
  if (mudou) gravarDados('lembretes-enviados.json', enviados);
}

// O bot só entra aqui (telegram.mjs liga a fila ao carregar): assim o teste lê as funções de cima sem ele.
export async function iniciarLembretes() {
  const { avisar } = await import('./telegram.mjs');
  const vez = () => {
    try {
      conferir(avisar);
    } catch (e) {
      registrar('lembretes:', e.message);
    }
  };
  setInterval(vez, 30_000);
  vez();
}
