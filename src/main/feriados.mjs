// Os feriados estaduais e municipais das cidades que cada morador escolhe em Meu perfil (a busca vem da lista de
// municípios do IBGE). Os dados são do repositório público feriados-brasil (MIT, um arquivo por ano, com a lei de cada
// feriado); ano que ainda não tem arquivo repete as datas do último que tem, e as que dependem da Páscoa (Sexta-feira
// Santa, Corpus Christi, Carnaval) são recalculadas. Tudo fica guardado numa pasta do Solar: baixado uma vez por semana.
// Na agenda, os feriados são uma agenda só: o mesmo feriado em mais de um lugar vira um evento, e o "Onde" diz de onde é.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pascoa } from './agenda.mjs';

const BASE = 'https://raw.githubusercontent.com/joaopbini/feriados-brasil/master/dados/feriados';
const IBGE = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado';
const VALE_MS = 7 * 864e5;
const FALHOU_MS = 30 * 60e3; // sem internet: tenta de novo em meia hora, com o que estiver guardado

// Os dois primeiros dígitos do código do IBGE são o estado.
const UF = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
export const ufDoCodigo = (codigo) => UF[String(codigo).slice(0, 2)] || '';

// Uma cidade escolhida, guardada no moradores.json como "4205407|Florianópolis|SC".
export const CIDADE = /^\d{7}\|[^|]{1,60}\|[A-Z]{2}$/;
export const lerCidade = (s) => {
  const [id, nome, uf] = String(s).split('|');
  return { id, nome, uf };
};

export const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nomeIgual = (s) => semAcento(s).replace(/[^a-z ]/g, ' ').replace(/\b(dia|de|da|do|feira)\b/g, ' ').replace(/\s+/g, ' ').trim();

// "03/04/2026" -> meia-noite daquele dia, na hora daqui.
const dataDe = (s) => {
  const [d, m, a] = String(s).split('/').map(Number);
  return d && m && a ? new Date(a, m - 1, d) : null;
};

// As datas que andam com a Páscoa, para os anos que ainda não têm arquivo.
function movel(nome, ano) {
  const n = nomeIgual(nome);
  const p = pascoa(ano);
  const desloca = n.includes('sexta santa') || n.includes('paixao') ? -2 : n.includes('corpus christi') ? 60 : n.includes('carnaval') ? -47 : n.includes('cinzas') ? -46 : null;
  return desloca == null ? null : new Date(ano, p.getMonth(), p.getDate() + desloca);
}

