// Banheiro dos pets na central: os sensores que a assistente alimenta (evento solar_pet, pacote/assistente/pets.mjs).
// Com eles a central guarda o histórico, o gráfico de uso funciona e as rotinas de aviso rodam sem tela aberta.
import { escrever, ler } from './executor.mjs';

const PREFIXO = 'solar_pet_'; // unique_id: estes sensores não são aparelhos, ficam fora de Dispositivos
export const ehDoPet = (uniqueId) => String(uniqueId || '').startsWith(PREFIXO);
export const ehBanheiro = (uniqueId) => ehDoPet(uniqueId) && uniqueId.endsWith('_estado');
const limpo = (ref) => String(ref).toLowerCase().replace(/[^a-z0-9]/g, '_');
export const sensorDo = (ref, qual) => `sensor.banheiro_${limpo(ref)}_${qual}`;

export function pacoteDosPets(banheiros) {
  const itens = banheiros.map(({ ref, nome }) => {
    const d = 'trigger.event.data';
    const sensor = (qual, rotulo, resto) => ({
      name: `${String(nome || '').replace(/[{}]/g, '').trim() || 'Banheiro'}${rotulo}`, // o nome é um modelo para a central: sem chaves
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
  });
  return `# Gerado pelo Solar quando reconhece um banheiro de pets: não edite.\n${itens.length ? `template: ${JSON.stringify(itens, null, 2)}\n` : ''}`;
}

// Grava para a assistente (pets.json) e para a central. Devolve 'mudou' (a central precisa reler), 'igual' ou
// 'antiga' (a assistente da casa ainda não conhece os pets: fica para depois da atualização).
export async function garantirBanheiros(destino, banheiros) {
  if (!(await ler(destino, 'assistente/pets.mjs'))) return 'antiga';
  const arquivos = { 'pets.json': JSON.stringify({ banheiros }, null, 2) + '\n', 'homeassistant/solar/pets.yaml': pacoteDosPets(banheiros) };
  let mudou = false;
  for (const [arq, novo] of Object.entries(arquivos)) {
    const antes = await ler(destino, arq);
    if (String(antes || '').trim() === novo.trim() || (antes === null && !banheiros.length)) continue;
    await escrever(destino, arq, novo);
    mudou = true;
  }
  return mudou ? 'mudou' : 'igual';
}
