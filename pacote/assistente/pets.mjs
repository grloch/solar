// Banheiro dos pets (caixa de areia da Tuya): a central não traz o estado dele, então a assistente lê a nuvem
// e conta para a central pelo evento solar_pet. Os sensores que escutam vêm do solar/pets.yaml (pacoteDosPets,
// em src/main/banheiro.mjs): é deles que saem o gráfico de uso e as rotinas. Quais são os banheiros da casa
// está no pets.json, que o Solar grava quando reconhece um. Sem as chaves da nuvem, nada acontece.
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

const memorias = new Map();
let nuvem = null;
let falhando = false;

async function volta() {
  for (const { ref } of lerJson('pets.json', {}).banheiros || []) {
    nuvem ||= criarNuvem(process.env);
    const [p, naRede] = await Promise.all([nuvem.propriedades(ref), nuvem.naRede(ref)]);
    const { memoria, evento } = passo(memorias.get(ref), { naRede, p }, Date.now());
    // Só guarda o que a central recebeu: se ela estiver reiniciando, a visita vai na próxima volta.
    if (evento) await ha('events/solar_pet', { metodo: 'POST', corpo: { ref, ...evento } });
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
