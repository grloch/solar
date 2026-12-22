// Os idiomas do Solar: o mesmo núcleo para as telas (computador e celular), o processo principal e a assistente
// (pacote/assistente/idiomas.mjs é cópia, conferida pelo checar). O texto em português é a chave: o código segue em
// português, e o dicionário (idiomas/textos.json) traz o inglês e o espanhol de cada frase. Inglês é o padrão: quem não
// escolheu em Meu perfil fica com o idioma do aparelho, se for um dos três; senão, inglês.
// Variáveis entram entre chaves: t('Olá, {nome}', { nome }).

export const IDIOMAS = { en: 'English', pt: 'Português', es: 'Español' };
export const PADRAO = 'en';
// Como cada idioma escreve datas, horas e números.
export const LOCAIS = { en: 'en-US', pt: 'pt-BR', es: 'es-ES' };

// O primeiro que for um dos idiomas do Solar ('pt-BR' vale 'pt'); nenhum, inglês.
export function idiomaDe(...pedidos) {
  for (const p of pedidos) {
    const curto = String(p || '').toLowerCase().slice(0, 2);
    if (curto && Object.prototype.hasOwnProperty.call(IDIOMAS, curto)) return curto;
  }
  return PADRAO;
}

// O tradutor de um dicionário ({ 'texto em português': { en, es } }).
export function criarTradutor(textos) {
  return function traduzir(idioma, texto, vars) {
    let s = texto;
    if (idioma !== 'pt') {
      const d = textos[texto];
      if (d && d[idioma]) s = d[idioma];
    }
    if (vars) s = s.replace(/\{(\w+)\}/g, (todo, k) => (vars[k] === undefined || vars[k] === null ? todo : String(vars[k])));
    return s;
  };
}
