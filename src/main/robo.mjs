import { t, nt } from './traduzir.mjs';
// Página do robô aspirador, trazida do mordomo (VacuumTile): o estado e a bateria, os comandos, limpar cômodos, os
// ajustes da limpeza, as peças e a base. Nada de nome fixo: cada robô é um aparelho com entidade vacuum na central, e
// os extras da Xiaomi Home são achados pelo unique_id (xiaomi_home.xiaomi_<região>_<id>_<modelo>_<propriedade>_p_<s>_<p>),
// que não muda com o nome nem com o idioma. Robô de outra marca fica com o básico (os serviços do vacuum).

export const ESTADOS = { cleaning: nt('limpando'), docked: nt('na base'), returning: nt('voltando à base'), paused: nt('pausado'), idle: nt('parado'), error: nt('com erro'), unavailable: nt('sem resposta'), unknown: nt('sem resposta') };

// O que o robô sabe fazer (supported_features do vacuum, na central).
const RECURSO = { pausar: 4, parar: 8, base: 16, localizar: 512, comecar: 8192 };

// Limpar a casa toda, em cada modo (botões da Xiaomi).
const MODOS = [
  ['start_only_sweep', nt('Aspirar')],
  ['start_mop', nt('Pano')],
  ['start_sweep_mop', nt('Aspirar e pano')],
  ['start_sweep_before_mopping', nt('Aspirar, depois pano')],
];

// Os ajustes da próxima limpeza, como no app (os textos da Xiaomi vêm em inglês).
const AJUSTES = [
  ['sweep_mop_type', nt('Modo'), { Vacuuming: nt('Aspirar'), Mopping: nt('Pano'), 'Vacuuming & Mopping': nt('Juntos'), 'Vacuuming before mopping': nt('Aspirar, depois pano') }],
  ['mode', nt('Sucção'), { Silent: nt('Silenciosa'), Standard: nt('Padrão'), Strong: nt('Forte'), Turbo: nt('Turbo') }],
  ['mop_water_output_level', nt('Água do pano'), { Off: nt('Sem água'), 'Level 1': nt('Pouca'), 'Level 2': nt('Média'), 'Level 3': nt('Muita') }],
  ['clean_times', nt('Passadas'), { Once: nt('1 vez'), Twice: nt('2 vezes'), 'Three Time': nt('3 vezes') }],
  ['sweep_route', nt('Rota'), { Quick: nt('Rápida'), Daily: nt('Diária'), Careful: nt('Cuidadosa') }],
];

// As peças (vida em %) e quando pedem troca (a Xiaomi conta a vida por horas de uso): o saco e o detergente acabam
// antes, por isso o aviso vem mais cedo.
const PECAS = [
  ['dust_bag_life_level', nt('Saco de pó'), 10],
  ['detergent_left_level', nt('Detergente'), 10],
  ['brush_life_level_p_12', nt('Escova principal'), 5],
  ['brush_life_level_p_13', nt('Escova lateral'), 5],
  ['filter_life_level', nt('Filtro'), 5],
  ['mop_life_level', nt('Pano'), 5],
];
// Os tanques só dizem cheio ou vazio (a Xiaomi não manda o nível).
const TANQUES = [
  ['water_tank_status', nt('Água limpa'), 'Empty', 'vazio', nt('encher o tanque de água limpa')],
  ['sewage_tank_status', nt('Água suja'), 'Full', 'cheio', nt('esvaziar o tanque de água suja')],
];
// Falhas conhecidas (fault). As outras saem com o código, para procurar no app.
const FALHAS = { 210031: nt('encher o tanque de água limpa (o robô parou sem água)') };

const SEM = new Set(['unavailable', 'unknown', '', 'none', 'None']);
const numero = (s) => (s == null || SEM.has(String(s)) ? null : Number.isFinite(Number(s)) ? Number(s) : null);

// "xiaomi_home.xiaomi_us_123_abc1_brush_life_level_p_12_1" -> "brush_life_level_p_12_1"
export const propriedadeXiaomi = (uid) => /^xiaomi_home\.xiaomi_[a-z]+_\d+_[a-z0-9]+_(.+_[pae]_\d+_\d+)$/.exec(String(uid || ''))?.[1] || null;

// Os cômodos do mapa: {"rooms":[{"id":3,"name":"Sala"}]}.
export function comodosDoMapa(bruto) {
  try {
    const lista = JSON.parse(String(bruto ?? '')).rooms || [];
    return lista.filter((c) => Number.isInteger(c?.id) && c.name).map((c) => ({ id: c.id, nome: String(c.name) }));
  } catch {
    return [];
  }
}

