// Pote de ração e caixa de areia da Tuya: a central não traz esses aparelhos inteiros, então o Solar fala
// com a nuvem da Tuya (tuya.mjs) e os mostra em Dispositivos como os outros. Sem as chaves da nuvem, não
// aparecem. O Solar reconhece cada um pelo que ele informa, nunca por identificador fixo.
import { criarNuvem, temNuvem } from './tuya.mjs';
import { t, nt } from './traduzir.mjs';

const NOVO_MS = 20000; // leitura mais nova que isso não é repetida
const TENTAR_MS = 10 * 60e3; // a nuvem recusou: espera antes de tentar reconhecer de novo
const PORCOES = [1, 2, 3];

export function tipoPeloQueInforma(p) {
  if ('manual_feed' in p) return 'pote';
  if ('cleaning_count' in p && 'clean' in p) return 'caixa';
  return '';
}

// Alarmes da caixa: um bit para cada.
const ALARMES = [nt('Lixeira cheia'), nt('Reservatório de areia'), nt('Tampa aberta'), nt('Motor travado'), nt('Proteção do gato')];
const ESTADOS = { satnd_by: 'pronta', stand_by: 'pronta', clumping: 'secando', cleaning: 'limpando', sleeping: 'soneca', weighing: 'pesando', cat_inside: 'gato' }; // "satnd_by": a Tuya escreve assim

// Nível da areia (campo "volume", que a Tuya não documenta).
const AREIA = { full: nt('Cheia'), half: nt('Pela metade'), middle: nt('Pela metade'), low: nt('Baixa'), lack: nt('Faltando'), empty: nt('Vazia') };

