// O tradutor da assistente (o núcleo em idiomas.mjs, cópia do src/main, conferida pelo checar). O dicionário
// (textos.json) o Solar copia junto com o pacote, a cada atualização da casa; sem ele, tudo fica em português.
// Cada conversa responde no idioma de quem fala: o que a pessoa escolheu em Meu perfil (moradores.json) ou, sem
// escolha, o do Telegram dela. A mesma forma do src/main/traduzir.mjs, para o regras.mjs servir nos dois.
import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { criarTradutor, idiomaDe, LOCAIS } from './idiomas.mjs';

let textos = {};
try {
  textos = JSON.parse(fs.readFileSync(new URL('./textos.json', import.meta.url), 'utf8'));
} catch {
  // sem o dicionário: português
}
const traduzir = criarTradutor(textos);
const doPedido = new AsyncLocalStorage();
let padrao = () => '';

export function usarIdioma(fn) {
  padrao = fn;
}
export const noIdioma = (idioma, fn) => doPedido.run(idioma, fn);
export const idiomaAgora = () => idiomaDe(doPedido.getStore(), padrao());
export const localAgora = () => LOCAIS[idiomaAgora()];
export const t = (texto, vars) => traduzir(idiomaAgora(), texto, vars);
export const tEm = (idioma, texto, vars) => traduzir(idiomaDe(idioma), texto, vars);
export const nt = (texto) => texto;
// Um texto que chegou pronto (de uma automação): se for uma frase do dicionário, no idioma pedido.
export const tPronto = (idioma, texto) => (Object.prototype.hasOwnProperty.call(textos, texto) ? traduzir(idiomaDe(idioma), texto) : texto);
