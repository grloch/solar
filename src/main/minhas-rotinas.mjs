import { t, nt } from './traduzir.mjs';
// Rotinas que o administrador monta na tela Rotinas, com os aparelhos da casa dele: quando começa, em que
// condições e o que faz. Este módulo diz o que cada aparelho oferece (depende do que existe na casa) e
// traduz a rotina para a automação da central. A rotina como a tela a conhece vai junto, em
// variables.solar_rotina: é dela que a tela lê para editar.
export const PREFIXO = 'solar_minha_';
export const TODAS_AS_LUZES = 'light.all';
// Tempo fora antes de agir, em minutos. Menos que isso o celular cochilando no Wi-Fi parece alguém saindo, e
// a casa apaga com gente dentro. A tela já não deixa; aqui vale para qualquer pedido.
export const ESPERA_MINIMA = 2;
export const TODOS = 'todos'; // qualquer pessoa da casa, visitas inclusive

const LIGA = { ligar: [nt('Ligar'), 'turn_on'], desligar: [nt('Desligar'), 'turn_off'] };
// Destrancar e abrir portão ficam de fora de propósito: nada abre a casa sozinho.
const ACOES = {
  light: { ligar: [nt('Acender'), 'turn_on'], desligar: [nt('Apagar'), 'turn_off'] },
  switch: LIGA, fan: LIGA, input_boolean: LIGA, climate: LIGA, media_player: LIGA,
  cover: { abrir: [nt('Abrir'), 'open_cover'], fechar: [nt('Fechar'), 'close_cover'] },
  lock: { trancar: [nt('Trancar'), 'lock'] },
  vacuum: { limpar: [nt('Limpar'), 'start'], base: [nt('Voltar para a base'), 'return_to_base'] },
  scene: { ativar: [nt('Ativar'), 'turn_on'] },
  script: { ativar: [nt('Executar'), 'turn_on'] },
};
const ENTRADAS = ['garage', 'garage_door', 'door', 'gate'];
export function acoesDe(id, classe = '') {
  const { abrir, ...resto } = ACOES[id.split('.')[0]] || {};
  return abrir && !ENTRADAS.includes(classe) ? { abrir, ...resto } : resto;
}

const LIGOU = { on: nt('liga'), off: nt('desliga') };
const ESTADOS = {
  switch: LIGOU, fan: LIGOU, input_boolean: LIGOU,
  light: { on: nt('acende'), off: nt('apaga') },
  lock: { unlocked: nt('destranca'), locked: nt('tranca') },
  cover: { open: nt('abre'), closed: nt('fecha') },
  media_player: { playing: nt('começa a tocar'), off: nt('desliga') },
  vacuum: { cleaning: nt('começa a limpar'), docked: nt('volta para a base') },
};
const NUMERO = { acima: nt('passa de'), abaixo: nt('fica abaixo de') };
export function estadosDe(e) {
  const dominio = e.entity_id.split('.')[0];
  const a = e.attributes || {};
  if (dominio === 'binary_sensor') {
    if (['door', 'window', 'opening', 'garage_door'].includes(a.device_class)) return { on: nt('abre'), off: nt('fecha') };
    if (['motion', 'occupancy', 'presence'].includes(a.device_class)) return { on: nt('detecta movimento'), off: nt('para de detectar movimento') };
    if (a.device_class === 'moisture') return { on: nt('detecta água'), off: nt('seca') };
    return LIGOU;
  }
  if (dominio === 'sensor') return a.unit_of_measurement ? NUMERO : {};
  return ESTADOS[dominio] || {};
}

