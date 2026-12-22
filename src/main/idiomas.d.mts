// Os tipos do núcleo dos idiomas (idiomas.mjs), para as telas em TypeScript.
export type Idioma = 'en' | 'pt' | 'es';
export const IDIOMAS: Record<Idioma, string>;
export const PADRAO: Idioma;
export const LOCAIS: Record<Idioma, string>;
export function idiomaDe(...pedidos: unknown[]): Idioma;
export function criarTradutor(textos: Record<string, { en?: string; es?: string }>): (idioma: Idioma, texto: string, vars?: Record<string, unknown>) => string;
