// Banheiro e pote dos pets (caixa de areia e pote de ração da Tuya): a central não traz o estado deles, então a
// assistente lê a nuvem e conta para a central pelos eventos solar_pet (banheiro) e solar_pote. Os sensores que
// escutam vêm do solar/pets.yaml (pacoteDosPets, em src/main/banheiro.mjs): é deles que saem os gráficos de uso e
// as rotinas. Quais são os aparelhos da casa está no pets.json, que o Solar grava quando reconhece um. Sem as
// chaves da nuvem, nada acontece.
import { ha, lerJson, registrar } from './casa.mjs';
import { criarNuvem, temNuvem } from './tuya.mjs';

const INTERVALO = Number(process.env.PETS_INTERVALO || 30) * 1000;
const REPETIR_MS = 5 * 60e3; // sem novidade, conta assim mesmo: a central sabe que a leitura está em dia
const VISITA_MAX_MS = 30 * 60e3; // mais que isso em "gato dentro" é a balança travada (areia nova pesa)
const ESTADOS = { satnd_by: 'pronta', stand_by: 'pronta', clumping: 'secando', cleaning: 'limpando', sleeping: 'soneca', weighing: 'pesando', cat_inside: 'gato' }; // "satnd_by": a Tuya escreve assim

// Uma leitura depois da outra: o que ficou na memória e o que contar para a central (null: nada).
// lacuna: ninguém estava olhando antes (a casa ligou agora ou a nuvem ficou fora).
export function passo(antes, { naRede, p }, agora) {
  const estado = naRede ? ESTADOS[p.state] || String(p.state || 'pronta') : 'offline';
  const lacuna = !antes || agora - antes.lidoEm > REPETIR_MS;
  const mudou = !antes || antes.estado !== estado;
  const desde = mudou || lacuna ? agora : antes.desde;
  const visitou = !lacuna && mudou && antes.estado === 'gato' && estado !== 'offline' && agora - antes.desde <= VISITA_MAX_MS;
  const limpou = !lacuna && mudou && estado === 'limpando' && antes.estado !== 'offline';
  const dados = { estado, limpezas: Number(p.cleaning_count) || 0, areia: String(p.volume || ''), alarme: Number(p.alarm) || 0 };
  const resumo = JSON.stringify(dados);
  const contar = lacuna || resumo !== antes.resumo || agora - antes.contadoEm >= REPETIR_MS;
  return {
    memoria: { estado, desde, lidoEm: agora, resumo, contadoEm: contar ? agora : antes.contadoEm },
    evento: contar ? { ...dados, visitou, limpou, lacuna } : null,
  };
}

// Pote: a programação do app (meal_plan2) são 4 bytes em hex por horário: os dias (um bit para cada, segunda no
// primeiro; 7f = todos), a hora e o minuto (lidos como texto: "12" "30" = 12:30), as porções no 1º dígito e
// ligado (1) ou desligado (0) no 2º. Ex.: 7f0900117f123011 = 09:00 e 12:30, 1 porção, ligados.
export function planoDoPote(texto) {
  const texto2 = String(texto || '');
  const lista = [];
  for (let i = 0; i + 8 <= texto2.length; i += 8) {
    const e = texto2.slice(i, i + 8);
    const [dias, h, m] = [parseInt(e.slice(0, 2), 16), Number(e.slice(2, 4)), Number(e.slice(4, 6))];
    if (!(h < 24 && m < 60) || Number.isNaN(dias)) continue;
    lista.push({ dias, h, m, porcoes: parseInt(e[6], 16) || 1, ligado: e[7] === '1' });
  }
  return lista;
}
export function lerRegistro(r) {
  try {
    if (typeof r === 'string') r = JSON.parse(r);
  } catch {
    r = null;
  }
  return Number(r?.time) > 0 ? { em: Number(r.time) * 1000, porcoes: Number(r.value) || 1, naMao: Number(r.type) === 1 } : null;
}
// Os horários ligados entre de e ate (ms), na hora local, em ordem.
export function horariosEntre(plano, de, ate) {
  const saida = [];
  const d0 = new Date(de);
  for (let k = 0; ; k++) {
    const dia = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + k);
    if (dia.getTime() > ate) break;
    const bit = 1 << ((dia.getDay() + 6) % 7); // segunda no primeiro bit
    for (const x of plano) {
      if (!x.ligado || !(x.dias & bit)) continue;
      const em = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), x.h, x.m).getTime();
      if (em >= de && em <= ate) saida.push({ em, porcoes: x.porcoes });
    }
  }
  return saida.sort((a, b) => a.em - b.em);
}