export function lerPote(p) {
  let r = p.feed_record;
  try {
    if (typeof r === 'string') r = JSON.parse(r);
  } catch {
    r = null;
  }
  const refeicao = Number(r?.time) > 0 ? { em: Number(r.time) * 1000, porcoes: Number(r.value) || 1 } : null;
  return { estado: 'pronto', pet: { refeicao } };
}
export function lerCaixa(p) {
  const bits = Number(p.alarm) || 0;
  return {
    estado: ESTADOS[p.state] || String(p.state || 'pronta'),
    pet: { limpezas: Number(p.cleaning_count) || 0, areia: AREIA[p.volume] || '', alarmes: ALARMES.filter((_, i) => bits & (1 << i)) },
  };
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const paraTela = ({ ref, lidoEm, camera, ...i }) => ({ ...i, temCamera: Boolean(camera) });

// chaves(): o .env da casa; tipos()/guardarTipos(): o que cada aparelho é (reconhecido uma vez só);
// mudou(item): estado novo; novos(): apareceu um pote ou uma caixa.
export function criarPets({ chaves, tipos, guardarTipos, mudou, novos, nuvemDe = criarNuvem, pausa = espera }) {
  const itens = new Map(); // id -> item da tela (com ref e lidoEm)
  const ocupado = new Set();
  let nuvem = null;
  let daChave = '';
  let recusouEm = 0;
  let reconhecendo = false;

  async function abrir() {
    const env = await chaves();
    if (!temNuvem(env)) return (nuvem = null);
    const chave = [env.TUYA_ACCESS_ID, env.TUYA_ACCESS_SECRET, env.TUYA_ENDPOINT].join('\n');
    if (!nuvem || chave !== daChave) {
      nuvem = nuvemDe(env);
      daChave = chave;
      recusouEm = 0;
    }
    return nuvem;
  }

  async function reconhecer(aparelhos) {
    if (reconhecendo || Date.now() - recusouEm < TENTAR_MS) return;
    reconhecendo = true;
    const achados = {};
    for (const a of aparelhos) {
      try {
        achados[a.ref] = tipoPeloQueInforma(await nuvem.propriedades(a.ref));
      } catch {
        recusouEm = Date.now(); // este fica para a próxima
      }
    }
    reconhecendo = false;
    if (Object.keys(achados).length) guardarTipos({ ...tipos(), ...achados });
    if (Object.values(achados).some(Boolean)) novos();
  }

  async function atualizar(item, validade = NOVO_MS) {
    if (Date.now() - item.lidoEm < validade) return;
    item.lidoEm = Date.now();
    const antes = JSON.stringify(paraTela(item));
    try {
      const [p, naRede] = await Promise.all([nuvem.propriedades(item.ref), nuvem.naRede(item.ref)]);
      Object.assign(item, item.dominio === 'pote' ? lerPote(p) : lerCaixa(p), { disponivel: naRede });
    } catch {
      item.disponivel = false;
    }
    if (JSON.stringify(paraTela(item)) !== antes) mudou(paraTela(item));
  }

  function achar(id, tipo, recusa) {
    const i = itens.get(id);
    if (i?.dominio !== tipo) throw new Error(recusa);
    return i;
  }
  const caixa = (id) => achar(id, 'caixa', t('Este aparelho não é uma caixa de areia.'));

  // Um pedido por vez em cada aparelho.
  async function usar(i, fn) {
    if (ocupado.has(i.id)) throw new Error(t('Espere terminar o pedido anterior.'));
    ocupado.add(i.id);
    try {
      if (!(await abrir())) throw new Error(t('Faltam as chaves da nuvem da Tuya (Avançado, Chaves).'));
      await fn();
    } finally {
      ocupado.delete(i.id);
    }
  }

  return {
    // Junta os potes e as caixas aos cômodos do painel. Não espera a nuvem: o estado chega depois, por mudou().
    async juntar(comodos, aparelhos) {
      if (!aparelhos.length || !(await abrir())) {
        itens.clear();
        return comodos;
      }
      const conhecidos = tipos();
      const faltam = aparelhos.filter((a) => !(a.ref in conhecidos));
      if (faltam.length) reconhecer(faltam);
      const meus = aparelhos.filter((a) => conhecidos[a.ref]);
      const ids = new Set(meus.map((a) => `${conhecidos[a.ref]}.${a.ref}`));
      for (const id of itens.keys()) if (!ids.has(id)) itens.delete(id);
      const saida = comodos.map((c) => ({ ...c, itens: [...c.itens] }));
      for (const a of meus) {
        const dominio = conhecidos[a.ref];
        const id = `${dominio}.${a.ref}`;
        const i = itens.get(id) || { id, ref: a.ref, dominio, estado: '', disponivel: false, unidade: '', classe: '', luz: null, naPorta: false, info: [], pet: {}, lidoEm: 0 };
        Object.assign(i, { nome: a.nome, comodo: a.comodo, camera: a.camera || '' });
        itens.set(id, i);
        let c = saida.find((x) => x.id === a.comodo);
        if (!c) {
          c = { id: a.comodo, nome: a.comodoNome || 'Outros', itens: [] };
          const outros = saida.findIndex((x) => x.id === '');
          saida.splice(c.id && outros >= 0 ? outros : saida.length, 0, c); // "Outros" fica por último
        }
        c.itens.push(paraTela(i));
        atualizar(i);
      }
      return saida;
    },

    comodo: (id) => itens.get(id)?.comodo,
    doPet: (id) => {
      const i = itens.get(id);
      if (!i) throw new Error(t('Aparelho não encontrado.'));
      return { ref: i.ref, dominio: i.dominio };
    },
    cameraDe: (id) => itens.get(id)?.camera || '',

    async reler() {
      if (itens.size && (await abrir())) await Promise.all([...itens.values()].map((i) => atualizar(i)));
    },

    async alimentar(id, porcoes) {
      const i = achar(id, 'pote', t('Este aparelho não é um pote de ração.'));
      if (!PORCOES.includes(porcoes)) throw new Error(t('Escolha 1, 2 ou 3 porções.'));
      await usar(i, () => nuvem.mandar(i.ref, { manual_feed: porcoes }));
      pausa(15000).then(() => atualizar(i, 0)); // o pote leva alguns segundos para contar que serviu
    },

    // Com gato dentro, só com a confirmação da pessoa (forcar): a caixa pesa de novo (areia nova também
    // parece gato) e só limpa se ela mesma disser que não há mais nada dentro.
    async limpar(id, forcar) {
      const i = caixa(id);
      await usar(i, async () => {
        const estado = async () => (await nuvem.propriedades(i.ref)).state;
        let agora = await estado();
        if (agora === 'cleaning') throw new Error(t('A caixa já está limpando.'));
        if (agora === 'cat_inside') {
          if (forcar !== true) {
            await atualizar(i, 0); // a tela passa a pedir a confirmação
            throw new Error(t('A caixa diz que há um gato dentro. Confira antes de limpar.'));
          }
          await nuvem.mandar(i.ref, { weighing: true });
          await pausa(10000);
          for (let n = 0; n < 10; n++) {
            agora = await estado();
            if (!['weighing', 'cat_inside'].includes(agora)) break;
            await pausa(5000);
          }
        }
        if (['weighing', 'cat_inside'].includes(agora)) throw new Error(t('A caixa ainda está pesando ou acusa algo dentro, então não limpei. Confira e tente de novo.'));
        await nuvem.mandar(i.ref, { clean: true });
      });
      pausa(5000).then(() => atualizar(i, 0));
    },

    async pesar(id) {
      const i = caixa(id);
      await usar(i, () => nuvem.mandar(i.ref, { weighing: true }));
      pausa(10000).then(() => atualizar(i, 0));
    },
  };
}