export function criarFeriados({ pasta, buscar = fetch }) {
  const memoria = new Map(); // chave -> { em, dados, promessa }

  async function guardado(nome, url, limpar) {
    const m = memoria.get(nome);
    if (m?.dados && Date.now() - m.em < VALE_MS) return m.dados;
    if (m?.promessa) return m.promessa;
    const arquivo = path.join(pasta, `${nome}.json`);
    const promessa = (async () => {
      let disco = null;
      try {
        const [texto, info] = await Promise.all([fs.readFile(arquivo, 'utf8'), fs.stat(arquivo)]);
        disco = { em: info.mtimeMs, dados: JSON.parse(texto) };
      } catch {}
      if (disco && Date.now() - disco.em < VALE_MS) return disco.dados;
      if (m?.falhouEm && Date.now() - m.falhouEm < FALHOU_MS) return disco?.dados ?? m.dados ?? null;
      try {
        const r = await buscar(url, { signal: AbortSignal.timeout(60e3) });
        if (r.status === 404) return null; // ano sem arquivo ainda
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const dados = limpar(await r.json());
        await fs.mkdir(pasta, { recursive: true });
        await fs.writeFile(arquivo, JSON.stringify(dados));
        return dados;
      } catch {
        memoria.set(nome, { ...memoria.get(nome), falhouEm: Date.now() });
        return disco?.dados ?? null;
      }
    })();
    memoria.set(nome, { ...m, promessa });
    try {
      const dados = await promessa;
      memoria.set(nome, { em: Date.now(), dados, falhouEm: memoria.get(nome)?.falhouEm });
      return dados;
    } catch {
      memoria.delete(nome);
      return null;
    }
  }

  const municipios = () =>
    guardado('municipios', IBGE, (lista) => lista.map((m) => [String(m['municipio-id']), m['municipio-nome'], m['UF-sigla']]));

  // Os feriados de um ano, só os campos que usamos: [data, nome, descricao, uf, codigo].
  const doAno = (tipo, ano) =>
    guardado(`${tipo}-${ano}`, `${BASE}/${tipo}/json/${ano}.json`, (lista) =>
      (Array.isArray(lista) ? lista : []).map((f) => [f.data, f.nome, f.descricao || '', f.uf || '', f.codigo_ibge ? String(f.codigo_ibge) : '']));

  // O arquivo do ano, ou o do último ano que tem (com as datas trazidas para este).
  async function anoOuAnterior(tipo, ano) {
    for (let a = ano, tentativas = 0; tentativas < 3; a--, tentativas++) {
      const lista = await doAno(tipo, a);
      if (!lista?.length) continue;
      if (a === ano) return lista;
      return lista.map(([data, nome, ...resto]) => {
        const d = dataDe(data);
        const nova = movel(nome, ano) || (d && new Date(ano, d.getMonth(), d.getDate()));
        return [nova ? `${nova.getDate()}/${nova.getMonth() + 1}/${ano}` : data, nome, ...resto];
      });
    }
    return [];
  }

  return {
    // A busca de Meu perfil: as cidades que começam com o texto primeiro, depois as que o contêm.
    async buscar(texto) {
      const texto2 = semAcento(texto).trim();
      if (texto2.length < 2) return [];
      const lista = (await municipios()) || [];
      const [busca, uf] = texto2.split(/\s*[,-]\s*|\s+(?=[a-z]{2}$)/);
      const casa = lista.filter(([, nome, sigla]) => semAcento(nome).includes(busca) && (!uf || sigla.toLowerCase() === uf));
      const comeca = (n) => (semAcento(n).startsWith(busca) ? 0 : 1);
      return casa
        .sort((a, b) => comeca(a[1]) - comeca(b[1]) || a[1].localeCompare(b[1], 'pt-BR'))
        .slice(0, 12)
        .map(([id, nome, sigla]) => ({ id, nome, uf: sigla }));
    },
    // Os feriados das cidades (e dos estados delas) entre de e ate, juntos aos nacionais, um evento por dia e nome.
    async juntar(nacionais, cidades, de, ate) {
      const porNome = new Map();
      const chave = (inicio, nome) => `${inicio}:${nomeIgual(nome)}`;
      const por = (inicio, nome, criar) => {
        const k = chave(inicio, nome);
        if (!porNome.has(k)) porNome.set(k, criar());
        return porNome.get(k);
      };
      for (const e of nacionais) por(e.inicio, e.titulo, () => ({ e, nacional: true, estados: new Set(), cidades: [], leis: [] }));
      if (cidades.length) {
        const codigos = new Map(cidades.map((c) => [c.id, c]));
        const estados = new Set(cidades.map((c) => c.uf));
        for (let ano = new Date(de).getFullYear(); ano <= new Date(ate - 1).getFullYear(); ano++) {
          const [mun, est] = await Promise.all([anoOuAnterior('municipal', ano), anoOuAnterior('estadual', ano)]);
          const usar = (data, nome, descricao, quem) => {
            const d = dataDe(data);
            if (!d) return;
            const inicio = d.getTime();
            if (!(inicio + 864e5 > de && inicio < ate)) return;
            const item = por(inicio, nome, () => ({
              e: { id: `feriados:${inicio}:${nomeIgual(nome)}`, agenda: 'feriados', titulo: nome, inicio, fim: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), diaTodo: true, local: '', descricao: '', cancelado: false, recusado: false, provisorio: false },
              nacional: false, estados: new Set(), cidades: [], leis: [],
            }));
            quem(item);
            if (descricao && !item.leis.includes(descricao)) item.leis.push(descricao);
          };
          for (const [data, nome, descricao, uf] of est) if (estados.has(uf)) usar(data, nome, descricao, (i) => i.estados.add(uf));
          for (const [data, nome, descricao, , codigo] of mun) {
            const c = codigos.get(codigo);
            if (c) usar(data, nome, descricao, (i) => !i.cidades.includes(c.nome) && i.cidades.push(c.nome));
          }
        }
      }
      return [...porNome.values()].map(({ e, nacional, estados, cidades: onde, leis }) => {
        const partes = [];
        if (nacional) partes.push('Nacional');
        if (estados.size) partes.push(`Estadual (${[...estados].join(', ')})`);
        if (onde.length) partes.push(`Municipal (${onde.join(', ')})`);
        // "Aniversário da Cidade" e "Feriado Municipal" dizem de qual cidade são.
        const generico = !nacional && !estados.size && onde.length === 1 && /cidade|municip/.test(semAcento(e.titulo));
        return { ...e, titulo: generico ? `${e.titulo} (${onde[0]})` : e.titulo, local: partes.join(' · '), descricao: leis.join('\n') || e.descricao };
      });
    },
  };
}
