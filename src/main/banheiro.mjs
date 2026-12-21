// Banheiro e pote dos pets na central: os sensores que a assistente alimenta (eventos solar_pet e solar_pote,
// pacote/assistente/pets.mjs). Com eles a central guarda o histórico, os gráficos de uso funcionam e as rotinas de
// aviso rodam sem tela aberta.
import { escrever, ler } from './executor.mjs';

const PREFIXO = 'solar_pet_'; // unique_id: estes sensores não são aparelhos, ficam fora de Dispositivos
export const ehDoPet = (uniqueId) => String(uniqueId || '').startsWith(PREFIXO);
export const ehBanheiro = (uniqueId) => ehDoPet(uniqueId) && uniqueId.endsWith('_estado');
const limpo = (ref) => String(ref).toLowerCase().replace(/[^a-z0-9]/g, '_');
export const sensorDo = (ref, qual) => `sensor.banheiro_${limpo(ref)}_${qual}`;
export const ehPote = (uniqueId) => ehDoPet(uniqueId) && uniqueId.endsWith('_refeicao');
export const sensorDoPote = (ref, qual) => `sensor.pote_${limpo(ref)}_${qual}`;
const nomeDe = (nome, outro) => String(nome || '').replace(/[{}]/g, '').trim() || outro; // o nome é um modelo para a central: sem chaves

// O pote: a última refeição (com as porções e a próxima programada) e as somas. A central só conta a refeição e o
// problema mais novos que o último que contou (o "ultima" de cada soma): a assistente repete o que viu, e a primeira
// notícia só marca o ponto de partida.
function sensoresDoPote({ ref, nome }) {
  const d = 'trigger.event.data';
  const sensor = (qual, rotulo, resto) => ({ name: `${nomeDe(nome, 'Pote')}${rotulo}`, unique_id: `${PREFIXO}${limpo(ref)}_${qual}`, default_entity_id: sensorDoPote(ref, qual), ...resto });
  const quando = (campo) => `{{ as_datetime(${d}.${campo} / 1000).isoformat() if ${d}.${campo} else none }}`;
  const novo = (campo) => `(this.attributes.get('ultima') is not none and ${d}.${campo} | int(0) > this.attributes.get('ultima') | int(0))`;
  const ultima = (campo) => `{{ [${d}.${campo} | int(0), this.attributes.get('ultima', 0) | int(0)] | max }}`;
  return {
    triggers: [{ trigger: 'event', event_type: 'solar_pote', event_data: { ref } }],
    sensor: [
      sensor('refeicao', ': última refeição', {
        icon: 'mdi:food-drumstick',
        device_class: 'timestamp',
        state: quando('refeicao_em'),
        attributes: {
          lido_em: '{{ now().isoformat() }}',
          na_rede: `{{ ${d}.na_rede }}`,
          porcoes: `{{ ${d}.porcoes }}`,
          na_mao: `{{ ${d}.na_mao }}`,
          proxima: quando('proxima_em'),
          proxima_porcoes: `{{ ${d}.proxima_porcoes }}`,
          situacao: `{{ ${d}.situacao }}`,
          bateria: `{{ ${d}.bateria }}`,
          // O último problema na entrega (a rotina de aviso ouve a mudança deste).
          problema_em: `{{ [${d}.problema_em | int(0), this.attributes.get('problema_em', 0) | int(0)] | max }}`,
          motivo: `{{ ${d}.motivo if ${d}.problema_em | int(0) > this.attributes.get('problema_em', 0) | int(0) else this.attributes.get('motivo', '') }}`,
        },
      }),
      // Só crescem: a central guarda as somas por hora para sempre (os gráficos longos).
      sensor('refeicoes', ': refeições', { icon: 'mdi:food-drumstick', state_class: 'total_increasing', state: `{{ this.state | int(0) + (1 if ${novo('refeicao_em')} else 0) }}`, attributes: { ultima: ultima('refeicao_em') } }),
      sensor('porcoes', ': porções', { icon: 'mdi:food-drumstick', state_class: 'total_increasing', state: `{{ this.state | int(0) + (${d}.porcoes | int(0) if ${novo('refeicao_em')} else 0) }}`, attributes: { ultima: ultima('refeicao_em') } }),
      sensor('problemas', ': problemas na entrega', {
        icon: 'mdi:alert',
        state_class: 'total_increasing',
        state: `{{ this.state | int(0) + (1 if ${novo('problema_em')} else 0) }}`,
        attributes: { ultima: ultima('problema_em'), motivo: `{{ ${d}.motivo if ${novo('problema_em')} else this.attributes.get('motivo', '') }}` },
      }),
    ],
  };
}

