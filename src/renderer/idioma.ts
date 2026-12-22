// O idioma das telas (o núcleo e as regras em src/main/idiomas.mjs). Decidido ao abrir, antes de qualquer tela: o que a
// pessoa escolheu em Meu perfil (guardado neste aparelho quando ela entra) ou, sem escolha, o do aparelho. Trocar de
// idioma recarrega as telas, então os textos fixos (listas, menus) podem ser traduzidos já ao carregar.
import textos from '../main/idiomas/textos.json';
import { criarTradutor, idiomaDe, IDIOMAS, LOCAIS, type Idioma } from '../main/idiomas.mjs';

const GUARDADO = 'idioma'; // o escolhido por quem entrou por último neste aparelho ('' = o do aparelho)
const doAparelho = () => (typeof navigator !== 'undefined' ? navigator.languages?.[0] || navigator.language : '');
const guardado = () => {
  try {
    return localStorage.getItem(GUARDADO) || '';
  } catch {
    return '';
  }
};

export const IDIOMA: Idioma = idiomaDe(guardado(), doAparelho());
// O do aparelho, para a opção "Automático" de Meu perfil dizer qual é.
export const IDIOMA_DO_APARELHO: Idioma = idiomaDe(doAparelho());
// Para datas, horas e números (toLocaleDateString, Intl). As horas sempre em 24 h, nos três idiomas: o relógio grande
// e as horas das listas não cabem com o "PM" do inglês.
export const LOCAL = `${LOCAIS[IDIOMA]}-u-hc-h23`;
// A língua em si (a voz do painel, o lang da página), sem o ajuste das horas.
export const LINGUA = LOCAIS[IDIOMA];
// Os dias da semana no idioma desta tela, do domingo ao sábado ('short': dom, Sun; 'narrow': D, S). 4/1/2026 é domingo.
export const diasDaSemana = (forma: 'short' | 'narrow') =>
  Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 4 + i).toLocaleDateString(LOCAL, { weekday: forma }).replace(/\.$/, ''));
export { IDIOMAS, type Idioma };

const traduzir = criarTradutor(textos as Record<string, { en?: string; es?: string }>);
export const t = (texto: string, vars?: Record<string, unknown>) => traduzir(IDIOMA, texto, vars);

// O que chega do Solar (respostas e eventos): todo texto que é uma frase do dicionário sai no idioma desta tela. Cobre
// as listas que o processo principal monta ao carregar (rótulos, estados, etapas), marcadas lá com nt(); o resto ele já
// manda traduzido, pelo idioma de quem pediu.
const dicionario = textos as Record<string, { en?: string; es?: string }>;
// Campos que guardam identificadores, nunca texto: o domínio "impressora", o tipo "aparelho", o estado "fora" ou
// "limpando" também são palavras do dicionário, e traduzidos as telas deixariam de reconhecê-los.
const IDENTIFICADORES = new Set(['id', 'ids', 'dominio', 'dominios', 'tipo', 'estado', 'perfil', 'perfis', 'chave', 'acao', 'modo', 'entidade', 'entity_id', 'icone', 'classe', 'qual', 'origem', 'idioma', 'tema', 'fundo', 'status', 'state', 'valor', 'campo', 'servico', 'aba', 'pagina', 'conjuntos', 'para', 'quem', 'moradorId']);
export function traduzirDados<T>(v: T): T {
  if (IDIOMA === 'pt') return v;
  const andar = (x: unknown): unknown => {
    if (typeof x === 'string') return Object.prototype.hasOwnProperty.call(dicionario, x) ? dicionario[x][IDIOMA] || x : x;
    if (Array.isArray(x)) return x.map(andar);
    if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
      const saida: Record<string, unknown> = {};
      for (const [k, valor] of Object.entries(x)) saida[k] = IDENTIFICADORES.has(k) ? valor : andar(valor);
      return saida;
    }
    return x;
  };
  return andar(v) as T;
}

// Quem entrou (ou o que escolheu em Meu perfil): vale o idioma dele; se for outro que o desta tela, recarrega.
export function seguirIdioma(escolhido: string | null | undefined) {
  const certo = idiomaDe(escolhido, doAparelho());
  try {
    if (escolhido) localStorage.setItem(GUARDADO, escolhido);
    else localStorage.removeItem(GUARDADO);
  } catch {
    // sem armazenamento: fica o do aparelho
  }
  if (certo !== IDIOMA) location.reload();
}

if (typeof document !== 'undefined') document.documentElement.lang = IDIOMA;