// registro: as entidades da central; estado(id): o estado atual; aparelho(id): o aparelho (nome). Um por robô.
export function robosDe(registro, estado, aparelho = () => null) {
  const todos = (registro || []).filter((r) => !r.disabled_by);
  return todos
    .filter((r) => r.entity_id.startsWith('vacuum.'))
    .map((v) => {
      const e = estado(v.entity_id);
      const st = e?.state ?? 'unavailable';
      const recursos = Number(e?.attributes?.supported_features) || 0;
      const doAparelho = v.device_id ? todos.filter((r) => r.device_id === v.device_id) : [];
      // A entidade de uma propriedade da Xiaomi: "dust_bag_life_level" ou, com o serviço, "brush_life_level_p_12".
      const por = (dominio, chave) =>
        doAparelho.find((r) => {
          if (!r.entity_id.startsWith(dominio + '.')) return false;
          const p = propriedadeXiaomi(r.unique_id);
          return p && new RegExp(`^${chave}(_[pae]_\\d+)?_\\d+$`).test(p);
        })?.entity_id || null;
      const valor = (dominio, chave) => {
        const id = por(dominio, chave);
        return id ? estado(id) : null;
      };
      const bateria = numero(valor('sensor', 'battery_level')?.state ?? e?.attributes?.battery_level);
      const carga = valor('sensor', 'charging_state')?.state;
      const disponivel = !SEM.has(st);

      const modos = MODOS.map(([chave, rotulo]) => ({ id: por('button', chave), rotulo })).filter((m) => m.id);
      const ajustes = AJUSTES.flatMap(([chave, rotulo, textos]) => {
        const id = por('select', chave);
        const s = id && estado(id);
        if (!s || SEM.has(s.state)) return [];
        const opcoes = (s.attributes?.options || []).filter((o) => o in textos).map((o) => [o, textos[o]]);
        return opcoes.length ? [{ id, rotulo, valor: s.state, opcoes }] : [];
      });
      const comodosId = por('notify', 'start_vacuum_room_sweep');
      const comodos = comodosId ? comodosDoMapa(valor('sensor', 'room_information')?.state) : [];

      const fazer = [];
      const pecas = PECAS.flatMap(([chave, rotulo, limite]) => {
        const n = numero(valor('sensor', chave)?.state);
        if (n == null) return [];
        const baixo = n <= limite;
        if (baixo) fazer.push(t('trocar {peca} ({pct}%)', { peca: t(rotulo).toLowerCase(), pct: Math.round(n) }));
        return [{ rotulo, pct: Math.max(0, Math.min(100, Math.round(n))), baixo }];
      });
      const tanques = TANQUES.flatMap(([chave, rotulo, ruim, texto, pedido]) => {
        const s = valor('sensor', chave)?.state;
        if (!s || SEM.has(s)) return [];
        if (s === ruim) fazer.push(t(pedido));
        return [{ rotulo, texto: s === ruim ? texto : 'ok', baixo: s === ruim }];
      });
      const falha = numero(valor('sensor', 'fault')?.state);
      if (falha) fazer.push(FALHAS[falha] ? t(FALHAS[falha]) : t('falha no robô (código {falha}): veja no app do robô', { falha }));

      const ultima = numero(valor('sensor', 'last_clean_time')?.state);
      const duracao = valor('sensor', 'cleaning_time');
      const seg = numero(duracao?.state);
      const progresso = numero(valor('sensor', 'cleaning_progress')?.state);
      return {
        id: v.entity_id,
        nome: v.name || aparelho(v.device_id)?.name_by_user || aparelho(v.device_id)?.name || e?.attributes?.friendly_name || t('Robô aspirador'),
        estado: st,
        estadoTexto: ESTADOS[st] || st,
        disponivel,
        limpando: st === 'cleaning' || st === 'returning',
        bateria,
        carregando: carga === 'Charging',
        progresso: st === 'cleaning' ? progresso : null,
        pode: Object.fromEntries(Object.entries(RECURSO).map(([k, bit]) => [k, Boolean(recursos & bit)])),
        modos,
        comodos,
        comodosId,
        ajustes,
        pecas,
        tanques,
        fazer,
        ultima: ultima && ultima > 1e9 ? ultima * 1000 : null,
        duracaoMin: seg == null ? null : Math.max(1, Math.round(seg / (/^min/.test(duracao.attributes?.unit_of_measurement || 's') ? 1 : 60))),
      };
    });
}

// Um pedido da tela vira o serviço da central, conferido contra o que o robô tem (a tela não manda entidade solta).
export function servicoDoRobo(robo, acao, valor) {
  const vacuum = { comecar: 'start', pausar: 'pause', parar: 'stop', base: 'return_to_base', localizar: 'locate' };
  if (acao in vacuum) return { dominio: 'vacuum', servico: vacuum[acao], alvo: robo.id };
  if (acao === 'modo') {
    if (!robo.modos.some((m) => m.id === valor)) throw new Error(t('Modo desconhecido.'));
    return { dominio: 'button', servico: 'press', alvo: valor };
  }
  if (acao === 'comodos') {
    const ids = [...new Set((Array.isArray(valor) ? valor : []).map(Number))].filter((id) => robo.comodos.some((c) => c.id === id));
    if (!robo.comodosId || !ids.length) throw new Error(t('Escolha os cômodos.'));
    // Entre aspas: a integração lê a mensagem como YAML, e "3" sem aspas viraria número.
    return { dominio: 'notify', servico: 'send_message', alvo: robo.comodosId, dados: { message: `"${ids.join(',')}"` } };
  }
  if (acao === 'ajuste') {
    const a = robo.ajustes.find((x) => x.id === valor?.id);
    if (!a || !a.opcoes.some(([o]) => o === valor.opcao)) throw new Error(t('Ajuste desconhecido.'));
    return { dominio: 'select', servico: 'select_option', alvo: a.id, dados: { option: valor.opcao } };
  }
  throw new Error(t('Pedido desconhecido.'));
}