const DIAS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const ID = /^[a-z_]+\.[a-z0-9_]+$/;
const exigir = (ok, texto) => {
  if (!ok) throw Object.assign(new Error(texto), { incompleta: true }); // falta algo na tela, não é defeito
};
const hora = (h, onde) => {
  exigir(HORA.test(h || ''), t('Escolha a hora em "{onde}".', { onde: t(onde) }));
  return h.length === 5 ? `${h}:00` : h;
};
const numero = (n, min, max, texto) => {
  exigir(n !== '' && n !== null && n !== undefined && Number(n) >= min && Number(n) <= max, texto);
  return Number(n);
};
// A central executaria isto como modelo.
const semModelo = (item, qual) => exigir(!/\{[{%#]/.test(item), t('{qual} não pode ter "{{", "{%" ou "{#".', { qual: t(qual) }));
const texto = (item, max) => String(item || '').trim().slice(0, max);

// A rotina da tela vira automação da central. estados: todos os da central (confere o que existe);
// casaVazia: o sensor do Solar que diz se não há ninguém.
export function montarRotina(r, estados, casaVazia) {
  const por = new Map(estados.map((e) => [e.entity_id, e]));
  const nome = texto(r?.nome, 60);
  exigir(nome, t('Dê um nome para a rotina.'));
  semModelo(nome, nt('O nome'));
  const aparelho = (id, onde) => {
    exigir(ID.test(id || ''), t('Escolha o aparelho em "{onde}".', { onde: t(onde) }));
    exigir(por.has(id), t('Um aparelho escolhido em "{onde}" não está mais na casa. Escolha outro ou tire da rotina.', { onde: t(onde) }));
    return por.get(id);
  };
  // Quem está em casa: linhas { id, estado }, com id de um morador (person), de um perfil (grupo do Solar) ou
  // TODOS. "casa" num perfil = pelo menos um; "fora" = ninguém. Quem a central não sabe onde está não conta
  // como fora: celular não cadastrado não pode apagar a casa.
  const presenca = (linhas, onde) =>
    (Array.isArray(linhas) ? linhas : []).map(({ id, estado }) => {
      if (id === TODOS) exigir(casaVazia, t('A central ainda não sabe quem está em casa. Cadastre os moradores e tente de novo.'));
      else exigir(/^(person|group\.solar)[._]/.test(aparelho(id, onde).entity_id), t('Escolha um morador ou um perfil em "{onde}".', { onde: t(onde) }));
      exigir(estado === 'casa' || estado === 'fora', t('Diga se a pessoa está em casa ou fora em "{onde}".', { onde: t(onde) }));
      return { id, estado };
    });
  const emCasa = (id) => `expand('${id}') | selectattr('state', 'eq', 'home') | list | count`;
  const conta = ({ id, estado }) => {
    if (id === TODOS) return `is_state('${casaVazia}', '${estado === 'fora' ? 'on' : 'off'}')`;
    if (estado === 'casa') return `(${emCasa(id)} > 0)`;
    return `(${emCasa(id)} == 0 and expand('${id}') | rejectattr('state', 'in', ['unknown', 'unavailable']) | list | count > 0)`;
  };
  const todasAsLinhas = (linhas) => linhas.map(conta).join(' and ');
  const conferirNaHora = []; // condições que valem só para um dos momentos

  const quando = [];
  const triggers = (Array.isArray(r.quando) ? r.quando : []).map((q, n) => {
    if (q.tipo === 'horario') {
      const h = hora(q.hora, nt('Quando'));
      quando.push({ tipo: q.tipo, hora: h });
      return { trigger: 'time', at: h };
    }
    if (q.tipo === 'anoitecer' || q.tipo === 'amanhecer') {
      quando.push({ tipo: q.tipo });
      return { trigger: 'sun', event: q.tipo === 'anoitecer' ? 'sunset' : 'sunrise' };
    }
    if (q.tipo === 'presenca') {
      const quem = presenca(q.quem, nt('Quando'));
      exigir(quem.length, t('Escolha um morador ou um perfil em "Quando".'));
      // "Alguém do perfil em casa, mas a Ana saiu": quem sai dá a partida; quem fica é conferido nessa hora
      // (alguém chegar depois não dispara).
      const saem = quem.filter((x) => x.estado === 'fora');
      const ficam = quem.filter((x) => x.estado === 'casa');
      const espera = Math.min(720, Math.max(ESPERA_MINIMA, Math.round(Number(q.espera)) || 0));
      quando.push({ tipo: q.tipo, quem, ...(saem.length ? { espera } : {}) });
      if (!saem.length) return { trigger: 'template', value_template: `{{ ${todasAsLinhas(ficam)} }}` };
      const id = `quem_${n}`;
      if (ficam.length) conferirNaHora.push({ condition: 'template', value_template: `{{ trigger.id | default('') != '${id}' or (${todasAsLinhas(ficam)}) }}` });
      // "Fora" curto é o celular cochilando no Wi-Fi: espera antes de agir.
      return { trigger: 'template', id, value_template: `{{ ${todasAsLinhas(saem)} }}`, for: { minutes: espera } };
    }
    exigir(q.tipo === 'aparelho', t('Escolha quando a rotina começa.'));
    const e = aparelho(q.id, nt('Quando'));
    exigir(Object.hasOwn(estadosDe(e), q.estado || ''), t('Escolha o que acontece com o aparelho em "Quando".'));
    if (Object.hasOwn(NUMERO, q.estado)) {
      const valor = numero(q.valor, -1e9, 1e9, t('Preencha o valor do sensor em "Quando".'));
      quando.push({ tipo: q.tipo, id: e.entity_id, estado: q.estado, valor });
      return { trigger: 'numeric_state', entity_id: e.entity_id, [q.estado === 'acima' ? 'above' : 'below']: valor };
    }
    quando.push({ tipo: q.tipo, id: e.entity_id, estado: q.estado });
    // Voltar de "sem resposta" não conta: a nuvem oscila.
    return { trigger: 'state', entity_id: e.entity_id, to: q.estado, not_from: ['unavailable', 'unknown'] };
  });
  exigir(triggers.length, t('Escolha quando a rotina começa.'));

  const s = r.se || {};
  const se = { dias: DIAS.filter((d) => (s.dias || []).includes(d)), quem: presenca(s.quem, nt('Só se')), noite: s.noite === true, de: s.de || '', ate: s.ate || '' };
  const conditions = [...conferirNaHora];
  if (se.dias.length && se.dias.length < 7) conditions.push({ condition: 'time', weekday: se.dias });
  if (se.quem.length) conditions.push({ condition: 'template', value_template: `{{ ${todasAsLinhas(se.quem)} }}` });
  if (se.noite) conditions.push({ condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' });
  if (se.de || se.ate) conditions.push({ condition: 'time', after: hora(se.de, nt('Só das')), before: hora(se.ate, nt('até')) });

  const faz = [];
  const actions = (Array.isArray(r.faz) ? r.faz : []).flatMap((f, n) => {
    if (f.tipo === 'quadro') {
      // Vários de uma vez (as três colunas): luzes com brilho, o resto só liga e desliga.
      const ids = (lista) =>
        [...new Set(Array.isArray(lista) ? lista : [])].map((id) => {
          const acoes = acoesDe(aparelho(id, nt('O que fazer')).entity_id);
          exigir(acoes.ligar && acoes.desligar, t('Um dos aparelhos escolhidos não liga nem desliga.'));
          return id;
        });
      const acender = ids(f.acender);
      const apagar = ids(f.apagar).filter((id) => !acender.includes(id));
      exigir(acender.length || apagar.length, t('Ponha pelo menos um aparelho em Apagar ou Acender.'));
      const brilho = numero(f.brilho ?? 100, 1, 100, t('O brilho vai de 1 a 100%.'));
      faz.push({ tipo: f.tipo, apagar, acender, brilho });
      const luz = (id) => id.startsWith('light.');
      const acao = (action, entity_id, data) => (entity_id.length ? [{ action, target: { entity_id }, ...(data ? { data } : {}), continue_on_error: true }] : []);
      return [
        ...acao('light.turn_off', apagar.filter(luz)),
        ...acao('homeassistant.turn_off', apagar.filter((id) => !luz(id))),
        ...acao('light.turn_on', acender.filter(luz), { brightness_pct: brilho }),
        ...acao('homeassistant.turn_on', acender.filter((id) => !luz(id))),
      ];
    }
    if (f.tipo === 'esperar') {
      const minutos = numero(f.minutos, 1, 720, t('A espera vai de 1 a 720 minutos.'));
      faz.push({ tipo: f.tipo, minutos });
      return { delay: { minutes: minutos } };
    }
    // Perguntar antes de seguir: Sim e Não nos celulares e no Telegram de quem responde (vale a primeira resposta); os
    // passos de depois só acontecem com o Sim. Sem resposta no tempo, a rotina para ali.
    if (f.tipo === 'perguntar') {
      const texto2 = texto(f.texto, 500);
      exigir(texto2, t('Escreva a pergunta.'));
      semModelo(texto2, nt('A pergunta'));
      const para = [...new Set(Array.isArray(f.para) ? f.para : [])].map((id) => {
        exigir(/^(person\.|group\.solar_)/.test(aparelho(id, nt('Perguntar')).entity_id), t('Escolha moradores ou perfis em "Perguntar".'));
        return id;
      });
      exigir(!Array.isArray(f.para) || para.length, t('Escolha quem responde a pergunta.'));
      const minutos = numero(f.minutos ?? 30, 1, 720, t('A espera pela resposta vai de 1 a 720 minutos.'));
      faz.push({ tipo: f.tipo, texto: texto2, ...(Array.isArray(f.para) ? { para } : {}), minutos });
      const resposta = `solar_resposta_${n}`;
      return [
        {
          action: 'script.solar_perguntar',
          // O id da pergunta sai do da rotina: a mesma rotina de novo troca a pergunta aberta, em vez de somar outra.
          data: { id: `{{ this.attributes.id | default('rotina') }}_${n}`, mensagem: texto2, para: para.length ? para : 'admins', minutos, opcoes: [{ rotulo: t('Sim'), valor: 'sim' }, { rotulo: t('Não'), valor: 'nao' }] },
          response_variable: resposta,
          continue_on_error: true,
        },
        { condition: 'template', value_template: `{{ (${resposta} | default({})).resposta | default('') == 'sim' }}` },
      ];
    }
    if (f.tipo === 'avisar') {
      const texto2 = texto(f.texto, 500);
      exigir(texto2, t('Escreva a mensagem do aviso.'));
      semModelo(texto2, nt('A mensagem'));
      // Para quem: moradores e perfis (lista vazia ou rotina antiga: os administradores).
      const para = [...new Set(Array.isArray(f.para) ? f.para : [])].map((id) => {
        exigir(/^(person\.|group\.solar_)/.test(aparelho(id, nt('Avisar')).entity_id), t('Escolha moradores ou perfis em "Avisar".'));
        return id;
      });
      exigir(!Array.isArray(f.para) || para.length, t('Escolha quem recebe o aviso.'));
      faz.push({ tipo: f.tipo, texto: texto2, ...(Array.isArray(f.para) ? { para } : {}) });
      return { action: 'script.solar_avisar', data: { texto: texto2, para: para.length ? para : 'admins' }, continue_on_error: true };
    }
    exigir(f.tipo === 'aparelho', t('Escolha o que a rotina faz.'));
    const todas = f.id === TODAS_AS_LUZES;
    const e = todas ? { entity_id: 'light.all', attributes: {} } : aparelho(f.id, nt('O que fazer'));
    const acoes = acoesDe(e.entity_id, e.attributes?.device_class);
    exigir(Object.hasOwn(acoes, f.acao || ''), t('Escolha o que fazer com o aparelho.'));
    const dominio = e.entity_id.split('.')[0];
    const comBrilho = dominio === 'light' && f.acao === 'ligar' && f.brilho !== '' && f.brilho != null;
    const brilho = comBrilho ? numero(f.brilho, 1, 100, t('O brilho vai de 1 a 100%.')) : null;
    faz.push({ tipo: f.tipo, id: f.id, acao: f.acao, ...(comBrilho ? { brilho } : {}) });
    return { action: `${dominio}.${acoes[f.acao][1]}`, target: { entity_id: todas ? 'all' : e.entity_id }, ...(comBrilho ? { data: { brightness_pct: brilho } } : {}), continue_on_error: true };
  });
  exigir(faz.some((f) => f.tipo !== 'esperar'), t('Escolha o que a rotina faz.'));

  return {
    alias: nome,
    description: 'Criada no Solar (aba Rotinas).',
    mode: 'restart', // aconteceu de novo durante uma espera: a contagem recomeça
    variables: { solar_rotina: { nome, quando, se, faz } },
    triggers, conditions, actions,
  };
}

// Aparelhos que a rotina usa e a casa não tem mais.
export const usadosPor = (r) =>
  [...(r?.quando || []), ...(r?.quando || []).flatMap((q) => q.quem || []), ...(r?.se?.quem || []), ...(r?.faz || []), ...(r?.faz || []).flatMap((f) => [...(f.apagar || []), ...(f.acender || [])].map((id) => ({ id })))].map((x) => x.id).filter((id) => id && ![TODAS_AS_LUZES, TODOS].includes(id));