export function pacoteDosPets(banheiros, potes = []) {
  const itens = banheiros.map(({ ref, nome }) => {
    const d = 'trigger.event.data';
    const sensor = (qual, rotulo, resto) => ({
      name: `${nomeDe(nome, 'Banheiro')}${rotulo}`,
      unique_id: `${PREFIXO}${limpo(ref)}_${qual}`,
      default_entity_id: sensorDo(ref, qual),
      ...resto,
    });
    const soma = (o) => `{{ this.state | int(0) + (1 if ${d}.${o} else 0) }}`;
    return {
      triggers: [{ trigger: 'event', event_type: 'solar_pet', event_data: { ref } }],
      sensor: [
        sensor('estado', '', {
          icon: 'mdi:cat',
          state: `{{ ${d}.estado }}`,
          attributes: {
            lido_em: '{{ now().isoformat() }}',
            limpezas: `{{ ${d}.limpezas }}`,
            areia: `{{ ${d}.areia }}`,
            // Com a casa desligada ninguém viu o gato: se a caixa limpou nesse tempo, ele usou. Na dúvida, conta de agora.
            ultima_visita: `{% set antes = this.attributes.get('ultima_visita') %}{{ now().isoformat() if ${d}.visitou or not antes or (${d}.lacuna and this.attributes.get('limpezas') != ${d}.limpezas) else antes }}`,
          },
        }),
        sensor('alarme', ': alarme', { icon: 'mdi:alert', state: `{{ ${d}.alarme | int(0) }}` }),
        // Só crescem: a central guarda as somas por hora para sempre (os gráficos longos).
        sensor('visitas', ': visitas', { icon: 'mdi:cat', state_class: 'total_increasing', state: soma('visitou') }),
        sensor('limpezas', ': limpezas', { icon: 'mdi:broom', state_class: 'total_increasing', state: soma('limpou') }),
      ],
    };
  }).concat(potes.map(sensoresDoPote));
  return `# Gerado pelo Solar quando reconhece um banheiro ou um pote dos pets: não edite.\n${itens.length ? `template: ${JSON.stringify(itens, null, 2)}\n` : ''}`;
}

// Grava para a assistente (pets.json) e para a central. Devolve 'mudou' (a central precisa reler), 'igual' ou
// 'antiga' (a assistente da casa ainda não conhece os pets, ou o pote: fica para depois da atualização).
export async function garantirPets(destino, { banheiros = [], potes = [] }) {
  const assistente = await ler(destino, 'assistente/pets.mjs');
  if (!assistente || (potes.length && !assistente.includes('solar_pote'))) return 'antiga';
  const arquivos = { 'pets.json': JSON.stringify({ banheiros, potes }, null, 2) + '\n', 'homeassistant/solar/pets.yaml': pacoteDosPets(banheiros, potes) };
  let mudou = false;
  for (const [arq, novo] of Object.entries(arquivos)) {
    const antes = await ler(destino, arq);
    if (String(antes || '').trim() === novo.trim() || (antes === null && !banheiros.length && !potes.length)) continue;
    await escrever(destino, arq, novo);
    mudou = true;
  }
  return mudou ? 'mudou' : 'igual';
}
