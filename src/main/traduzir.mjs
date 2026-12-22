// O tradutor do processo principal (o núcleo em idiomas.mjs). Cada resposta sai no idioma de quem pediu: o pedido de um
// celular traz o dele (noIdioma, no painel.mjs); o resto segue o da tela do computador, que o main.mjs diz por usarIdioma.
// Os registros (console.log) ficam em português: são para quem cuida do código.
import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { criarTradutor, idiomaDe, LOCAIS } from './idiomas.mjs';

const textos = JSON.parse(fs.readFileSync(new URL('./idiomas/textos.json', import.meta.url), 'utf8'));
const traduzir = criarTradutor(textos);
const doPedido = new AsyncLocalStorage();
let padrao = () => '';

export function usarIdioma(fn) {
  padrao = fn;
}
// Roda fn no idioma de um pedido (o do celular que pediu).
export const noIdioma = (idioma, fn) => doPedido.run(idioma, fn);
export const idiomaAgora = () => idiomaDe(doPedido.getStore(), padrao());
export const localAgora = () => LOCAIS[idiomaAgora()];
export const t = (texto, vars) => traduzir(idiomaAgora(), texto, vars);
// Num idioma escolhido (um aviso para um morador, fora de um pedido).
export const tEm = (idioma, texto, vars) => traduzir(idiomaDe(idioma), texto, vars);
// Marca um texto para o dicionário sem traduzir agora: listas montadas ao carregar (os campos, os perfis), que a tela
// traduz ao mostrar.
export const nt = (texto) => texto;
