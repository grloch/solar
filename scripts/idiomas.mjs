// Os textos do Solar e o dicionário (src/main/idiomas/textos.json): acha cada frase passada ao tradutor — t('...') e
// nt('...') e tEm(idioma, '...') nas telas, no main e na assistente, T.t("...") no app do Android — e diz o que falta traduzir.
//   node scripts/idiomas.mjs             o resumo (o checar usa conferir())
//   node scripts/idiomas.mjs --faltando  as frases sem inglês ou espanhol, em JSON, para preencher
//   node scripts/idiomas.mjs --sobrando  as do dicionário que nenhum código usa mais
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASTAS = [
  ['src/renderer', /\.(ts|tsx)$/],
  ['src/main', /\.mjs$/],
  ['pacote/assistente', /\.mjs$/],
  ['android/src', /\.java$/],
];
const FORA = /[\\/](dist|node_modules|idiomas)[\\/]/;

function arquivos() {
  const lista = [];
  const andar = (dir, filtro) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (FORA.test(p + path.sep)) continue;
      if (e.isDirectory()) andar(p, filtro);
      else if (filtro.test(e.name) && !/idiomas\.mjs$|traduzir\.mjs$/.test(e.name)) lista.push(p);
    }
  };
  for (const [d, f] of PASTAS) if (fs.existsSync(path.join(raiz, d))) andar(path.join(raiz, d), f);
  return lista;
}

// t('...'), t("..."), t(`...`), tb('...') (frase com destaque), nt('...') (marcada no main, traduzida ao mostrar),
// tEm(x, '...') e T.t("...").
const CHAMADA = /(?:\btEm\([^,()]+,\s*|(?<![\w.])(?:tb|nt|t)\(\s*|\bT\.t\(\s*)(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g;
const literal = (aspas, corpo) => {
  if (aspas === '`') return corpo.replace(/\\`/g, '`').replace(/\\\\/g, '\\');
  return JSON.parse('"' + corpo.replace(/\\'/g, "'").replace(/(^|[^\\])"/g, '$1\\"') + '"');
};

export function textosDoCodigo() {
  const achados = new Map(); // texto -> [onde]
  const problemas = [];
  for (const arq of arquivos()) {
    const fonte = fs.readFileSync(arq, 'utf8');
    for (const m of fonte.matchAll(CHAMADA)) {
      const onde = `${path.relative(raiz, arq)}:${fonte.slice(0, m.index).split('\n').length}`;
      if (m[1] === '`' && m[2].includes('${')) {
        problemas.push(`${onde}: texto com \${...} no tradutor (use {variavel} e o segundo argumento)`);
        continue;
      }
      let texto;
      try {
        texto = literal(m[1], m[2]);
      } catch {
        problemas.push(`${onde}: não deu para ler o texto`);
        continue;
      }
      if (!achados.has(texto)) achados.set(texto, []);
      achados.get(texto).push(onde);
    }
  }
  return { achados, problemas };
}

export function lerDicionario() {
  return JSON.parse(fs.readFileSync(path.join(raiz, 'src/main/idiomas/textos.json'), 'utf8'));
}

// O que o checar confere: nada sem inglês ou espanhol, e as variáveis iguais nas três versões.
export function conferir() {
  const { achados, problemas } = textosDoCodigo();
  const d = lerDicionario();
  const faltando = [];
  const marcas = (s) => (String(s).match(/<\/?(b|i|code|strong|em)>/g) || []).join('');
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const [texto, onde] of achados) {
    const e = d[texto];
    if (!e || !e.en || !e.es) faltando.push(`${onde[0]}: "${texto}"`);
    else if (vars(e.en) !== vars(texto) || vars(e.es) !== vars(texto)) problemas.push(`${onde[0]}: as variáveis de "${texto}" não batem nas traduções`);
    else if (marcas(e.en) !== marcas(texto) || marcas(e.es) !== marcas(texto)) problemas.push(`${onde[0]}: as marcas (<b>, <i>, <code>) de "${texto}" não batem nas traduções`);
  }
  return { total: achados.size, faltando, problemas, sobrando: Object.keys(d).filter((k) => !achados.has(k)) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = conferir();
  if (process.argv.includes('--faltando')) {
    const d = lerDicionario();
    const { achados } = textosDoCodigo();
    const saida = {};
    for (const texto of achados.keys()) if (!d[texto]?.en || !d[texto]?.es) saida[texto] = { en: d[texto]?.en || '', es: d[texto]?.es || '' };
    console.log(JSON.stringify(saida, null, 1));
  } else if (process.argv.includes('--sobrando')) {
    console.log(r.sobrando.join('\n'));
  } else {
    console.log(`${r.total} textos; ${r.faltando.length} sem tradução; ${r.sobrando.length} sobrando no dicionário`);
    for (const p of r.problemas) console.log('problema: ' + p);
    for (const f of r.faltando.slice(0, 30)) console.log('falta: ' + f);
  }
}
