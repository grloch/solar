// Os segredos da casa chegam cifrados (cofre.mjs): os do .env, pelo ambiente, e os de cada morador, nos arquivos.
// A chave vem do Solar ao ligar a assistente (SOLAR_CHAVE) e sai do ambiente na hora, para não passar aos programas
// que a assistente chama. Este módulo vem antes de todos (main.mjs e casa.mjs): os outros leem o ambiente ao carregar.
import { chaveDe, decifrar, cifrado } from './cofre.mjs';

export const CHAVE = chaveDe(process.env.SOLAR_CHAVE);
delete process.env.SOLAR_CHAVE;

for (const [k, v] of Object.entries(process.env)) {
  if (!cifrado(v)) continue;
  try {
    process.env[k] = decifrar(v, CHAVE);
  } catch {
    delete process.env[k];
    console.log(`${k}: não abriu (a assistente foi ligada sem a chave do Solar); fica de fora`);
  }
}

// O arquivo de segredos de um morador (texto), aberto; sem abrir, nenhum segredo.
export function abrir(texto) {
  try {
    return decifrar(texto, CHAVE);
  } catch {
    return '';
  }
}