const ATRASO_MS = 20 * 60e3; // o pote tem esse tempo para soltar a ração de um horário ligado (como o mordomo)
const FOLGA_MS = 2 * 60e3; // o relógio do pote pode estar um pouco adiantado
// Uma leitura do pote: o que contar para a central. A central só conta a refeição e o problema que ainda não viu
// (guarda o último de cada), então repetir não conta duas vezes, nem depois de a assistente reiniciar.
export function passoPote(antes, { naRede, p }, agora) {
  const plano = planoDoPote(p.meal_plan2);
  const refeicao = lerRegistro(p.feed_record);
  // O último horário ligado que já devia ter soltado; se não houve refeição depois dele, é problema.
  const devido = horariosEntre(plano, agora - 24 * 3600e3, agora - ATRASO_MS).pop();
  const perdeu = devido && (!refeicao || refeicao.em < devido.em - FOLGA_MS);
  const proxima = horariosEntre(plano, agora, agora + 8 * 24 * 3600e3)[0];
  const dados = {
    na_rede: Boolean(naRede),
    refeicao_em: refeicao?.em || 0,
    porcoes: refeicao?.porcoes || 0,
    na_mao: Boolean(refeicao?.naMao),
    problema_em: perdeu ? devido.em : 0,
    motivo: perdeu ? (naRede ? 'nao_soltou' : 'sem_rede') : '',
    proxima_em: proxima?.em || 0,
    proxima_porcoes: proxima?.porcoes || 0,
    situacao: String(p.feed_state || ''),
    bateria: p.battery_value === undefined ? -1 : Number(p.battery_value) || 0,
  };
  const resumo = JSON.stringify(dados);
  const lacuna = !antes || agora - antes.lidoEm > REPETIR_MS;
  const contar = lacuna || resumo !== antes.resumo || agora - antes.contadoEm >= REPETIR_MS;
  return { memoria: { lidoEm: agora, resumo, contadoEm: contar ? agora : antes.contadoEm }, evento: contar ? dados : null };
}

const memorias = new Map();
let nuvem = null;
let falhando = false;

async function volta() {
  const { banheiros = [], potes = [] } = lerJson('pets.json', {});
  const aparelhos = [...banheiros.map((b) => [b.ref, passo, 'solar_pet']), ...potes.map((b) => [b.ref, passoPote, 'solar_pote'])];
  for (const [ref, fn, tipo] of aparelhos) {
    nuvem ||= criarNuvem(process.env);
    const [p, naRede] = await Promise.all([nuvem.propriedades(ref), nuvem.naRede(ref)]);
    const { memoria, evento } = fn(memorias.get(ref), { naRede, p }, Date.now());
    // Só guarda o que a central recebeu: se ela estiver reiniciando, a novidade vai na próxima volta.
    if (evento) await ha(`events/${tipo}`, { metodo: 'POST', corpo: { ref, ...evento } });
    memorias.set(ref, memoria);
  }
}

export function iniciarPets() {
  if (!temNuvem(process.env)) return;
  const laco = async () => {
    try {
      await volta();
      falhando = false;
    } catch (e) {
      if (!falhando) registrar('pets:', e.message);
      falhando = true;
    }
    setTimeout(laco, falhando ? INTERVALO * 4 : INTERVALO);
  };
  laco();
}
