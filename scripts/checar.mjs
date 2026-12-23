// Conferência rápida sem Electron: sintaxe de todos os .mjs/.cjs/.js e o que dá para testar em
// Node puro (.env, moradores e o resto). Roda no CI antes de gerar os instaladores.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let falhas = 0;
// Os testes conferem as mensagens em português (sem escolha, o Solar fala inglês).
(await import('../src/main/traduzir.mjs')).usarIdioma(() => 'pt');
const ok = (cond, nome) => {
  console.log(`${cond ? 'ok  ' : 'ERRO'} ${nome}`);
  if (!cond) falhas++;
};

// 1. Sintaxe.
const arquivos = [];
(function andar(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) e.name !== 'dist' && andar(p); // dist: as telas geradas
    else if (/\.(mjs|cjs|js)$/.test(e.name)) arquivos.push(p);
  }
})(path.join(raiz, 'src'));
for (const a of arquivos) {
  try {
    execFileSync(process.execPath, ['--check', a], { stdio: 'pipe' });
    ok(true, `sintaxe ${path.relative(raiz, a)}`);
  } catch (e) {
    ok(false, `sintaxe ${path.relative(raiz, a)}: ${e.stderr}`);
  }
}

// 4. .env: ler e escrever de volta.
const { lerEnv, escreverEnv } = await import(new URL('../src/main/env.mjs', import.meta.url));
const env = lerEnv('A=1\nTELEGRAM_TOKEN="x y"\n# comentário\nexport B=2 # fim\nTUYA_ACCESS_ID=abc');
ok(env.A === '1' && env.TELEGRAM_TOKEN === 'x y' && env.B === '2', '.env: leitura');
const volta = lerEnv(escreverEnv(env));
ok(Object.keys(env).length === Object.keys(volta).length && Object.entries(env).every(([k, v]) => volta[k] === v), '.env: ida e volta');

// 5. Pacote: manifesto e arquivos preservados existem.
const man = JSON.parse(fs.readFileSync(path.join(raiz, 'pacote', 'solar.json'), 'utf8'));
ok(man.preservar.every((p) => fs.existsSync(path.join(raiz, 'pacote', p))), 'pacote: arquivos preservados existem');

// 6. Permissões: o Administrador nunca perde o acesso total; perfis criados valem como os de fábrica.
const { limparPermissoes, perfisDaCasa, nivel, acessoDoAparelho, mudarAcesso } = await import(new URL('../src/main/permissoes.mjs', import.meta.url));
const { mesclar } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
const luz = { id: 'light.sala', comodo: 'sala' };
const perm = limparPermissoes({
  conjuntos: [{ id: 'sala', nome: 'Sala', regras: { 'area:sala': 'controlar' } }, { id: 'nada', nome: 'Nada', regras: { '*': 'oculto' } }],
  moradores: { a1: { conjuntos: ['nada'], regras: { 'light.sala': 'oculto' } } },
  perfis: { admin: { nome: 'x', conjuntos: ['nada'], regras: { '*': 'oculto' } }, 'diarista-1': { nome: 'Diarista', conjuntos: ['sala'] } },
});
ok(!perm.perfis.admin && nivel(perm, { id: 'a1', perfil: 'admin' }, luz) === 'controlar', 'permissões: administrador sempre controla tudo');
ok(nivel(perm, { id: 'b2', perfil: 'diarista-1' }, luz) === 'controlar' && nivel(perm, { id: 'b2', perfil: 'diarista-1' }, { id: 'lock.porta' }) === 'oculto', 'permissões: perfil criado recebe só o do conjunto');
ok(nivel(perm, { id: 'c3', perfil: 'sumiu' }, luz) === 'oculto', 'permissões: perfil desconhecido não vê nada');
{
  // A página do aparelho: o mesmo nível que o programa aplica, e de onde ele vem.
  const gente = [{ id: 'a1', nome: 'Ana', perfil: 'admin' }, { id: 'b2', nome: 'Bia', perfil: 'diarista-1' }, { id: 'd4', nome: 'Davi', perfil: 'visita' }];
  const com = { ...perm, moradores: { ...perm.moradores, d4: { conjuntos: ['sala', 'nada'], regras: { 'light.sala': 'ver' } } } };
  const a = acessoDoAparelho(com, gente, luz, 'Sala');
  ok(a.moradores.every((m) => m.nivel === nivel(com, gente.find((g) => g.id === m.id), luz)), 'acesso: os moradores com o nível que vale');
  const por = (l, id) => a[l].find((x) => x.id === id);
  ok(por('perfis', 'admin').nivel === 'controlar' && por('perfis', 'diarista-1').de === 'Conjunto Sala (cômodo Sala)', 'acesso: perfil diz de qual conjunto vem');
  ok(por('moradores', 'd4').nivel === 'ver' && por('moradores', 'd4').de === 'Regra só deste morador (este aparelho)', 'acesso: regra própria do morador vence o conjunto');
  ok(por('conjuntos', 'sala').usam.join() === 'perfil Diarista,Davi' && por('conjuntos', 'nada').nivel === 'oculto', 'acesso: conjuntos e quem usa');
  const fechado = mudarAcesso(com, { de: 'perfil', id: 'diarista-1' }, luz.id, 'oculto');
  ok(nivel(fechado, gente[1], luz) === 'oculto' && nivel(com, gente[1], luz) === 'controlar' && acessoDoAparelho(fechado, gente, luz, 'Sala').perfis.find((x) => x.id === 'diarista-1').semRegra === 'controlar', 'acesso: muda o perfil só neste aparelho');
  ok(nivel(mudarAcesso(fechado, { de: 'perfil', id: 'diarista-1' }, luz.id, ''), gente[1], luz) === 'controlar', 'acesso: sem exceção, volta a valer o conjunto');
  const nega = (dono, n = 'ver') => { try { mudarAcesso(com, dono, luz.id, n); return false; } catch { return true; } };
  ok(nega({ de: 'perfil', id: 'admin' }) && nega({ de: 'morador', id: 'b2' }) && nega({}) && nega({ de: 'perfil', id: 'diarista-1' }, 'dono'), 'acesso: administrador, quem segue o perfil e nível estranho não mudam');
}
ok(perfisDaCasa(perm)['diarista-1'].soRedeDeCasa === true && perfisDaCasa(perm)['diarista-1'].grupoHa === 'system-users', 'permissões: perfil criado nunca é administrador na central');
const recusa = (p, casa) => { try { limparPermissoes(p, casa); return false; } catch { return true; } };
ok(recusa({ perfis: {} }, [{ nome: 'Ana', perfil: 'diarista-1' }]), 'permissões: perfil em uso não pode ser apagado');
ok(recusa({ perfis: { 'x-1': { nome: 'administrador' } } }), 'permissões: nome de perfil repetido é recusado');
ok(mesclar([{ id: 'b2', nome: 'Ana', perfil: 'diarista-1' }], [{ id: 'b2', nome: 'Ana' }])[0].perfil === 'diarista-1', 'moradores: perfil desconhecido não vira Morador');

// 7. Integrações: o que entrou, mudou de nome ou saiu.
const { montarFoto, compararFotos } = await import(new URL('../src/main/integracoes.mjs', import.meta.url));
const aparelho = (id, name) => ({ id: 'ha-' + id, name, identifiers: [['xtend_tuya', id]] });
const ent = (entity_id, id) => ({ entity_id, device_id: 'ha-' + id, config_entry_id: 'conta' });
const foto = montarFoto(
  [{ entry_id: 'conta' }],
  [ent('light.pia', '1'), ent('light.velha', '2'), ent('scene.cinema', '3')],
  [aparelho('1', 'Pia'), aparelho('2', 'Velha'), aparelho('3', 'Cinema')],
  [{ entity_id: 'light.pia', state: 'unavailable', attributes: {} }, { entity_id: 'light.velha', state: 'unavailable', attributes: { restored: true } }, { entity_id: 'scene.cinema', state: 'unknown' }],
  'xtend_tuya',
);
ok(foto.conta['1'] && !foto.conta['2'] && foto.conta['3'].cena, 'mudanças: aparelho desligado continua, o excluído sai');
const dif = compararFotos({ conta: { 1: { nome: 'Luz' }, 2: { nome: 'Velha' } }, outra: { 9: { nome: 'X' } } }, foto);
ok(dif.novos[0]?.nome === 'Cinema' && dif.mudados[0]?.antes === 'Luz' && dif.sairam.length === 1 && dif.sairam[0].nome === 'Velha', 'mudanças: adicionado, renomeado e excluído');

// 8. Pote de ração e caixa de areia, com uma nuvem de mentira.
const { criarPets, lerCaixa, lerPote, tipoPeloQueInforma } = await import(new URL('../src/main/pets.mjs', import.meta.url));
ok(tipoPeloQueInforma({ manual_feed: 1 }) === 'pote' && tipoPeloQueInforma({ clean: false, cleaning_count: 0 }) === 'caixa' && !tipoPeloQueInforma({ switch_led: true }), 'pets: reconhece pelo que o aparelho informa');
ok(lerPote({ feed_record: '{"value":2,"time":100}' }).pet.refeicao.porcoes === 2 && lerPote({ feed_record: 'x' }).pet.refeicao === null, 'pets: última refeição');
ok(lerCaixa({ state: 'satnd_by', alarm: 5 }).pet.alarmes.join() === 'Lixeira cheia,Tampa aberta', 'pets: alarmes da caixa');
const simular = async (estados) => {
  const pedidos = [];
  let lidas = 0;
  const pets = criarPets({
    chaves: async () => ({ TUYA_ACCESS_ID: 'x', TUYA_ACCESS_SECRET: 'y' }),
    tipos: () => ({ p: 'pote', c: 'caixa', l: '' }), guardarTipos: () => {}, mudou: () => {}, novos: () => {}, pausa: async () => {},
    nuvemDe: () => ({
      propriedades: async (ref) => (ref === 'c' ? { state: estados[Math.min(lidas++, estados.length - 1)] } : {}),
      naRede: async () => true,
      mandar: async (_ref, v) => pedidos.push(JSON.stringify(v)),
    }),
  });
  const comodos = await pets.juntar([{ id: '', nome: 'Outros', itens: [] }], [{ ref: 'p', nome: 'Pote', comodo: 'sala', comodoNome: 'Sala' }, { ref: 'c', nome: 'Caixa', comodo: '' }, { ref: 'l', nome: 'Luz', comodo: '' }]);
  lidas = 0;
  return { pets, pedidos, comodos };
};
const falhou = (p) => p.then(() => false, () => true);
const s1 = await simular(['satnd_by']);
ok(s1.comodos[0].id === 'sala' && s1.comodos[0].itens[0].id === 'pote.p' && s1.comodos[1].itens.length === 1, 'pets: entram no cômodo certo, e só eles');
ok((await falhou(s1.pets.alimentar('pote.p', 9))) && (await falhou(s1.pets.alimentar('caixa.c', 1))) && !s1.pedidos.length, 'pets: porção fora do normal é recusada');
const s2 = await simular(['cat_inside']);
ok((await falhou(s2.pets.limpar('caixa.c'))) && !s2.pedidos.length, 'pets: com gato dentro, não limpa sem confirmação');
ok((await falhou(s2.pets.limpar('caixa.c', true))) && s2.pedidos.join() === '{"weighing":true}', 'pets: pesou e o gato continua lá, não limpa');
const s3 = await simular(['cat_inside', 'weighing', 'satnd_by']);
await s3.pets.limpar('caixa.c', true);
ok(s3.pedidos.join() === '{"weighing":true},{"clean":true}', 'pets: confirmado e vazia, pesa e limpa');
ok(nivel(perm, { id: 'b2', perfil: 'diarista-1' }, { id: 'pote.p' }) === 'oculto', 'pets: seguem as permissões');

// 9. Rotinas montadas na tela: só com o que existe na casa, e nada abre a casa sozinho.
const { montarRotina, acoesDe } = await import(new URL('../src/main/minhas-rotinas.mjs', import.meta.url));
const daCasa = [{ entity_id: 'light.sala', attributes: {} }, { entity_id: 'switch.cafeteira', attributes: {} }, { entity_id: 'lock.porta', attributes: {} }, { entity_id: 'sensor.temperatura', attributes: { unit_of_measurement: '°C' } }, { entity_id: 'person.ana', attributes: {} }, { entity_id: 'group.solar_perfil_morador', attributes: {} }, { entity_id: 'group.familia', attributes: {} }];
const montar = (r) => montarRotina({ nome: 'Teste', quando: [{ tipo: 'horario', hora: '07:00' }], faz: [{ tipo: 'aparelho', id: 'light.sala', acao: 'ligar', brilho: '40' }], ...r }, daCasa, 'binary_sensor.casa_vazia');
const recusaRotina = (r) => { try { montar(r); return false; } catch { return true; } };
const rot = montar({ se: { dias: ['mon', 'xyz'], quem: [{ id: 'todos', estado: 'casa' }] }, quando: [{ tipo: 'horario', hora: '07:00' }, { tipo: 'aparelho', id: 'sensor.temperatura', estado: 'acima', valor: '28' }] });
ok(rot.triggers[0].at === '07:00:00' && rot.triggers[1].above === 28 && rot.conditions.length === 2 && rot.conditions[0].weekday.join() === 'mon', 'rotinas: quando e condições');
ok(rot.actions[0].action === 'light.turn_on' && rot.actions[0].data.brightness_pct === 40, 'rotinas: o que fazer');
ok(JSON.stringify(montarRotina(rot.variables.solar_rotina, daCasa, 'binary_sensor.casa_vazia')) === JSON.stringify(rot), 'rotinas: abrir e salvar de novo dá a mesma rotina');
ok(recusaRotina({ faz: [{ tipo: 'aparelho', id: 'light.de_outra_casa', acao: 'ligar' }] }), 'rotinas: aparelho que a casa não tem é recusado');
ok(recusaRotina({ faz: [{ tipo: 'aparelho', id: 'lock.porta', acao: 'destrancar' }] }) && !acoesDe('cover.portao', 'garage').abrir && acoesDe('cover.persiana').abrir, 'rotinas: nunca destrancam nem abrem portão');
const mescla = montar({ quando: [{ tipo: 'presenca', quem: [{ id: 'group.solar_perfil_morador', estado: 'casa' }, { id: 'person.ana', estado: 'fora' }] }] });
ok(mescla.triggers[0].value_template.includes('person.ana') && !mescla.triggers[0].value_template.includes('perfil_morador') && mescla.conditions[0].value_template.includes('perfil_morador'), 'rotinas: alguém do perfil em casa e a pessoa saiu');
ok(recusaRotina({ quando: [{ tipo: 'presenca', quem: [] }] }) && recusaRotina({ quando: [{ tipo: 'presenca', quem: [{ id: 'light.sala', estado: 'fora' }] }] }) && recusaRotina({ quando: [{ tipo: 'presenca', quem: [{ id: 'group.familia', estado: 'fora' }] }] }), 'rotinas: presença só de morador ou perfil');
const { pacoteDasPessoas } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
const grupos = pacoteDasPessoas([{ perfil: 'diarista-1', pessoa: 'bia' }, { perfil: 'visita', pessoa: 'leo' }]);
ok(/solar_perfil_diarista_1:\n.*\n.*\n    entities: \["person.bia"\]/.test(grupos) && /solar_visitas:\n.*\n.*\n    entities: \["person.leo"\]/.test(grupos), 'moradores: um grupo na central para cada perfil');
ok(/solar_todos:\n.*\n.*\n    entities: \["person.bia","person.leo"\]/.test(grupos), 'moradores: grupo com todos da casa');
const { pacoteDaPresenca, semRastreadoresAntigos } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
const presenca = JSON.parse(pacoteDaPresenca([{ nome: 'Bia {{ x }}', pessoa: 'bia', celular_mac: '02:00:00:00:00:01' }, { nome: 'Leo', pessoa: 'leo' }]).split('template: ')[1]);
ok(presenca.map((x) => x.device_tracker[0].default_entity_id).join() === 'device_tracker.presenca_rede,device_tracker.bia' && !/[{}]/.test(presenca[1].device_tracker[0].name), 'presença: um rastreador por celular cadastrado, mais o sinal da varredura');
ok(presenca.every((x) => x.device_tracker[0].attributes.desde) && !JSON.stringify(presenca).includes('presenca_rede.last_changed') && fs.readFileSync(path.join(raiz, 'pacote', 'homeassistant', 'blueprints', 'automation', 'solar', 'chegada_acender.yaml'), 'utf8').includes("state_attr(sinal_rede, 'desde')"), 'presença: "desde quando" vem do atributo, porque a central renova o last_changed a cada notícia');
ok(semRastreadoresAntigos('bia:\n  name: bia\n  track: true\n\ntv_sala:\n  name: TV\n\npresenca_rede:\n  name: x\n', [{ pessoa: 'bia' }]) === 'tv_sala:\n  name: TV\n', 'presença: sai do arquivo antigo só o que é do Solar');
const { semCelular } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
ok(semCelular([{ nome: 'Bia', celular_mac: '02-00-00-00-00-0A' }, { nome: 'Leo' }, { nome: 'Rui', celular_mac: '02:00' }, { nome: 'Ana', presencaApp: true }]).join() === 'Leo,Rui', 'presença: avisa quem está sem celular ou com o MAC errado (quem conta pelo app está coberto)');
const peloApp = JSON.parse(pacoteDaPresenca([{ nome: 'Ana', pessoa: 'ana', presencaApp: true }, { nome: 'Leo', pessoa: 'leo' }]).split('template: ')[1]);
ok(peloApp.map((x) => x.device_tracker[0].default_entity_id).join() === 'device_tracker.presenca_rede,device_tracker.ana', 'presença: quem conta pelo app do Android ganha o rastreador, sem o MAC');
{
  const { rastreadorNaPessoa } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
  const pedidos = [];
  const ws = async (m) => (pedidos.push(m), m.type === 'person/list' ? { storage: [{ id: 'ana', name: 'Ana', user_id: 'u1', device_trackers: ['device_tracker.outro'] }] } : {});
  const mudou = await rastreadorNaPessoa(ws, { pessoa: 'ana', presencaApp: true });
  const atualizada = pedidos.find((p) => p.type === 'person/update');
  ok(mudou && atualizada.device_trackers.join() === 'device_tracker.outro,device_tracker.ana' && atualizada.user_id === 'u1', 'presença: o rastreador do app entra na Pessoa sem tirar os outros');
}
const tresColunas = montar({ faz: [{ tipo: 'quadro', apagar: ['light.sala', 'switch.cafeteira'], acender: [], brilho: 50 }] });
ok(tresColunas.actions.map((a) => a.action).join() === 'light.turn_off,homeassistant.turn_off' && recusaRotina({ faz: [{ tipo: 'quadro', apagar: ['lock.porta'], acender: [] }] }) && recusaRotina({ faz: [{ tipo: 'quadro', apagar: [], acender: [] }] }), 'rotinas: apagar e acender vários');
const tempoFora = (espera) => montar({ quando: [{ tipo: 'presenca', quem: [{ id: 'person.ana', estado: 'fora' }], espera }] }).triggers[0].for.minutes;
ok(tempoFora(undefined) === 2 && tempoFora('1') === 2 && tempoFora('15') === 15, 'rotinas: tempo fora das rotinas criadas, com o mesmo mínimo');
const { semOpcaoVisitas, esperaSaudavel } = await import(new URL('../src/main/rotinas.mjs', import.meta.url));
const camposCasa = { presenca: { input: { moradores: { selector: { entity: { multiple: true, filter: { domain: 'person' } } } }, visitas: { selector: { boolean: {} } } } } };
const antiga = semOpcaoVisitas(camposCasa, { moradores: ['person.ana'], visitas: true });
ok(!antiga.campos.presenca.input.visitas && antiga.valores.moradores.join() === 'person.ana,group.solar_visitas' && semOpcaoVisitas(camposCasa, { moradores: ['person.ana'], visitas: false }).valores.moradores.length === 1, 'rotinas: Visita é um perfil na lista, e quem já contava visitas continua contando');
ok(esperaSaudavel({ espera: { seconds: 30 } }).espera.minutes === 2 && esperaSaudavel({ espera: { minutes: 5 } }).espera.minutes === 5, 'rotinas: tempo fora nunca menor que 2 minutos');
ok(recusaRotina({ nome: ' ' }) && recusaRotina({ quando: [] }) && recusaRotina({ faz: [{ tipo: 'esperar', minutos: 5 }] }) && recusaRotina({ faz: [{ tipo: 'avisar', texto: '{{ x }}' }] }), 'rotinas: incompleta é recusada');

// 10. As regras da tela Rotinas (TypeScript sem React): o que abre é o que fica gravado.
// As telas importam o idioma (e o dicionário): o esbuild junta tudo num arquivo só. Os testes conferem os textos em português.
// As telas nos testes em português (as frases conferidas são as do dicionário). O Node 21 em diante já tem um navigator,
// com o idioma do sistema (inglês na Action): troca por um em português.
Object.defineProperty(globalThis, 'navigator', { value: { language: 'pt-BR', languages: ['pt-BR'] }, configurable: true, writable: true });
const { build } = await import('esbuild');
const carregarTs = async (arq) => {
  const r = await build({ entryPoints: [arq], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
};
const arqLogica = path.join(raiz, 'src', 'renderer', 'rotinas', 'logica.ts');
const tela = await carregarTs(arqLogica);
const ligaD = [{ id: 'ligar', nome: 'Ligar' }, { id: 'desligar', nome: 'Desligar' }];
const op = (id, extra = {}) => ({ id, nome: id, comodo: '', acoes: /^(light|switch)/.test(id) ? ligaD : [], estados: [], ...extra });
const casaTela = { rotinas: [], todasAsLuzes: 'light.all', grupoTodos: 'group.solar_todos', esperaMinima: 2, opcoes: ['light.a', 'light.b', 'switch.tv', 'person.ana', 'person.rui'].map((x) => op(x)).concat(op('light.oculta', { fora: true }), op('group.solar_todos', { fora: true })) };
const varios = (domain) => ({ default: [], selector: { entity: { multiple: true, filter: { domain } } } });
const camposNovos = { moradores: varios('person'), espera: { default: { minutes: 2 }, selector: { duration: {} } }, apagar_todas: { default: true, selector: { boolean: {} } }, apagar: varios('light'), luzes: varios('light'), aparelhos_desligar: varios(['switch']), aparelhos_ligar: varios(['switch']), excecoes: varios('light'), inicio: { default: '09:00:00', selector: { time: {} } }, limite: { default: '23:00:00', selector: { time: {} } } };
const aberta = (v) => tela.aoAbrir(casaTela, camposNovos, v);
ok(aberta(null).apagar.length === 0 && aberta(null).apagar_todas === false, 'tela: rotina nova abre com tudo em Manter como está');
const convertida = aberta({ apagar_todas: true, excecoes: ['light.b'], espera: { seconds: 90 } });
ok(convertida.apagar.join() === 'light.a' && !convertida.excecoes.length && convertida.espera.minutes === 2 && convertida.limite === '23:00:00', 'tela: "apagar todas" antiga vira lista, menos as de nunca apagar');
ok(aberta({ moradores: ['person.ana', 'person.saiu'] }).moradores.join() === 'person.ana' && aberta({ moradores: ['group.solar_todos', 'person.ana'] }).moradores.join() === 'group.solar_todos', 'tela: quem saiu da casa sai da lista, e Todos vale sozinho');
ok(JSON.stringify(aberta(convertida)) === JSON.stringify(convertida), 'tela: abrir de novo não muda nada');
const lug = tela.lugaresDo(camposNovos);
const movida = tela.moverNoPacote(lug, tela.moverNoPacote(lug, convertida, 'switch.tv', 'apagar'), 'light.a', 'acender');
ok(movida.aparelhos_desligar.join() === 'switch.tv' && movida.luzes.join() === 'light.a' && !movida.apagar.length && tela.colunaNoPacote(lug, movida, 'light.a') === 'acender', 'tela: mover entre as colunas');
ok(!tela.lugaresDo({ luzes: varios('light') }), 'tela: pacote antigo na casa segue campo a campo');
ok(tela.moverPonta('ate', 1330, 1320) === 1350 && tela.moverPonta('ate', 0, 10) === 40 && tela.moverPonta('de', 1440, 1380) === 1435 && tela.horaGravada(1440) === '23:59:59', 'tela: as pontas do horário nunca se encostam');
const comLuz = tela.mudarCampo(casaTela, tela.rotinaVazia(), 'faz.0.id', 'light.a');
ok(comLuz.faz[0].acao === 'ligar' && comLuz.faz[0].brilho === 100 && !tela.mudarCampo(casaTela, comLuz, 'faz.0.id', 'switch.tv').faz[0].brilho, 'tela: trocar o aparelho limpa o que não serve');

// 11. A casa na rede: achar, conectar sem instalar de novo, e nunca mexer na casa de outro aparelho.
{
  const http = await import('node:http');
  const rede = await import(new URL('../src/main/rede.mjs', import.meta.url));
  const { rodar } = await import(new URL('../src/main/executor.mjs', import.meta.url));
  const cfg = { casaId: 'casa-1', casa: 'Casa {{ x }} "y"', assistente: 'Aurora' };
  const ouvindo = (s) => new Promise((ok2) => (s.listening ? ok2() : s.once('listening', ok2)));
  const s = http.createServer((q, r) => r.end(q.url === '/local/solar.json' ? rede.textoAnuncio(cfg, '1') : '{}')).listen(0, '127.0.0.1');
  await ouvindo(s);
  const porta = s.address().port;
  const achadas = await rede.procurarCasas({ hosts: ['127.0.0.1', 'localhost'], porta });
  ok(achadas.length === 1 && achadas[0].casa === cfg.casa && achadas[0].urls.length === 2 && !JSON.stringify(achadas).includes('casa-1'), 'rede: a mesma casa em dois endereços aparece uma vez, sem o número da licença');
  ok((await rede.mesmoLugar(achadas[0], { tipo: 'local' })) && !(await rede.mesmoLugar({ urls: ['http://10.9.8.7:8123'] }, { tipo: 'local' })) && !(await rede.mesmoLugar({ urls: ['http://10.9.8.7:8123'] }, { tipo: 'ssh', host: '10.9.8.6' })) && (await rede.mesmoLugar({ urls: ['http://10.9.8.7:8123'] }, { tipo: 'ssh', host: '10.9.8.7' })), 'rede: só instala por cima da própria casa');
  const ponte = rede.repassar('127.0.0.1', 0, porta);
  await ouvindo(ponte);
  ok((await rede.casaEm(`127.0.0.1:${ponte.address().port}`)).id === achadas[0].id, 'rede: o repasse do Windows leva até a central');
  rede.fecharParaRede();
  // O repasse conta as senhas erradas no login da central e passa o WebSocket inteiro.
  {
    const net = await import('node:net');
    const central = http.createServer((q, r) => {
      let b = '';
      q.on('data', (x) => (b += x));
      q.on('end', () => {
        r.setHeader('Content-Type', 'application/json');
        if (q.url.startsWith('/auth/login_flow/')) return r.end(JSON.parse(b).password === 'certa' ? '{"type":"create_entry","result":"x"}' : '{"type":"form","errors":{"base":"invalid_auth"}}');
        r.end(JSON.stringify({ caminho: q.url, metodo: q.method, corpo: b }));
      });
    });
    central.on('upgrade', (q, sock) => {
      sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
      sock.on('data', (x) => sock.write(`eco:${x}`));
      sock.on('end', () => sock.destroy());
      sock.on('error', () => {});
    });
    central.listen(0, '127.0.0.1');
    await ouvindo(central);
    const p2 = rede.repassar('127.0.0.1', 0, central.address().port);
    await ouvindo(p2);
    const base = `http://127.0.0.1:${p2.address().port}`;
    const login = (senha) => fetch(`${base}/auth/login_flow/abc`, { method: 'POST', body: JSON.stringify({ username: 'ana', password: senha }) });
    const comum = await fetch(`${base}/api/states?x=1`, { method: 'POST', body: 'oi' }).then((r) => r.json());
    ok(comum.caminho === '/api/states?x=1' && comum.metodo === 'POST' && comum.corpo === 'oi', 'rede: o repasse leva o pedido como veio');
    ok((await login('certa')).status === 200, 'rede: o login certo passa pelo repasse');
    for (let i = 0; i < 8; i++) await login('errada');
    const barrado = await login('certa');
    ok(barrado.status === 429 && /\d/.test((await barrado.json()).message), 'rede: oito senhas erradas na central esperam (com os minutos)');
    ok((await fetch(`${base}/api/states`)).status === 200, 'rede: a espera é só do login, o resto da central segue');
    rede.limiteDaCentral.acertou('127.0.0.1');
    rede.limiteDaCentral.acertou('::ffff:127.0.0.1');
    const eco = await new Promise((fim) => {
      const sock = net.connect(p2.address().port, '127.0.0.1', () => sock.write('GET /api/websocket HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'));
      let r = '';
      sock.on('data', (x) => {
        r += x;
        if (r.includes('\r\n\r\n') && !r.includes('eco:')) sock.write('ping');
        if (r.includes('eco:ping')) {
          sock.destroy();
          fim(r);
        }
      });
      setTimeout(() => fim(r), 3000);
    });
    ok(eco.startsWith('HTTP/1.1 101') && eco.includes('eco:ping'), 'rede: o WebSocket da central passa pelo repasse');
    rede.fecharParaRede();
    central.close();
    central.closeAllConnections();
  }
  {
    const { criarLimite } = await import(new URL('../src/main/limite.mjs', import.meta.url));
    let agora = 0;
    const l = criarLimite({ vezes: 3, minutos: 10, agora: () => agora });
    l.errou('a');
    l.errou('a');
    ok(!l.espera('a'), 'limite: dois erros ainda tentam');
    l.errou('a');
    ok(l.espera('a') === 10 && !l.espera('b'), 'limite: o terceiro erro espera dez minutos, só quem errou');
    agora = 6 * 60e3;
    ok(l.espera('a') === 4, 'limite: a espera diminui com o tempo');
    agora = 10 * 60e3 + 1;
    ok(!l.espera('a'), 'limite: passou a janela, tenta de novo');
    l.errou('a');
    l.errou('a');
    l.acertou('a');
    l.errou('a');
    ok(!l.espera('a'), 'limite: acertar zera os erros');
  }
  s.close();
  s.closeAllConnections();
  ok(['{', '{"solar":1,"id":"x","casa":"a"}', '<html>'].every((t) => !rede.conferirAnuncio(t)), 'rede: anúncio estranho é ignorado');
  ok(rede.urlDigitada('10.0.0.5') === 'http://10.0.0.5:8123' && rede.urlDigitada('casa.local:8124/') === 'http://casa.local:8124', 'rede: endereço digitado');
  const yaml = rede.pacoteDosDados(cfg, [{ id: 'a', nome: 'Ana', perfil: 'admin', pessoa: 'ana', ha_user_id: 'u', telegram_token: 'SEGREDO', usuario_ha: 'ana' }], { conjuntos: [] });
  const dados = rede.lerDados({ attributes: { dados: /dados: "(.*)"/.exec(yaml)[1] } });
  ok(dados.casa === cfg.casa && dados.moradores[0].nome === 'Ana' && !/SEGREDO|usuario_ha/.test(JSON.stringify(dados)) && !yaml.includes('{{'), 'rede: os dados publicados não levam segredos');
  ok((await rodar({ tipo: 'rede' }, 'echo oi')).codigo === -1, 'rede: nenhum comando roda na casa de outro aparelho');
}

// 12. Banheiro dos pets: o que a assistente conta, os sensores da central, a rotina de aviso e o gráfico.
{
  const ler2 = (...a) => fs.readFileSync(path.join(raiz, ...a), 'utf8').replace(/\r/g, '');
  ok(ler2('src', 'main', 'tuya.mjs') === ler2('pacote', 'assistente', 'tuya.mjs'), 'banheiro: a nuvem da assistente é a mesma do Solar (copiar src/main/tuya.mjs)');
  const { passo } = await import(new URL('../pacote/assistente/pets.mjs', import.meta.url));
  let m = null;
  const le = (state, min, extra = {}, naRede = true) => {
    const r = passo(m, { naRede, p: { state, cleaning_count: 3, alarm: 0, volume: 'full', ...extra } }, min * 60e3);
    m = r.memoria;
    return r.evento;
  };
  const primeira = le('satnd_by', 0);
  ok(primeira.lacuna && primeira.estado === 'pronta' && !primeira.visitou && le('satnd_by', 1) === null, 'banheiro: a primeira leitura é contada, e sem novidade não repete');
  ok(!le('cat_inside', 2).visitou && le('clumping', 4).visitou && le('cleaning', 6).limpou, 'banheiro: o gato saiu conta uma visita; a limpeza, uma limpeza');
  ok(le('cleaning', 7) === null && le('cleaning', 11).limpou === false, 'banheiro: repete a cada 5 minutos, sem contar de novo');
  le('cat_inside', 12);
  for (let k = 13; k < 50; k++) le('cat_inside', k);
  ok(!le('satnd_by', 50).visitou, 'banheiro: balança travada não é visita');
  le('cat_inside', 51);
  const volta = le('satnd_by', 70);
  ok(volta.lacuna && !volta.visitou, 'banheiro: sem ninguém olhando, não inventa visita');

  const { pacoteDosPets, ehBanheiro, ehDoPet, sensorDo } = await import(new URL('../src/main/banheiro.mjs', import.meta.url));
  const yaml = pacoteDosPets([{ ref: 'Abc-1', nome: 'Caixa {{ x }}' }]);
  const itens = JSON.parse(yaml.slice(yaml.indexOf('template: ') + 10));
  ok(itens[0].sensor.length === 4 && itens[0].sensor[0].default_entity_id === sensorDo('Abc-1', 'estado') && sensorDo('Abc-1', 'estado') === 'sensor.banheiro_abc_1_estado' && !itens[0].sensor[0].name.includes('{'), 'banheiro: sensores da central');
  ok(itens[0].sensor.filter((x) => ehBanheiro(x.unique_id)).length === 1 && itens[0].sensor.every((x) => ehDoPet(x.unique_id)) && !pacoteDosPets([]).includes('template:'), 'banheiro: um estado para cada; sem banheiro, nada');

  const camposBanheiro = { banheiros: { selector: { entity: { multiple: true, filter: { domain: 'sensor', integration: 'template' } } } }, horas: { default: 16, selector: { number: {} } } };
  const casaPet = { ...casaTela, opcoes: [...casaTela.opcoes, op('sensor.banheiro_a_estado', { banheiro: true }), op('sensor.outro')] };
  const abre = tela.aoAbrir(casaPet, camposBanheiro, null);
  ok(abre.banheiros.join() === 'sensor.banheiro_a_estado' && abre.horas === 16, 'banheiro: o aviso novo começa com todos os banheiros');

  const arqUso = path.join(raiz, 'src', 'renderer', 'casa', 'uso.ts');
  const uso = await carregarTs(arqUso);
  const em = (dia, h, min = 0) => new Date(2026, 4, dia, h, min).getTime();
  const agora = new Date(2026, 4, 20, 12);
  const dados = {
    registrando: true,
    estados: [['pronta', 19, 8], ['gato', 19, 9], ['secando', 19, 9, 3], ['limpando', 19, 9, 10], ['pronta', 19, 9, 12], ['gato', 19, 22], ['pronta', 19, 23], ['gato', 20, 11, 50]].map(([estado, ...q]) => ({ estado, em: em(...q) })),
    alarmes: [{ em: em(19, 8), estado: '1' }, { em: em(19, 10), estado: '5' }],
    visitas: [{ em: em(1, 0), n: 4 }, { em: em(17, 0), n: 2 }, { em: em(19, 0), n: 0 }],
    limpezas: [{ em: em(17, 0), n: 1 }],
    ultimaVisita: em(19, 9, 3),
  };
  const s7 = uso.barras(dados, 'day', 7, agora);
  const ontem = s7.barras[5];
  ok(s7.barras.length === 7 && ontem.valor === 1 && ontem.extra === 1 && s7.barras[3].valor === 2 && s7.barras[3].eventos === null, 'uso: cada dia com o maior entre os eventos e as somas');
  ok(ontem.eventos.map((e) => e.texto).join('|') === '"Gato dentro" por 1 h 0 min (balança travada?)|Tampa aberta|Limpeza|Visita de 3 min' && s7.barras[6].eventos[0].texto === 'Gato dentro agora', 'uso: o que aconteceu no dia');
  ok(s7.mediaAntes === 0 && uso.barras(dados, 'day', 30, agora).mediaAntes === null, 'uso: só compara quando há registro do período anterior inteiro');
  ok(uso.barras({ ...dados, visitas: [] }, 'day', 7, agora).media === 0.5, 'uso: a média só conta os dias com registro');
  ok(uso.inicios('week', 2, agora)[1].getDay() === 1 && uso.inicios('month', 24, agora)[0].getMonth() === 5, 'uso: semanas desde segunda e meses inteiros');

  // Pote: as refeições e os problemas na entrega.
  const pote = {
    registrando: true,
    refeicoes: [{ em: em(19, 9, 0), porcoes: 1, naMao: false }, { em: em(19, 15, 10), porcoes: 2, naMao: true }],
    problemas: [{ em: em(19, 12, 30), motivo: 'nao_soltou' }],
    somas: { refeicoes: [{ em: em(10, 0), n: 2 }, { em: em(19, 0), n: 1 }], porcoes: [], problemas: [{ em: em(19, 0), n: 1 }] },
    guardado: em(18, 0),
    ultima: null, proxima: null, naRede: true, bateria: -1,
  };
  const p7 = uso.barrasPote(pote, 'day', 7, agora);
  ok(p7.barras[5].valor === 2 && p7.barras[5].extra === 3 && p7.barras[5].alarmes === 1 && p7.barras[3].valor === 0, 'pote: refeições, porções e problemas no dia');
  ok(p7.barras[5].eventos.map((e) => e.texto).join('|') === 'Refeição de 2 porções, na mão|Não soltou a ração do horário|Refeição de 1 porção, programada' && p7.barras[5].eventos[1].alarme, 'pote: o que aconteceu no dia');
  ok(uso.barrasPote(pote, "day", 30, agora).barras[19].valor === 2 && uso.barrasPote(pote, "day", 30, agora).barras[19].eventos === null, 'pote: dias antigos só com os totais');
}

// 12b. Pote de ração: o que a assistente conta e os sensores da central.
{
  const { passoPote, planoDoPote, horariosEntre } = await import(new URL('../pacote/assistente/pets.mjs', import.meta.url));
  const plano = planoDoPote('7f0500107f0900117f1230217f200010');
  ok(plano.length === 4 && plano[2].h === 12 && plano[2].m === 30 && plano[2].porcoes === 2 && plano[2].ligado && !plano[0].ligado, 'pote: lê a programação do app');
  ok(planoDoPote('').length === 0 && planoDoPote('zz').length === 0 && planoDoPote('7f2560117f0900').length === 0, 'pote: programação estranha é ignorada');
  const hora = (dia, h, m = 0) => new Date(2026, 4, dia, h, m).getTime(); // 2026-05-18 é segunda
  const soSegunda = planoDoPote('01090011');
  ok(horariosEntre(soSegunda, hora(17, 0), hora(19, 23)).map((x) => new Date(x.em).getDate()).join() === '18', 'pote: os dias da programação (segunda no primeiro bit)');
  const p = (registro, extra = {}) => ({ meal_plan2: '7f0900117f123011', feed_record: JSON.stringify(registro), ...extra });
  const ler = (registro, agora, naRede = true, antes) => passoPote(antes, { naRede, p: p(registro) }, agora);
  const serviu = ler({ value: 1, time: hora(20, 9, 0) / 1000, type: 2 }, hora(20, 10));
  ok(serviu.evento.refeicao_em === hora(20, 9) && serviu.evento.porcoes === 1 && !serviu.evento.na_mao && serviu.evento.problema_em === 0 && serviu.evento.proxima_em === hora(20, 12, 30), 'pote: a refeição programada e a próxima');
  ok(ler({ value: 1, time: hora(20, 9, 0) / 1000, type: 2 }, hora(20, 12, 45)).evento.problema_em === 0, 'pote: o horário tem 20 minutos para soltar');
  const perdeu = ler({ value: 1, time: hora(20, 9, 0) / 1000, type: 2 }, hora(20, 12, 51));
  ok(perdeu.evento.problema_em === hora(20, 12, 30) && perdeu.evento.motivo === 'nao_soltou', 'pote: não soltou no horário é problema');
  ok(ler({ value: 1, time: hora(20, 9, 0) / 1000 }, hora(20, 12, 51), false).evento.motivo === 'sem_rede', 'pote: sem conexão no horário');
  ok(ler({ value: 2, time: hora(20, 12, 29) / 1000, type: 1 }, hora(20, 12, 51)).evento.problema_em === 0, 'pote: com o relógio um pouco adiantado não é problema');
  ok(ler({ value: 1, time: hora(20, 9, 0) / 1000 }, hora(20, 10), true, serviu.memoria).evento === null, 'pote: sem novidade não repete');

  const { pacoteDosPets, ehPote, ehBanheiro, sensorDoPote } = await import(new URL('../src/main/banheiro.mjs', import.meta.url));
  const y = pacoteDosPets([], [{ ref: 'Pt-1', nome: 'Pote {{ x }}' }]);
  const itens = JSON.parse(y.slice(y.indexOf('template: ') + 10));
  const sensores = itens[0].sensor;
  ok(itens[0].triggers[0].event_type === 'solar_pote' && sensores.length === 4 && sensores[0].default_entity_id === sensorDoPote('Pt-1', 'refeicao') && sensores.filter((x) => ehPote(x.unique_id)).length === 1 && !sensores.some((x) => ehBanheiro(x.unique_id)), 'pote: sensores da central');
  ok(sensores[0].device_class === 'timestamp' && sensores.slice(1).every((x) => x.state_class === 'total_increasing') && !sensores[0].name.includes('{'), 'pote: a última refeição é um horário, e as somas só crescem');
  const bps = ['pote_sem_servir', 'pote_problema'].map((a) => fs.readFileSync(path.join(raiz, 'pacote', 'homeassistant', 'blueprints', 'automation', 'solar', `${a}.yaml`), 'utf8'));
  ok(bps.every((t) => t.includes('device_class: timestamp') && t.includes('solar_avisar')) && bps[1].includes('attribute: problema_em'), 'pote: as rotinas de aviso escolhem os potes');
  const camposPote = { potes: { selector: { entity: { multiple: true, filter: { domain: 'sensor', integration: 'template', device_class: 'timestamp' } } } } };
  const casaPote = { ...casaTela, opcoes: [...casaTela.opcoes, op('sensor.pote_a_refeicao', { pote: true }), op('sensor.banheiro_a_estado', { banheiro: true })] };
  ok(tela.aoAbrir(casaPote, camposPote, null).potes.join() === 'sensor.pote_a_refeicao', 'pote: o aviso novo começa com todos os potes, e só eles');
}

// 13. Quem recebe os avisos: moradores e perfis, em cada rotina que manda mensagem.
{
  const { destinatarios } = await import(new URL('../pacote/assistente/casa.mjs', import.meta.url));
  const gente = [{ id: 'a', nome: 'Ana', perfil: 'admin', pessoa: 'ana' }, { id: 'b', nome: 'Rui', perfil: 'morador', pessoa: 'rui' }, { id: 'c', nome: 'Lia', perfil: 'visita', pessoa: 'lia' }];
  const nomes = (para) => destinatarios(para, gente).map((m) => m.nome).join();
  ok(nomes('admins') === 'Ana' && nomes(undefined) === 'Ana' && nomes('todos') === 'Ana,Rui,Lia' && nomes(['group.solar_todos']) === 'Ana,Rui,Lia', 'avisos: administradores e todos');
  ok(nomes(['group.solar_perfil_morador', 'person.ana', 'a']) === 'Rui,Ana' && nomes(['group.solar_visitas']) === 'Lia' && nomes([]) === '' && nomes(['group.familia', 'person.x']) === '', 'avisos: perfis e moradores, cada um uma vez, e nada de quem não é da casa');
  const avisoPara = (para) => montar({ faz: [{ tipo: 'avisar', texto: 'Oi', ...(para ? { para } : {}) }] }).actions[0].data.para;
  ok(avisoPara() === 'admins' && avisoPara(['person.ana', 'group.solar_perfil_morador']).join() === 'person.ana,group.solar_perfil_morador', 'avisos: rotina da tela manda para quem foi escolhido (antiga: os administradores)');
  ok(recusaRotina({ faz: [{ tipo: 'avisar', texto: 'Oi', para: [] }] }) && recusaRotina({ faz: [{ tipo: 'avisar', texto: 'Oi', para: ['light.sala'] }] }) && recusaRotina({ faz: [{ tipo: 'avisar', texto: 'Oi', para: ['group.familia'] }] }), 'avisos: sem ninguém, ou com algo que não é morador nem perfil, é recusada');
  // Perguntar antes de seguir: a pergunta com Sim e Não, e os passos de depois só com o Sim.
  const pergunta = montar({ faz: [{ tipo: 'perguntar', texto: 'Trancar a porta?', para: ['person.ana'], minutos: 15 }, { tipo: 'avisar', texto: 'Trancada' }] });
  const [perg, cond, depois] = pergunta.actions;
  ok(perg.action === 'script.solar_perguntar' && perg.data.para.join() === 'person.ana' && perg.data.minutos === 15 && perg.data.opcoes.map((o) => o.valor).join() === 'sim,nao' && perg.data.id.includes('this.attributes.id') && perg.continue_on_error
    && cond.condition === 'template' && cond.value_template.includes(perg.response_variable) && cond.value_template.includes("== 'sim'") && depois.action === 'script.solar_avisar'
    && pergunta.variables.solar_rotina.faz[0].minutos === 15, 'rotinas: perguntar antes de seguir só continua com o Sim');
  ok(montar({ faz: [{ tipo: 'perguntar', texto: 'Oi?' }] }).actions[0].data.para === 'admins' && montar({ faz: [{ tipo: 'perguntar', texto: 'Oi?' }] }).actions[0].data.minutos === 30
    && recusaRotina({ faz: [{ tipo: 'perguntar', texto: '' }] }) && recusaRotina({ faz: [{ tipo: 'perguntar', texto: '{{ x }}?' }] }) && recusaRotina({ faz: [{ tipo: 'perguntar', texto: 'Oi?', para: [] }] }) && recusaRotina({ faz: [{ tipo: 'perguntar', texto: 'Oi?', minutos: 0 }] }), 'rotinas: a pergunta sem quem responde vai aos administradores, e a incompleta é recusada');
  const bp = fs.readFileSync(path.join(raiz, 'pacote', 'homeassistant', 'blueprints', 'automation', 'solar', 'banheiro_sem_uso.yaml'), 'utf8');
  const blueprints = fs.readdirSync(path.join(raiz, 'pacote', 'homeassistant', 'blueprints', 'automation', 'solar')).map((a) => fs.readFileSync(path.join(raiz, 'pacote', 'homeassistant', 'blueprints', 'automation', 'solar', a), 'utf8'));
  ok(bp.includes('default: [group.solar_perfil_admin]') && blueprints.filter((t) => t.includes('solar_avisar')).every((t) => /\n    avisar:\n/.test(t) && !/para: admins/.test(t)), 'avisos: toda rotina do pacote que avisa deixa escolher quem recebe');
}

// 14. Luzes: mudar a cor não mexe no brilho, e mudar o brilho não mexe na cor.
{
  const { dadosDaLuz } = await import(new URL('../src/main/luzes.mjs', import.meta.url));
  const luz = (state, a) => ({ state, attributes: { supported_color_modes: ['color_temp', 'hs'], min_color_temp_kelvin: 2700, max_color_temp_kelvin: 6500, ...a } });
  const colorida = luz('on', { color_mode: 'hs', hs_color: [230, 85], brightness: 128 });
  const branca = luz('on', { color_mode: 'color_temp', color_temp_kelvin: 3000, brightness: 255 });
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(igual(dadosDaLuz(colorida, { brilho: 30 }), { hs_color: [230, 85], brightness_pct: 30 }) && igual(dadosDaLuz(branca, { brilho: 30 }), { color_temp_kelvin: 3000, brightness_pct: 30 }), 'luzes: o brilho mantém a cor ou o tom');
  ok(igual(dadosDaLuz(colorida, { cor: [0, 90] }), { hs_color: [0, 90], brightness_pct: 50 }) && igual(dadosDaLuz(branca, { temp: 9000 }), { color_temp_kelvin: 6500, brightness_pct: 100 }), 'luzes: a cor e o tom mantêm o brilho');
  ok(igual(dadosDaLuz(luz('off', {}), { cor: [0, 90] }), { hs_color: [0, 90] }), 'luzes: apagada, acende só com a cor');
  const soCor = { state: 'on', attributes: { supported_color_modes: ['hs'], color_mode: 'hs', hs_color: [1, 2], brightness: 255 } };
  ok(dadosDaLuz(branca, { tom: 'quente' }).color_temp_kelvin === 2700 && Array.isArray(dadosDaLuz(soCor, { tom: 'frio' }).hs_color) && dadosDaLuz({ state: 'on', attributes: { supported_color_modes: ['brightness'] } }, { tom: 'frio' }) === null, 'luzes: tons de branco em kelvin, ou um branco de cor');
  ok(dadosDaLuz({ state: 'on', attributes: { supported_color_modes: ['onoff'] } }, { brilho: 50 }) === null && dadosDaLuz({ state: 'on', attributes: { supported_color_modes: ['brightness'] } }, { cor: [1, 1] }) === null, 'luzes: a que não faz o ajuste fica de fora');
}

// Segredos cifrados na casa: o .env e os de cada morador (cofre.mjs), e a assistente abrindo com a chave do ambiente.
{
  const ler2 = (...a) => fs.readFileSync(path.join(raiz, ...a), 'utf8').replace(/\r/g, '');
  ok(ler2('src', 'main', 'cofre.mjs') === ler2('pacote', 'assistente', 'cofre.mjs'), 'cofre: o da assistente é o mesmo do Solar (copiar src/main/cofre.mjs)');
  const { cifrar, decifrar, cifrado, chaveDe, novaChave } = await import(new URL('../src/main/cofre.mjs', import.meta.url));
  const hex = novaChave();
  const chave = chaveDe(hex);
  const c = cifrar('token-inventado-123', chave);
  ok(cifrado(c) && !c.includes('token-inventado') && decifrar(c, chave) === 'token-inventado-123', 'cofre: cifra e abre com a mesma chave');
  ok(cifrar('x', chave) !== cifrar('x', chave), 'cofre: o mesmo texto não se repete cifrado');
  let recusou = false;
  try {
    decifrar(c, chaveDe(novaChave()));
  } catch {
    recusou = true;
  }
  ok(recusou, 'cofre: outra chave não abre');
  ok(decifrar('{"a":1}', null) === '{"a":1}', 'cofre: o que não está cifrado passa como veio (a casa de antes)');
  ok(!chaveDe('curta') && !chaveDe('') && chaveDe(hex)?.length === 32, 'cofre: só aceita a chave inteira');
  ok(/^[A-Za-z0-9:_-]+$/.test(c), 'cofre: o cifrado vai no .env sem aspas');
  const { PUBLICAS } = await import(new URL('../src/main/env.mjs', import.meta.url));
  ok(PUBLICAS.has('TZ') && PUBLICAS.has('COMPOSE_FILE') && PUBLICAS.has('SOLAR_CASA'), 'cofre: o fuso, os arquivos do compose e o nome da casa ficam legíveis no .env');
  ok(!PUBLICAS.has('HA_TOKEN') && !PUBLICAS.has('TELEGRAM_TOKEN') && !PUBLICAS.has('TUYA_SENHA') && !PUBLICAS.has('QUALQUER_OUTRA'), 'cofre: os segredos e o que o Solar não conhece vão cifrados');
  // A assistente: abre o ambiente ao carregar, tira a chave dele e lê o arquivo de um morador.
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-cofre-'));
  fs.mkdirSync(path.join(pasta, 'segredos'));
  fs.writeFileSync(path.join(pasta, 'segredos', 'ana.json'), cifrar(JSON.stringify({ todoist_token: 'abc' }), chave) + '\n');
  fs.writeFileSync(path.join(pasta, 'segredos', 'bia.json'), JSON.stringify({ todoist_token: 'antigo' }));
  const script = `const c = await import(${JSON.stringify(new URL('../pacote/assistente/casa.mjs', import.meta.url).href)});
    console.log(JSON.stringify({ token: process.env.TELEGRAM_TOKEN, chave: process.env.SOLAR_CHAVE ?? null, ana: c.segredosDe({ id: 'ana' }), bia: c.segredosDe({ id: 'bia' }) }));`;
  const rodou = (env) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, SOLAR_PASTA: pasta, ...env }, encoding: 'utf8' }).trim().split('\n').pop());
  const com = rodou({ SOLAR_CHAVE: hex, TELEGRAM_TOKEN: cifrar('bot-inventado', chave) });
  ok(com.token === 'bot-inventado' && com.chave === null, 'cofre: a assistente abre o .env e tira a chave do ambiente');
  ok(com.ana.todoist_token === 'abc' && com.bia.todoist_token === 'antigo', 'cofre: a assistente lê os segredos cifrados e os de antes');
  const sem = rodou({ SOLAR_CHAVE: '', TELEGRAM_TOKEN: cifrar('bot-inventado', chave) });
  ok(!sem.token && !sem.ana.todoist_token, 'cofre: sem a chave, a assistente fica sem os segredos (e não usa o cifrado como token)');
  fs.rmSync(pasta, { recursive: true, force: true });
}

// 15. Comandos do bot: cada morador vê e comanda só o que as permissões deixam.
{
  const ler2 = (...a) => fs.readFileSync(path.join(raiz, ...a), 'utf8').replace(/\r/g, '');
  ok(ler2('src', 'main', 'idiomas.mjs') === ler2('pacote', 'assistente', 'idiomas.mjs'), 'idiomas: o núcleo da assistente é o mesmo do Solar (copiar src/main/idiomas.mjs)');
  const { conferir } = await import(new URL('./idiomas.mjs', import.meta.url));
  const dic = conferir();
  ok(!dic.faltando.length, `idiomas: todo texto tem inglês e espanhol (falta: ${dic.faltando.slice(0, 3).join(' | ')}; veja node scripts/idiomas.mjs)`);
  ok(!dic.problemas.length, `idiomas: as variáveis e as marcas batem nas traduções (${dic.problemas.slice(0, 3).join(' | ')})`);
  ok(ler2('src', 'main', 'regras.mjs') === ler2('pacote', 'assistente', 'regras.mjs'), 'bot: as regras de permissão da assistente são as mesmas do Solar (copiar src/main/regras.mjs)');
  const { daCasa, status, luzes, cenas, quando } = await import(new URL('../pacote/assistente/comandos.mjs', import.meta.url));
  const { permissoesDe } = await import(new URL('../src/main/regras.mjs', import.meta.url));
  const E = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes: { friendly_name: entity_id.split('.')[1], ...attributes } });
  const agora = new Date(2026, 4, 20, 12).getTime();
  const estados = [
    E('light.sala', 'on'), E('light.quarto', 'off'), E('light.varanda', 'unavailable'), E('light.todas', 'on', { entity_id: ['light.sala'] }),
    E('lock.porta', 'locked'), E('scene.cinema', 'scening'), E('script.solar_avisar', 'off'), E('binary_sensor.janela', 'on', { device_class: 'window' }),
    E('sensor.pote_p_refeicao', new Date(agora - 3 * 36e5).toISOString(), { friendly_name: 'Pote: última refeição', proxima: new Date(agora + 864e5).toISOString() }),
  ];
  const areas = new Map([['light.quarto', 'quarto']]);
  const p = permissoesDe({ conjuntos: [{ id: 'cj', nome: 'Luzes da sala', regras: { 'tipo:luzes': 'ver', 'light.sala': 'controlar' } }], perfis: { crianca: { conjuntos: ['cj'], regras: { 'area:quarto': 'controlar' } } } });
  const adm = daCasa(estados, areas, p, { id: 'a', perfil: 'admin' });
  const cri = daCasa(estados, areas, p, { id: 'c', perfil: 'crianca' });
  ok(!adm.some((x) => x.id === 'light.todas') && adm.find((x) => x.id === 'sensor.pote_p_refeicao').dominio === 'pote', 'bot: grupos ficam de fora e o pote é pet');
  ok(cri.map((x) => `${x.id}:${x.nivel}`).join() === 'light.sala:controlar,light.quarto:controlar,light.varanda:ver', 'bot: a criança vê só o que o perfil dá (cômodo e aparelho vencem o tipo)');
  const t = status(adm, [{ morador: { nome: 'Ana' }, estado: 'home' }, { morador: { nome: 'Rui' }, estado: 'not_home' }], agora);
  ok(/Em casa: Ana\. Fora: Rui\./.test(t) && /Luzes acesas: 1 de 2 \(sala\)/.test(t) && /porta: trancada/.test(t) && /Abertas: janela/.test(t) && /Pote: última refeição hoje 09:00, próxima amanhã 12:00/.test(t) && /Sem resposta: varanda/.test(t), 'bot: o status conta a casa');
  ok(!/porta|Pote/.test(status(cri, [], agora)), 'bot: o status só traz o que o morador vê');
  const l = luzes(cri);
  ok(l.botoes.length === 3 && l.botoes[0][0].acao.id === 'light.quarto' && l.botoes[2][0].acao.tipo === 'apagar-luzes' && /varanda \(sem resposta\)/.test(l.texto), 'bot: luzes em botões, só as que comanda');
  ok(cenas(adm).botoes.length === 1 && cenas(adm).botoes[0][0].acao.id === 'scene.cinema' && !cenas(cri).botoes, 'bot: cenas sem os scripts internos do Solar');
  ok(quando(agora - 864e5, agora) === 'ontem 12:00', 'bot: datas por extenso');

  // /compras: as listas todo.* pelas permissões (o tipo Listas de compras), os itens em botões e o que anotar.
  const cb = await import(new URL('../pacote/assistente/comandos.mjs', import.meta.url));
  const comListas = [...estados, E('todo.mercado', '0', { friendly_name: 'Mercado' }), E('todo.shopping_list', '2', { friendly_name: 'Lista de compras' })];
  const pL = permissoesDe({ conjuntos: [], perfis: { crianca: { conjuntos: [], regras: { 'tipo:listas': 'ver' } }, visita: { conjuntos: [], regras: { 'tipo:luzes': 'controlar' } } } });
  const admL = cb.daCasa(comListas, areas, pL, { id: 'a', perfil: 'admin' });
  const criL = cb.daCasa(comListas, areas, pL, { id: 'c', perfil: 'crianca' });
  const visL = cb.daCasa(comListas, areas, pL, { id: 'v', perfil: 'visita' });
  ok(cb.listasDe(admL).map((x) => x.id).join() === 'todo.shopping_list,todo.mercado' && cb.oQuePode(admL).compras && cb.oQuePode(criL).compras && !cb.oQuePode(visL).compras, 'bot: /compras só para quem vê uma lista, a da casa primeiro');
  const abertos = [{ uid: 'u1', summary: 'Pão' }, { uid: 'u2', summary: ' Leite ' }];
  const ca = cb.compras(admL, cb.listasDe(admL)[0], abertos);
  ok(ca.botoes.length === 3 && ca.botoes[1][0].acao.tipo === 'comprado' && ca.botoes[1][0].acao.uid === 'u2' && ca.botoes[1][0].acao.nome === 'Leite' && ca.botoes[2][0].acao.tipo === 'ver-lista' && ca.botoes[2][0].acao.lista === 'todo.mercado' && /Lista de compras \(2\)/.test(ca.texto), 'bot: cada item vira botão de comprado, e as outras listas, botão de ver');
  const cc = cb.compras(criL, cb.listasDe(criL)[0], abertos);
  ok(/• Pão/.test(cc.texto) && !cc.botoes.some((l) => l[0].acao.tipo === 'comprado') && !/Para anotar/.test(cc.texto), 'bot: quem só vê a lista lê os itens, sem botão de comprado');
  ok(cb.itensDoTexto(' leite, pão;  café\nsabão em pó ,, ').join('|') === 'leite|pão|café|sabão em pó' && cb.itensDoTexto('a,'.repeat(30)).length === 20, 'bot: o que anotar, separado por vírgula, até 20 itens');
}

// 16. Telegram de cada morador: o link de uso único.
{
  const tg = await import(new URL('../src/main/telegram.mjs', import.meta.url));
  const agora = 1e12;
  let l = tg.comConvite([{ resumo: 'velho', morador: 'x', expira: agora - 1 }, { resumo: 'outro', morador: 'b', expira: agora + 5 }], 'a', 'codigo-1', agora);
  l = tg.comConvite(l, 'a', 'codigo-2', agora);
  ok(l.length === 2 && l.filter((c) => c.morador === 'a').length === 1 && l.find((c) => c.morador === 'a').resumo === tg.resumoDe('codigo-2') && !JSON.stringify(l).includes('codigo-2'), 'telegram: um convite por morador, guardado só como resumo, e os vencidos saem');
  const usado = tg.semConvite(l, tg.resumoDe('codigo-2'), agora + 1);
  ok(usado.morador === 'a' && usado.lista.length === 1 && tg.semConvite(usado.lista, tg.resumoDe('codigo-2'), agora).morador === null, 'telegram: o convite vale uma vez');
  ok(tg.semConvite(l, tg.resumoDe('codigo-2'), agora + tg.VALIDADE_MS + 1).morador === null && tg.semConvite(l, tg.resumoDe('codigo-1'), agora).morador === null, 'telegram: vencido ou trocado por outro não vale');
  ok(tg.linkDoConvite('casa_bot', 'abc') === 'https://t.me/casa_bot?start=abc', 'telegram: o link abre o bot com o código');
  const { mesclar } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
  ok(mesclar([{ id: 'a', nome: 'Ana', perfil: 'admin', telegram_chat: '5' }], [{ id: 'a', nome: 'Ana', telegram_chat: '9' }])[0].telegram_chat === '5', 'telegram: a tela de Moradores não muda o chat (só o link liga)');
  const perfis = { admin: {}, morador: {}, visita: {} };
  const ctx = { id: '0a1b2c3d', perfis, nomes: ['Ana', 'Bia'], logins: ['ana'] };
  ok(tg.idDoPedido('0a1b2c3d') && !tg.idDoPedido('../x') && !tg.idDoPedido('0A1B2C3D'), 'telegram: o pedido do bot só serve com um id de verdade');
  const vis = tg.moradorDoPedido({ nome: 'Bia', perfil: 'visita', chat: 42 }, ctx);
  ok(vis?.morador.nome === 'Bia 2' && vis.morador.perfil === 'visita' && !vis.morador.usuario_ha && vis.chat === '42', 'telegram: visita entra sem login e o nome não repete');
  const mor = tg.moradorDoPedido({ nome: 'Caio', perfil: 'morador', chat: '7', usuario: 'caio', senha: '12345678' }, ctx);
  ok(mor?.morador.usuario_ha === 'caio' && mor.morador.senha_ha === '12345678', 'telegram: morador entra com o login que escolheu');
  ok(
    !tg.moradorDoPedido({ nome: 'X', perfil: 'admin', chat: '7' }, ctx) &&
      !tg.moradorDoPedido({ nome: 'X', perfil: 'sumiu', chat: '7' }, ctx) &&
      !tg.moradorDoPedido({ nome: 'X', perfil: 'morador', chat: '7', usuario: 'ana', senha: '12345678' }, ctx) &&
      !tg.moradorDoPedido({ nome: 'X', perfil: 'morador', chat: '7', usuario: 'xis', senha: 'curta' }, ctx) &&
      !tg.moradorDoPedido({ nome: 'X', perfil: 'morador', chat: 'abc' }, ctx),
    'telegram: pelo bot ninguém vira administrador, nem pega login de outro',
  );
}

// 17. Visitas e hóspedes pelo bot (pacote/assistente/visitas.mjs): prazos e quem pode cadastrar.
{
  const v = await import(new URL('../pacote/assistente/visitas.mjs', import.meta.url));
  const agora = new Date(2026, 11, 20, 15, 0).getTime();
  const em = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
  const a = v.lerCadastro('visita', 'Ana', agora);
  const b = v.lerCadastro('visita', 'Ana Paula até 18h', agora);
  const c = v.lerCadastro('visita', 'Bia às 9:30', agora);
  ok(a.nome === 'Ana' && a.ate === em(20, 23, 59) && b.nome === 'Ana Paula' && b.ate === em(20, 18, 0) && c.ate === em(21, 9, 30), 'visitas: visita até a hora dada (que já passou: amanhã) ou até o fim do dia');
  const h1 = v.lerCadastro('hospede', 'Caio até 22/12', agora);
  const h2 = v.lerCadastro('hospede', 'Caio 3 dias', agora);
  const h3 = v.lerCadastro('hospede', 'Caio amanhã', agora);
  const h4 = v.lerCadastro('hospede', 'Caio até 05/01', agora);
  ok(h1.ate === em(22, 23, 59) && h2.ate === em(23, 23, 59) && h3.ate === em(21, 23, 59) && h4.ate === new Date(2027, 0, 5, 23, 59).getTime() && h1.nome === 'Caio', 'visitas: hóspede até um dia (data, dias ou amanhã; janeiro em dezembro é o ano que vem)');
  ok(v.lerCadastro('hospede', 'Caio', agora).erro && v.lerCadastro('visita', '', agora).erro && v.lerCadastro('hospede', 'Caio até 31/02', agora).erro && v.lerCadastro('hospede', 'Caio 90 dias', agora).erro, 'visitas: sem prazo, sem nome ou com data impossível pede de novo');
  ok(v.prazo(em(20, 18, 0), agora) === 'hoje às 18:00' && v.prazo(em(21, 9, 30), agora) === 'amanhã às 09:30' && v.prazo(em(21, 23, 59), agora) === 'amanhã' && v.prazo(em(24, 23, 59), agora) === '24/12', 'visitas: prazo por extenso');
  ok(v.podeCadastrar({ perfil: 'admin' }) && v.podeCadastrar({ perfil: 'morador' }) && !v.podeCadastrar({ perfil: 'crianca' }) && !v.podeCadastrar({ perfil: 'visita' }) && !v.podeCadastrar(null), 'visitas: só administrador e morador cadastram');
  const r = v.resumoDaCentral([{ nome: 'Ana', tipo: 'visita', ate: em(20, 18, 0), codigo: 'x', chat: '9' }, { nome: 'Velho', tipo: 'hospede', ate: em(19, 23, 59) }], agora);
  ok(JSON.stringify(r) === JSON.stringify({ convidados: ['Ana'], hospede: false, ate: new Date(em(20, 18, 0)).toISOString() }), 'visitas: a central sabe só quem está no prazo, sem código nem chat');
  ok(v.comoMorador({ id: 'ab', nome: 'Ana' }).perfil === 'visita', 'visitas: o convidado usa o perfil Visita');
}

// 18. Quem sai da casa perde o Telegram (src/main/moradores.mjs): o bot apaga o menu e para de responder.
{
  const { comRemovidos } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
  const l = comRemovidos({ 7: 1 }, [{ telegram_chat: '42' }, { telegram_chat: '' }], [{ telegram_chat: '7' }], 5);
  ok(JSON.stringify(l) === JSON.stringify({ 42: 5 }), 'moradores: quem sai tem o Telegram cortado; quem voltou com o mesmo chat, não', l);
  ok(JSON.stringify(comRemovidos(null, [], [], 1)) === '{}' && JSON.stringify(comRemovidos([], [], [], 1)) === '{}', 'moradores: lista de cortados vazia ou estragada vira vazia');
  const { CAMPOS_PESSOAIS } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
  const chaves = CAMPOS_PESSOAIS.map((c) => c.chave);
  ok(!['nome', 'perfil', 'usuario_ha', 'senha_ha', 'telegram_chat'].some((k) => chaves.includes(k)) && chaves.includes('tmdb_token') && chaves.includes('agendas'), 'meu perfil: muda as próprias chaves, nunca o perfil, o login ou o Telegram');
}

// 19. Agenda (src/main/agenda.mjs): o .ics de cada morador, lido no Solar (o link é segredo dele).
{
  const ag = await import(new URL('../src/main/agenda.mjs', import.meta.url));
  const ics = [
    'BEGIN:VCALENDAR', 'X-WR-CALNAME:Trabalho', 'BEGIN:VTIMEZONE', 'TZID:E. South America Standard Time', 'END:VTIMEZONE',
    'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Reunião\\, geral', 'DTSTART;TZID=America/Sao_Paulo:20261221T100000', 'DTEND;TZID=America/Sao_Paulo:20261221T110000', 'LOCATION:Sala 2', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Do Outlook', 'DTSTART;TZID=E. South America Standard Time:20261222T090000', 'DURATION:PT30M', 'X-MICROSOFT-CDO-BUSYSTATUS:TENTATIVE', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:c', 'SUMMARY:Férias', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261226', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:d', 'SUMMARY:Academia', 'DTSTART:20261221T220000Z', 'DTEND:20261221T230000Z', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4', 'EXDATE:20261223T220000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:e', 'SUMMARY:Daily', 'DTSTART;TZID=America/Sao_Paulo:20150105T093000', 'DTEND;TZID=America/Sao_Paulo:20150105T094500', 'RRULE:FREQ=DAILY', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:e', 'RECURRENCE-ID;TZID=America/Sao_Paulo:20261222T093000', 'SUMMARY:Daily (mais tarde)', 'DTSTART;TZID=America/Sao_Paulo:20261222T150000', 'DTEND;TZID=America/Sao_Paulo:20261222T151500', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:f', 'SUMMARY:Cancelado: Almoço', 'DTSTART:20261222T150000Z', 'DTEND:20261222T160000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:g', 'SUMMARY:Condomínio', 'DTSTART;TZID=America/Sao_Paulo:20261208T190000', 'DURATION:PT1H', 'RRULE:FREQ=MONTHLY;BYDAY=2TU', 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'SUMMARY:não é evento', 'END:VALARM', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const de = Date.UTC(2026, 11, 21, 3), ate = Date.UTC(2027, 1, 1, 3);
  const ev = ag.eventosDe(ics, 'x', de, ate);
  const um = (t) => ev.filter((e) => e.titulo === t);
  ok(ag.lerIcs(ics).nome === 'Trabalho' && um('Reunião, geral')[0]?.inicio === Date.UTC(2026, 11, 21, 13) && um('Reunião, geral')[0].local === 'Sala 2', 'agenda: nome, texto e o fuso de São Paulo');
  ok(um('Do Outlook')[0]?.inicio === Date.UTC(2026, 11, 22, 12) && um('Do Outlook')[0].fim - um('Do Outlook')[0].inicio === 30 * 6e4 && um('Do Outlook')[0].provisorio, 'agenda: fuso do Windows (Outlook), duração e convite sem resposta');
  ok(um('Férias')[0]?.diaTodo && um('Férias')[0].inicio === new Date(2026, 11, 24).getTime() && um('Férias')[0].fim === new Date(2026, 11, 26).getTime(), 'agenda: dia inteiro na hora daqui');
  ok(JSON.stringify(um('Academia').map((e) => new Date(e.inicio).getUTCDate())) === '[21,28,30]', 'agenda: repetição semanal com contagem e exceção', um('Academia').map((e) => new Date(e.inicio).toISOString()));
  const daily = um('Daily').filter((e) => e.inicio < Date.UTC(2026, 11, 24));
  ok(JSON.stringify(daily.map((e) => new Date(e.inicio).toISOString().slice(5, 16))) === '["12-21T12:30","12-23T12:30"]' && um('Daily (mais tarde)')[0]?.inicio === Date.UTC(2026, 11, 22, 18), 'agenda: repetição diária desde 2015, com a remarcação no lugar da original', daily.map((e) => new Date(e.inicio).toISOString()));
  ok(um('Almoço')[0]?.cancelado && !um('não é evento').length, 'agenda: cancelado pelo título, e o alarme não vira evento');
  ok(JSON.stringify(um('Condomínio').map((e) => new Date(e.inicio).toISOString().slice(0, 13))) === '["2027-01-12T22"]', 'agenda: repetição mensal pela segunda terça', um('Condomínio').map((e) => new Date(e.inicio).toISOString()));
  const f = ag.feriados(new Date(2027, 0, 1).getTime(), new Date(2027, 11, 31).getTime()).map((e) => `${new Date(e.inicio).getMonth() + 1}/${new Date(e.inicio).getDate()} ${e.titulo}`);
  ok(f.includes('2/8 Carnaval') && f.includes('2/9 Carnaval') && f.includes('3/26 Sexta-feira Santa') && f.includes('5/27 Corpus Christi') && f.includes('11/20 Consciência Negra'), 'agenda: feriados nacionais, os da Páscoa também', f);
  ok(JSON.stringify(ag.linksDe({ agendas: 'webcal://x.com/a.ics\n  https://y.com/b.ics  nada' })) === '["https://x.com/a.ics","https://y.com/b.ics"]', 'agenda: links um por linha (webcal vira https)');

  // Minhas agendas (Meu perfil): uma a uma, sem o link sair; juntar várias de uma vez sem perder as que já estão.
  const fetchDeVerdade = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const nome = { 'https://casa.test/pessoal.ics': 'Pessoal', 'https://casa.test/trabalho.ics': 'Trabalho', 'https://casa.test/familia.ics': 'Família' }[url];
    if (url.endsWith('quebrada.ics')) return new Response('', { status: 404 });
    if (url.endsWith('pagina.ics')) return new Response('<html></html>');
    return new Response(`BEGIN:VCALENDAR\r\nX-WR-CALNAME:${nome || 'Sem nome'}\r\nEND:VCALENDAR\r\n`);
  };
  try {
    const eu = { agendas: 'https://casa.test/trabalho.ics' };
    const r = await ag.comAgendasNovas(eu, 'webcal://casa.test/pessoal.ics\nhttps://casa.test/familia.ics\nhttps://casa.test/trabalho.ics\nhttps://casa.test/quebrada.ics\nhttps://casa.test/pagina.ics\nnao-e-link');
    ok(r.novos === 2 && ag.linksDe({ agendas: r.texto }).length === 3 && r.texto.startsWith('https://casa.test/trabalho.ics'), 'minhas agendas: juntar várias mantém as que já estavam', r);
    ok(r.problemas.length === 4 && r.problemas.every((p) => !p.includes('casa.test')) && r.problemas.some((p) => p.includes('já está')) && r.problemas.some((p) => p.includes('404')) && r.problemas.some((p) => p.includes('não é de uma agenda')), 'minhas agendas: repetida, quebrada e que não é agenda ficam de fora, sem mostrar o link', r.problemas);
    const lista = await ag.listaDeAgendas({ agendas: r.texto });
    ok(JSON.stringify(lista.map((a) => a.nome)) === '["Trabalho","Pessoal","Família"]' && lista.every((a) => a.site === 'casa.test' && !JSON.stringify(a).includes('.ics')), 'minhas agendas: a lista mostra nome e site, nunca o link', lista);
    const sem = ag.semAgenda({ agendas: r.texto }, lista[1].id);
    ok(JSON.stringify(ag.linksDe({ agendas: sem })) === '["https://casa.test/trabalho.ics","https://casa.test/familia.ics"]', 'minhas agendas: apagar uma deixa as outras');
    let recusou = false;
    try {
      ag.semAgenda({ agendas: sem }, 'nao-existe');
    } catch {
      recusou = true;
    }
    ok(recusou, 'minhas agendas: apagar uma que já saiu avisa');
  } finally {
    globalThis.fetch = fetchDeVerdade;
  }
  const { mesclar: juntar } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
  const antes = [{ id: 'a1', nome: 'Ana', perfil: 'admin', ha_user_id: 'u1', agendas: 'https://casa.test/x.ics' }];
  ok(juntar(antes, [{ id: 'a1', agendas: '' }], 'u1')[0].agendas && juntar(antes, [{ id: 'a1', agendas: '', limpar: ['agendas'] }], 'u1')[0].agendas === '' && juntar(antes, [{ id: 'a1', agendas: '', limpar: ['agendas'] }], 'outro')[0].agendas, 'minhas agendas: apagar a última limpa (em branco, sem pedir, mantém; de outro morador, nunca)');
}

// 20. Tempo: a previsão de 30 dias (src/main/previsao.mjs, do mordomo), 16 dias de previsão e o resto de tendência.
{
  const pv = await import(new URL('../src/main/previsao.mjs', import.meta.url));
  ok(pv.condicao(0) === 'sunny' && pv.condicao(2) === 'partlycloudy' && pv.condicao(45) === 'fog' && pv.condicao(61) === 'rainy' && pv.condicao(65) === 'pouring' && pv.condicao(96) === 'lightning-rainy' && pv.condicao(null) === null, 'tempo: código WMO vira a condição da central');
  ok(pv.mediana([3, null, 1, 2]) === 2 && pv.mediana([1, 2, 3, 4]) === 2.5 && pv.mediana([null]) === null, 'tempo: mediana das simulações');
  const datas = Array.from({ length: 45 }, (_, i) => new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10));
  const prev = { daily: { time: datas.slice(0, 16), weather_code: datas.slice(0, 16).map(() => 61), temperature_2m_max: datas.slice(0, 16).map(() => 30.04), temperature_2m_min: datas.slice(0, 16).map(() => 19), precipitation_sum: datas.slice(0, 16).map(() => 2), precipitation_probability_max: datas.slice(0, 16).map(() => 80) } };
  const membro = (v) => datas.map(() => v);
  const longo = { daily: { time: datas, temperature_2m_max_member01: membro(28), temperature_2m_max_member02: membro(32), temperature_2m_min_member01: membro(18), temperature_2m_min_member02: membro(20), precipitation_sum_member01: membro(0), precipitation_sum_member02: membro(5) } };
  const d = pv.juntar(prev, longo);
  ok(d.length === 30 && d[0].max === 30 && d[0].condicao === 'rainy' && !d[0].tendencia && d[15].data === datas[15] && d[16].tendencia && d[16].data === datas[16] && d[16].max === 30 && d[16].chance === 50 && d[16].condicao === null, 'tempo: 16 dias de previsão e depois tendência (mediana e chance), 30 no total', d[16]);
  ok(pv.juntar(prev, null).length === 16, 'tempo: sem a previsão longa, só os 16 dias');

  // Local escolhido em Meu perfil: só nome, região, coordenadas (4 casas, uns 10 m) e fuso; horas do lugar viram UTC.
  const l = pv.localLimpo({ nome: 'Cidade Inventada', regiao: 'Estado, País', latitude: -10.123456, longitude: -40.98765, fuso: 'America/Sao_Paulo', extra: 'x' });
  ok(JSON.stringify(l) === '{"nome":"Cidade Inventada","regiao":"Estado, País","latitude":-10.1235,"longitude":-40.9876,"fuso":"America/Sao_Paulo"}' && pv.localLimpo(null) === null, 'tempo: o local guardado é só o necessário, arredondado', l);
  let ruim = false;
  try {
    pv.localLimpo({ nome: 'x', latitude: 200, longitude: 0 });
  } catch {
    ruim = true;
  }
  ok(ruim, 'tempo: local sem coordenadas válidas é recusado');
  const daqui = new Date();
  const hoje = `${daqui.getFullYear()}-${String(daqui.getMonth() + 1).padStart(2, '0')}-${String(daqui.getDate()).padStart(2, '0')}`;
  const futuro = new Date(Date.now() + 5 * 36e5);
  const horaLocal = (d, off) => new Date(d.getTime() + off * 1000).toISOString().slice(0, 16); // como o Open-Meteo escreve
  const resp = {
    utc_offset_seconds: -3 * 3600,
    current: { temperature_2m: 25, relative_humidity_2m: 60, wind_speed_10m: 9, weather_code: 0, is_day: 0, uv_index: 0 },
    hourly: { time: [horaLocal(futuro, -10800)], temperature_2m: [21], weather_code: [0], precipitation: [0.4], wind_speed_10m: [7], is_day: [1] },
    daily: { time: [hoje], weather_code: [61], temperature_2m_max: [30], temperature_2m_min: [19], precipitation_sum: [3], wind_speed_10m_max: [20], sunrise: [horaLocal(new Date(Date.now() + 2 * 36e5), -10800)], sunset: [horaLocal(new Date(Date.now() - 2 * 36e5), -10800)] },
  };
  const t = pv.comoDaCentral(pv.emUtc(resp), { nome: 'Cidade Inventada' });
  ok(t.condicao === 'clear-night' && t.noite && t.umidade === 60 && t.lugar === 'Cidade Inventada' && t.horas.length === 1 && Math.abs(new Date(t.horas[0].quando).getTime() - futuro.getTime()) < 60e3 && t.horas[0].condicao === 'sunny' && t.horas[0].chuva === 0.4, 'tempo: Open-Meteo no formato da central, com as horas no fuso certo', t.horas);
  ok(t.dias[0].max === 30 && t.dias[0].condicao === 'rainy' && new Date(t.dias[0].quando).getDate() === daqui.getDate() && t.nasce && !t.poe, 'tempo: dias ao meio-dia e só o próximo nascer e pôr do sol');
}

// 21. Hoje: as tarefas do Todoist (src/main/todoist.mjs), com o token de quem usa.
{
  const td = await import(new URL('../src/main/todoist.mjs', import.meta.url));
  const real = globalThis.fetch;
  const pedidos = [];
  try {
    globalThis.fetch = async (url, op) => {
      pedidos.push(`${op?.method || 'GET'} ${url.replace('https://api.todoist.com', '')}`);
      if (op?.headers?.Authorization !== 'Bearer tok-bom') return new Response('', { status: 401 });
      if (url.includes('/tasks?') && !url.includes('cursor')) return Response.json({ results: [{ id: 'a1', content: 'Pagar a conta', due: { date: '2026-12-22' }, priority: 1 }, { id: 'a2', content: 'Sem data', priority: 1 }], next_cursor: 'c2' });
      if (url.includes('cursor=c2')) return Response.json({ results: [{ id: 'a3', content: 'Atrasada', due: { date: '2026-12-01' }, priority: 4 }, { id: 'a4', content: 'Feita', checked: true }], next_cursor: null });
      if (url.endsWith('/close')) return new Response(null, { status: 204 });
      return new Response('', { status: 404 });
    };
    const t = await td.tarefas('tok-bom');
    ok(JSON.stringify(t.map((x) => x.id)) === '["a3","a1","a2"]' && t[0].urgente && t[1].vence === '2026-12-22', 'hoje: tarefas de todas as páginas, sem as feitas, pela data', t);
    await td.concluir('tok-bom', 'a1');
    ok(pedidos.includes('POST /api/v1/tasks/a1/close'), 'hoje: concluir uma tarefa');
    let msg = '';
    try {
      await td.tarefas('tok-ruim');
    } catch (e) {
      msg = e.message;
    }
    ok(msg.includes('recusou o token') && !msg.includes('tok-ruim'), 'hoje: token recusado avisa, sem mostrar o token', msg);
    let recusou = false;
    try {
      await td.concluir('tok-bom', '../projects');
    } catch {
      recusou = true;
    }
    ok(recusou, 'hoje: id de tarefa estranho é recusado');
    const n = td.novaTarefa({ texto: '  Comprar   pão ', quando: 'amanha', urgente: true }, new Date(2026, 11, 31, 22));
    ok(n.content === 'Comprar pão' && n.due_date === '2027-01-01' && n.priority === 4 && !('due_date' in td.novaTarefa({ texto: 'x', quando: '' })), 'hoje: tarefa nova com o texto limpo, o dia certo e a urgência', n);
    let vazia = false;
    try {
      td.novaTarefa({ texto: '   ' });
    } catch {
      vazia = true;
    }
    let corpo = null;
    globalThis.fetch = async (url, op) => {
      corpo = { url, metodo: op?.method, tipo: op?.headers?.['Content-Type'], ...JSON.parse(op?.body || '{}') };
      return Response.json({ id: 'n1', content: 'Ligar para a escola', due: { date: '2026-12-21' }, priority: 1 });
    };
    const criada = await td.criar('tok-bom', { texto: 'Ligar para a escola', quando: 'hoje' });
    ok(vazia && corpo.url.endsWith('/api/v1/tasks') && corpo.metodo === 'POST' && corpo.tipo === 'application/json' && corpo.content === 'Ligar para a escola' && criada?.id === 'n1' && criada.vence === '2026-12-21', 'hoje: criar uma tarefa no Todoist (e recusar a vazia)', { corpo, criada });
    const ed = td.camposDaTarefa({ texto: 'Revisar', descricao: 'com calma', data: '2026-12-22', hora: '14:30', prazo: '2026-12-30', prioridade: 3 });
    const limpo = td.camposDaTarefa({ texto: 'Revisar', data: '', prazo: '' });
    ok(ed.due_datetime === new Date('2026-12-22T14:30:00').toISOString() && ed.deadline_date === '2026-12-30' && ed.priority === 3 && ed.description === 'com calma' && limpo.due_string === 'no date' && limpo.deadline_date === null && !('deadline_date' in td.novaTarefa({ texto: 'x' })), 'hoje: editar manda dia e hora, prazo e prioridade (vazio tira)', { ed, limpo });
    let prazoRuim = false;
    try {
      td.camposDaTarefa({ texto: 'x', prazo: '30/12/2026' });
    } catch {
      prazoRuim = true;
    }
    globalThis.fetch = async (url, op) => {
      corpo = { url, ...JSON.parse(op?.body || '{}') };
      return Response.json({ id: 'a1', content: 'Revisar', description: 'com calma', due: { date: '2026-12-22', datetime: '2026-12-22T17:30:00Z' }, deadline: { date: '2026-12-30' }, priority: 3 });
    };
    const editada = await td.editar('tok-bom', 'a1', { texto: 'Revisar', data: '2026-12-22', hora: '14:30', prazo: '2026-12-30', prioridade: 3 });
    ok(prazoRuim && corpo.url.endsWith('/api/v1/tasks/a1') && editada.prazo === '2026-12-30' && editada.prioridade === 3 && editada.descricao === 'com calma' && editada.data === '2026-12-22' && /^\d{2}:\d{2}$/.test(editada.hora), 'hoje: editar no Todoist devolve a tarefa com o prazo (e recusa prazo mal escrito)', editada);
    globalThis.fetch = async (url) => (url.includes('/api/v1/') ? new Response('', { status: 410 }) : Response.json([{ id: 9, content: 'Da API antiga', due: { date: '2026-12-21', datetime: '2026-12-21T13:00:00Z' } }]));
    const v2 = await td.tarefas('tok-bom');
    ok(v2.length === 1 && v2[0].id === '9' && v2[0].vence === '2026-12-21T13:00:00Z', 'hoje: a API antiga serve de reserva', v2);
  } finally {
    globalThis.fetch = real;
  }
}

// 22. Séries e filmes (src/main/series.mjs, do mordomo): contexto, novidades, onde assistir e a lista de cada um.
{
  const se = await import(new URL('../src/main/series.mjs', import.meta.url));
  const base = { nome: 'Série Inventada', status: 'Returning Series', temporadas: 2, temps: [{ numero: 1, data: '2025-01-10', episodios: 8 }, { numero: 2, data: '2026-12-01', episodios: 10 }], ultimo: { data: '2026-12-15', temporada: 2, episodio: 3 } };
  ok(se.contexto({ ...base, proximo: { data: '2026-12-22', temporada: 2, episodio: 4 } }, '2026-12-21').texto === 'Temporada 2 em exibição · episódio 4 de 10', 'séries: em exibição, episódio N de M');
  ok(se.contexto({ ...base, proximo: { data: '2026-12-22', temporada: 2, episodio: 10 } }, '2026-12-21').texto.includes('final da temporada'), 'séries: o final da temporada');
  ok(se.contexto({ ...base, status: 'Ended' }).tipo === 'terminou' && se.contexto({ ...base, temps: [...base.temps, { numero: 3, data: null }] }, '2026-12-21').tipo === 'confirmada', 'séries: terminou e temporada confirmada sem data');
  const antes = { ...base, proximo: null };
  ok(se.comparar(antes, { ...base, temporadas: 3, proximo: { data: '2027-03-05', temporada: 3, episodio: 1 } })[0]?.includes('temporada 3 estreia em 05/03/2027') && se.comparar(null, base).length === 0 && se.comparar(antes, { ...base, temporadas: 3, proximo: null })[0]?.includes('renovada'), 'séries: novidades de estreia e renovação (a primeira leitura só guarda)');
  const l = se.links({ nome: 'Série Inventada', onde: ['Netflix', 'Netflix Amazon Channel', 'Serviço Novo'], linkTmdb: 'https://www.themoviedb.org/x', ultimo: base.ultimo });
  ok(l.length === 2 && l[0].url.startsWith('https://www.netflix.com/search?q=S%C3%A9rie') && l[1].url === 'https://www.themoviedb.org/x' && se.links({ ...base, onde: ['Netflix'], ultimo: null }).length === 0, 'séries: onde assistir (sem os "Channel", só depois de lançar)', l);
  let d = se.comSerie({}, { id: 77, nome: 'Série Inventada' });
  let repetida = false;
  try {
    se.comSerie(d, { id: 77, nome: 'Série Inventada' });
  } catch {
    repetida = true;
  }
  ok(d.series.length === 1 && repetida && se.semSerie({ ...d, estado: { 77: base }, novidades: [{ id: 77 }] }, 77).series.length === 0 && se.arquivoDe('a1-b/../x') === 'series/a1bx.json', 'séries: acompanhar, repetir avisa, parar tira tudo dela');
  const real = globalThis.fetch;
  try {
    const hoje = new Date();
    const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    globalThis.fetch = async (url, op) => {
      if (url.includes('tvmaze')) return new Response('', { status: 404 });
      if (op?.headers?.Authorization !== 'Bearer tmdb-bom') return new Response('', { status: 401 });
      if (url.includes('/movie/now_playing')) return Response.json({ total_pages: 1, results: [{ id: 5, title: 'Filme Inventado', poster_path: '/f.jpg', popularity: 9, vote_count: 50, vote_average: 7.26 }, { id: 6, title: 'Sem pôster', poster_path: null }] });
      if (url.includes('/tv/77')) return Response.json({ name: 'Série Inventada', status: 'Returning Series', seasons: [{ season_number: 1, episode_count: 8 }], next_episode_to_air: { air_date: iso, season_number: 1, episode_number: 5, name: 'Ep' }, 'watch/providers': { results: { BR: { flatrate: [{ provider_name: 'Serviço Novo' }] } } }, external_ids: {} });
      return new Response('', { status: 404 });
    };
    const r = await se.atualizar('tmdb-bom', d);
    const t = se.paraTela(r.dados, r.erro);
    ok(!r.erro && t.cartaz.length === 1 && t.cartaz[0].nota === 7.3 && t.series[0].contexto.tipo === 'exibindo' && t.hoje.length === 1 && t.hoje[0].episodio === 5, 'séries: lê o TMDB (cartaz e a série) e acha o episódio de hoje', r.erro || t);
    const r2 = await se.atualizar('tmdb-ruim', se.comSerie({}, { id: 77, nome: 'x' }));
    ok(r2.erro?.includes('recusou o token') && !r2.erro.includes('tmdb-ruim'), 'séries: token recusado vira aviso, sem mostrar o token', r2.erro);
  } finally {
    globalThis.fetch = real;
  }
}

// 23. Cinema perto de casa (src/main/cinema.mjs, do mordomo): sessões do Ingresso.com, com o link do checkout.
{
  const ci = await import(new URL('../src/main/cinema.mjs', import.meta.url));
  ok(Math.abs(ci.km({ lat: -10, lng: -40 }, { lat: -10.1, lng: -40 }) - 11.1) < 0.2, 'cinema: distância em km');
  const ses = (time, tipo, url = `https://checkout.ingresso.com/?sessionId=${time.replace(':', '')}`) => ({ time, types: [{ name: tipo }, { name: 'Normal' }], siteURL: url });
  const filme = (id, title, rooms) => ({ id, title, contentRating: '12 anos', duration: '125', images: [{ type: 'PosterPortrait', url: `https://ingresso-a.akamaihd.net/img/${id}.jpg` }], rooms });
  const sessoes = {
    a: [
      { date: '2026-01-09', movies: [filme('1', 'Velho', [{ sessions: [ses('20:00', 'Dublado')] }])] },
      { date: '2026-01-10', movies: [filme('1', 'Filme Um', [{ sessions: [ses('21:00', 'Legendado'), ses('14:00', 'Dublado')] }]), filme('2', 'Filme Dois', [{ sessions: [ses('16:00', '3D', 'https://golpe.example/x')] }])] },
    ],
    b: [{ date: '2026-01-10', movies: [filme('1', 'Filme Um', [{ sessions: [ses('19:30', 'IMAX'), ses('19:30', 'IMAX'), { time: 'xx' }] }])] }],
  };
  const dias = ci.juntar([{ id: 'b', km: 12 }, { id: 'a', km: 3 }], sessoes, '2026-01-10');
  const um = dias[0]?.filmes.find((f) => f.titulo === 'Filme Um');
  ok(dias.length === 1 && dias[0].data === '2026-01-10' && um?.titulo === 'Filme Um' && um.cinemas[0].id === 'a' && um.cinemas[0].sessoes.map((x) => x.hora).join() === '14:00,21:00' && um.cinemas[0].sessoes[0].tipos.join() === 'dub' && um.duracao === 125 && um.poster?.startsWith('https://ingresso-a.akamaihd.net/'), 'cinema: junta por dia e filme, o cinema mais perto primeiro, horários em ordem, sem dia passado', dias);
  ok(dias[0].filmes.map((f) => f.titulo).join() === 'Filme Dois,Filme Um' && dias[0].filmes[0].cinemas[0].sessoes[0].url === null && um.cinemas[0].sessoes[0].url.startsWith('https://checkout.ingresso.com/'), 'cinema: só links do Ingresso vão para o navegador');
  const real = globalThis.fetch;
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-cinema-'));
  try {
    const hoje = new Date();
    const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    let pedidos = 0;
    let pais = 'br';
    globalThis.fetch = async (url) => {
      pedidos++;
      const u = String(url);
      if (u.includes('nominatim')) return Response.json({ address: { country_code: pais, 'ISO3166-2-lvl4': 'BR-ZZ' } });
      if (u.endsWith('/states/ZZ')) return Response.json({ cities: [{ id: '7' }, { id: '8' }] });
      if (u.includes('/theaters/city/7')) return Response.json([{ id: 11, name: 'Cine Perto - Cidade', geolocation: { lat: -10.01, lng: -40 } }, { id: 12, name: 'Cine Longe', geolocation: { lat: -12, lng: -40 } }]);
      if (u.includes('/theaters/city/8')) return new Response('', { status: 500 });
      if (u.includes('/sessions/city/7/theater/11')) return Response.json([{ date: iso, movies: [filme('5', 'Filme Cinco', [{ sessions: [ses('23:59', 'Dublado')] }])] }]);
      return new Response('', { status: 404 });
    };
    const ler = ci.criarCinema(path.join(pasta, 'cinema.json'));
    const r = await ler({ latitude: -10, longitude: -40 });
    ok(!r.erro && r.cinemas.length === 1 && r.cinemas[0].km < 2 && !('cidade' in r.cinemas[0]) && r.dias[0]?.filmes[0]?.titulo === 'Filme Cinco', 'cinema: acha os cinemas do raio e as sessões (uma cidade fora não derruba)', r);
    const antes = pedidos;
    await ler({ latitude: -10, longitude: -40 });
    ok(pedidos === antes, 'cinema: dentro de 3 horas, usa a última leitura');
    pais = 'pt';
    const fora = await ci.criarCinema(path.join(pasta, 'outro.json'))({ latitude: 38.7, longitude: -9.1 });
    ok(fora.foraDoBrasil && fora.dias.length === 0 && !fora.erro, 'cinema: fora do Brasil, sem sessões e sem erro');
  } finally {
    globalThis.fetch = real;
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

// 24. Lembretes das tarefas pelo Telegram: o Solar grava (src/main/lembretes.mjs), a assistente manda (pacote/assistente/lembretes.mjs).
{
  const le = await import(new URL('../src/main/lembretes.mjs', import.meta.url));
  const agora = Date.parse('2026-12-21T12:00:00Z');
  let d = le.daTarefa(null, 'a1', 'Pagar a conta', ['2026-12-21T13:00:00Z', '2026-12-22T09:00:00Z', '2026-12-21T13:00:00Z'], agora);
  d = le.daTarefa(d, 'b2', 'Ligar', ['2026-12-21T15:00:00Z'], agora);
  ok(d.lembretes.length === 3 && d.lembretes[0].tarefa === 'a1' && le.porTarefa(d, agora).a1.length === 2 && le.arquivoDe('a-1/..') === 'lembretes/a1.json', 'lembretes: por tarefa, sem repetir a mesma hora', d);
  const trocado = le.daTarefa(d, 'a1', 'Pagar a conta', ['2026-12-23T10:00:00Z'], agora);
  ok(le.porTarefa(trocado, agora).a1.length === 1 && le.porTarefa(trocado, agora).b2.length === 1 && le.semTarefa(trocado, 'b2').lembretes.every((l) => l.tarefa !== 'b2'), 'lembretes: editar troca só os da tarefa; concluir tira os dela');
  let passado = false;
  try {
    le.daTarefa(null, 'a1', 'x', ['2026-12-20T10:00:00Z'], agora);
  } catch {
    passado = true;
  }
  ok(passado && le.limpar({ lembretes: [{ id: 'v', tarefa: 'a', texto: 'velho', quando: '2026-12-01T10:00:00Z' }, { id: 1 }] }, agora).lembretes.length === 0, 'lembretes: hora passada é recusada; velhos e estranhos saem');
  const as = await import(new URL('../pacote/assistente/lembretes.mjs', import.meta.url));
  const lista = [
    { id: 'x1', texto: 'Na hora', quando: '2026-12-21T12:00:00Z' },
    { id: 'x2', texto: 'Atrasado', quando: '2026-12-21T09:00:00Z' },
    { id: 'x3', texto: 'Velho demais', quando: '2026-12-20T09:00:00Z' },
    { id: 'x4', texto: 'Depois', quando: '2026-12-21T12:05:00Z' },
    { id: 'x5', texto: 'Já foi', quando: '2026-12-21T11:59:00Z' },
  ];
  const v = as.vencidos(lista, { x5: agora - 30_000 }, agora);
  ok(v.map((l) => l.id).join() === 'x1,x2' && as.mensagem(v[0], agora) === 'Lembrete: Na hora' && as.mensagem(v[1], agora).startsWith('Lembrete: Atrasado (era para as '), 'lembretes: a assistente manda os da hora e os atrasados até 12 h, uma vez só', v);
}

// 25. Histórico (src/main/historico.mjs, do mordomo): o logbook da central em frases, sem o ruído.
{
  const hi = await import(new URL('../src/main/historico.mjs', import.meta.url));
  const info = (id) => ({ 'binary_sensor.porta_da_sala': { nome: 'Porta da sala', classe: 'door' }, 'binary_sensor.movimento': { nome: 'Movimento', classe: 'motion' }, 'light.sala': { nome: 'Luz da sala Luz da sala' } })[id] || {};
  const t = (min) => Date.parse('2026-12-21T12:00:00Z') / 1000 + min * 60;
  const entradas = [
    { entity_id: 'light.sala', state: 'on', when: t(1) },
    { entity_id: 'light.sala', state: 'unavailable', when: t(2) },
    { entity_id: 'light.sala', state: 'on', when: t(3) },
    { entity_id: 'binary_sensor.porta_da_sala', state: 'on', when: t(4) },
    { entity_id: 'binary_sensor.movimento', state: 'on', when: t(5) },
    { entity_id: 'person.ana', name: 'Ana', state: 'not_home', when: t(6) },
    { entity_id: 'automation.chegar', name: 'Chegar em casa', message: 'triggered by state of person.ana', when: t(7) },
    { entity_id: 'automation.relogio', name: 'A cada minuto', message: 'triggered by time pattern', when: t(8) },
    { entity_id: 'script.solar_avisar', name: 'Avisar', state: 'on', when: t(9) },
    { entity_id: 'sensor.banheiro_abc_estado', name: 'Caixa', state: 'gato', when: t(10) },
    { entity_id: 'sensor.pote_x_problemas', name: 'Pote: problemas na entrega', state: '2', when: t(11) },
    { entity_id: 'sensor.pote_x_problemas', name: 'Pote: problemas na entrega', state: '3', when: t(12) },
    { entity_id: 'lock.porta', name: 'Fechadura', state: 'unlocked', when: '2026-12-21T12:13:00Z' },
  ];
  const r = hi.acontecimentos(entradas, info, 0);
  const textos = r.map((x) => x.texto);
  ok(JSON.stringify(textos) === JSON.stringify(['Fechadura destrancou', 'Pote: problema na entrega', 'Caixa: o pet entrou', 'Rotina: Chegar em casa', 'Ana saiu de casa', 'Porta da sala abriu', 'Luz da sala acendeu']), 'histórico: frases, o mais novo em cima, sem indisponível, movimento, relógio nem os internos', textos);
  ok(r.find((x) => x.texto.startsWith('Porta'))?.tipo === 'porta' && r[0].em === Date.parse('2026-12-21T12:13:00Z') && hi.acontecimentos(entradas, info, Date.parse('2026-12-21T12:10:00Z')).length === 3, 'histórico: o tipo para o filtro e o corte dos 7 dias');
}

// 26. Impressora 3D (src/main/impressora.mjs): as Bambu Lab achadas pelo registro da central, sem nome fixo.
{
  const im = await import(new URL('../src/main/impressora.mjs', import.meta.url));
  const S = 'SERIE01';
  const r = (entity_id, unique_id, device_id = 'dev1') => ({ entity_id, unique_id, device_id, platform: 'bambu_lab' });
  const registro = [
    r('sensor.x_status', `${S}_print_status`),
    r('sensor.x_progresso', `${S}_print_progress`),
    r('sensor.x_resta', `${S}_remaining_time`),
    r('sensor.x_fim', `${S}_end_time`),
    r('sensor.x_camada', `${S}_current_layer`),
    r('sensor.x_camadas', `${S}_total_layers`),
    r('sensor.x_fase', `${S}_stage`),
    r('sensor.x_tarefa', `${S}_subtask_name`),
    r('sensor.x_bico', `${S}_nozzle_temp`),
    r('sensor.x_bico_alvo', `${S}_target_nozzle_temp`),
    r('binary_sensor.x_online', `${S}_online`),
    r('light.x_luz', `${S}_chamber_light`),
    r('camera.x_camera', `${S}_camera`),
    r('button.x_pausar', `${S}_pause`),
    r('button.x_parar', `${S}_stop`),
    r('sensor.ams_b2', `A1_${S}_AMS_AMS9_tray_2`, 'dev2'),
    r('sensor.ams_b1', `A1_${S}_AMS_AMS9_tray_1`, 'dev2'),
    { entity_id: 'sensor.outra', unique_id: `${S}_print_status`, platform: 'outra' },
  ];
  const E = {
    'sensor.x_status': { state: 'running' },
    'sensor.x_progresso': { state: '42' },
    'sensor.x_resta': { state: '1.5', attributes: { unit_of_measurement: 'h' } },
    'sensor.x_fim': { state: '2026-12-21T18:30:00+00:00' },
    'sensor.x_camada': { state: '120' },
    'sensor.x_camadas': { state: '300' },
    'sensor.x_fase': { state: 'heatbed_preheating' },
    'sensor.x_tarefa': { state: 'suporte_de_fone(2)' },
    'sensor.x_bico': { state: '219.6' },
    'sensor.x_bico_alvo': { state: '220' },
    'binary_sensor.x_online': { state: 'on' },
    'light.x_luz': { state: 'off' },
    'button.x_pausar': { state: 'unknown' },
    'button.x_parar': { state: 'unavailable' },
    'sensor.ams_b1': { state: 'Bambu PLA Basic', attributes: { name: 'Bambu PLA Basic', type: 'PLA', color: '#FF0000FF', active: true, remain: 80 } },
    'sensor.ams_b2': { state: 'Empty', attributes: { empty: true } },
  };
  const [i, outra] = im.impressorasDe(registro, (id) => E[id] || null, (id) => (id === 'dev1' ? { name: 'A1 da oficina' } : id === 'dev2' ? { name: `N2S_${S}_AMS_2` } : null));
  ok(!outra && i.nome === 'A1 da oficina' && i.ativa && i.progresso === 42 && i.restaMin === 90 && i.camada === 120 && i.camadas === 300 && i.peca === 'suporte de fone' && i.fase === 'Pré-aquecimento da mesa térmica' && i.bico === 219.6 && i.bicoAlvo === 220 && i.online && i.fim === Date.parse('2026-12-21T18:30:00Z'), 'impressora: acha pela plataforma e lê os valores pelo fim do unique_id', i);
  ok(i.camera === 'camera.x_camera' && i.luz?.id === 'light.x_luz' && !i.luz.acesa && i.botoes.pausar === 'button.x_pausar' && i.botoes.parar === null && i.vigia === 'sensor.x_status', 'impressora: câmera, luz e só os botões disponíveis', { luz: i.luz, botoes: i.botoes });
  ok(i.bandejas.length === 2 && i.bandejas[0].n === 1 && i.bandejas[0].nome === 'PLA Basic' && i.bandejas[0].cor === '#FF0000' && i.bandejas[0].ativa && i.bandejas[0].resta === 80 && i.bandejas[1].vazia, 'impressora: bandejas do AMS em ordem, com a cor e a vazia', i.bandejas);
  ok(i.bandejas.map((b) => b.posicao).join() === 'B1,B2' && im.posicaoDaBandeja(1, 3) === 'A3' && im.posicaoDaBandeja(128, 1) === 'HT-A', 'impressora: posição das bandejas como no visor (AMS 2 = B)', i.bandejas.map((b) => b.posicao));
  const [semNome] = im.impressorasDe(registro, (id) => E[id] || null, () => null);
  ok(semNome.bandejas.map((b) => b.posicao).join() === 'A1,A2', 'impressora: sem o nome do AMS, a ordem dá a letra');
  ok(im.impressorasDe([], () => null).length === 0 && im.nomeDaPeca('peca_x(3).gcode') === 'peca x', 'impressora: sem Bambu, lista vazia; nome da peça limpo');
}

// 27. Conectar impressora Bambu Lab (src/main/integracoes.mjs): o fluxo LAN da central, com uma central de mentira.
{
  const integ = await import(new URL('../src/main/integracoes.mjs', import.meta.url));
  const certos = { ip: ' 10.0.0.9 ', serie: 'ab12 cd34ef', codigo: 'x1y2z3w4' };
  ok(JSON.stringify(integ.dadosDaBambu(certos)) === JSON.stringify({ host: '10.0.0.9', serial: 'AB12CD34EF', access_code: 'x1y2z3w4' }), 'bambu: limpa o IP e põe o número de série em maiúsculas');
  const recusa = (d) => { try { integ.dadosDaBambu(d); return false; } catch { return true; } };
  ok(recusa({ ...certos, ip: '' }) && recusa({ ...certos, serie: 'ab-12' }) && recusa({ ...certos, codigo: 'a b' }), 'bambu: recusa campo vazio ou com símbolo');
  const original = globalThis.fetch;
  const central = (fim) => {
    const pedidos = [];
    globalThis.fetch = async (u, o) => {
      const corpo = o.body ? JSON.parse(o.body) : null;
      pedidos.push({ caminho: String(u).replace(/^.*\/api\//, ''), metodo: o.method, corpo });
      let r = {};
      if (o.method === 'POST' && corpo?.handler === 'bambu_lab') r = { flow_id: 'f1', type: 'form', step_id: 'user' };
      else if (corpo?.printer_mode === 'lan') r = { flow_id: 'f1', type: 'form', step_id: 'Lan' };
      else if (corpo?.access_code) r = fim;
      return new Response(JSON.stringify(r), { status: 200 });
    };
    return pedidos;
  };
  try {
    let p = central({ type: 'create_entry', title: 'AB12CD34EF' });
    const r1 = await integ.bambuConectar('http://central', 't', certos);
    const lan = p.find((x) => x.corpo?.access_code)?.corpo;
    ok(r1.ok && r1.nova && lan.host === '10.0.0.9' && lan.serial === 'AB12CD34EF' && lan.advanced && !p.some((x) => x.metodo === 'DELETE'), 'bambu: escolhe a rede local e manda os dados', lan && { ...lan, access_code: '(oculto)' });
    p = central({ type: 'abort', reason: 'already_configured_updated' });
    const r2 = await integ.bambuConectar('http://central', 't', certos);
    ok(r2.ok && r2.nova === false, 'bambu: impressora já conectada só atualiza');
    p = central({ type: 'form', step_id: 'Lan', errors: { base: 'cannot_connect_local_access_denied' } });
    const r3 = await integ.bambuConectar('http://central', 't', certos);
    ok(!r3.ok && /código de acesso/.test(r3.mensagem) && !r3.mensagem.includes('x1y2z3w4') && p.some((x) => x.metodo === 'DELETE' && x.caminho.endsWith('flow/f1')), 'bambu: erro em português, sem o código, e fecha o fluxo', r3);
  } finally {
    globalThis.fetch = original;
  }
}

// 28. Impressoras Bambu na rede (src/main/bambu-rede.mjs): o anúncio SSDP vira IP, número de série, modelo e nome.
{
  const { lerAnuncioBambu, enderecosDaRede, serieDoCertificado } = await import(new URL('../src/main/bambu-rede.mjs', import.meta.url));
  const anuncio = 'NOTIFY * HTTP/1.1\r\nHOST: 239.255.255.250:1990\r\nServer: UPnP/1.0\r\nLocation: 10.0.0.9\r\nNT: urn:bambulab-com:device:3dprinter:1\r\nUSN: serie01abc\r\nDevModel.bambu.com: N2S\r\nDevName.bambu.com: A1 da oficina\r\n\r\n';
  const p = lerAnuncioBambu(anuncio, '10.0.0.1');
  ok(p?.ip === '10.0.0.9' && p.serie === 'SERIE01ABC' && p.modelo === 'A1' && p.nome === 'A1 da oficina', 'bambu na rede: lê o anúncio da impressora', p);
  ok(lerAnuncioBambu('NOTIFY * HTTP/1.1\r\nNT: upnp:rootdevice\r\nUSN: uuid:roteador\r\n', '10.0.0.1') === null && lerAnuncioBambu(anuncio.replace('Location: 10.0.0.9', 'Location: http://x'), '10.0.0.7').ip === '10.0.0.7', 'bambu na rede: ignora outros aparelhos e usa o IP de quem mandou');
  const placas = {
    'Wi-Fi': [{ family: 'IPv4', address: '192.168.7.20', cidr: '192.168.7.20/24', internal: false }],
    'vEthernet (WSL)': [{ family: 'IPv4', address: '172.20.0.1', cidr: '172.20.0.1/20', internal: false }],
    lo: [{ family: 'IPv4', address: '127.0.0.1', cidr: '127.0.0.1/8', internal: true }],
  };
  const ends = enderecosDaRede(placas);
  ok(ends.length === 253 && ends[0] === '192.168.7.1' && ends.at(-1) === '192.168.7.254' && !ends.includes('192.168.7.20'), 'bambu na rede: varre só a rede de verdade, sem o próprio endereço', ends.length);
  ok(serieDoCertificado({ subject: { CN: '01s00x000000001' }, issuer: { CN: 'BBL CA' } }) === '01S00X000000001' && serieDoCertificado({ subject: { CN: 'mqtt.exemplo.com' }, issuer: { CN: 'X' } }) === '' && serieDoCertificado({ subject: { CN: 'ROTEADOR123' }, issuer: { O: 'Outra' } }) === '', 'bambu na rede: número de série pelo certificado, só da Bambu');
}

// 30. Meu local pelo mapa (src/main/previsao.mjs): o endereço do OpenStreetMap vira nome e região.
{
  const { nomeDoEndereco, lugarDoOsm } = await import(new URL('../src/main/previsao.mjs', import.meta.url));
  const rua = lugarDoOsm({ lat: '-10.123456', lon: '-40.987654', name: '', address: { road: 'Rua Inventada', house_number: '12', suburb: 'Bairro Novo', city: 'Vila Inventada', state: 'Estado Um', country: 'Brasil', country_code: 'br' } });
  const fora = lugarDoOsm({ lat: '1.5', lon: '2.5', name: 'Cidade Longe', address: { city: 'Cidade Longe', state: 'Região X', country: 'Terra Inventada', country_code: 'xx' } });
  ok(rua.nome === 'Rua Inventada, 12' && rua.regiao === 'Bairro Novo, Vila Inventada, Estado Um' && rua.latitude === -10.1235 && rua.longitude === -40.9877 && fora.nome === 'Cidade Longe' && fora.regiao === 'Região X, Terra Inventada' && lugarDoOsm({ lat: 'x' }) === null, 'meu local: rua com número e bairro, país só fora do Brasil, coordenadas com 4 casas (cerca de 10 m)', { rua, fora });
  const a = nomeDoEndereco({ town: 'Vila Inventada', state: 'Estado Inventado', country: 'Brasil' });
  const b = nomeDoEndereco({ state: 'Estado Inventado', country: 'Brasil' });
  const c = nomeDoEndereco(null);
  ok(a.nome === 'Vila Inventada' && a.regiao === 'Estado Inventado, Brasil' && b.nome === 'Estado Inventado' && b.regiao === 'Brasil' && c.nome === 'Ponto no mapa' && c.regiao === '', 'meu local: nome do ponto pelo endereço, e sem endereço vira "Ponto no mapa"', { a, b, c });
}

// 29. Compras (src/main/compras.mjs): os itens das listas todo.* da central e o que cada pedido vira.
{
  const co = await import(new URL('../src/main/compras.mjs', import.meta.url));
  const r = co.arrumarItens([
    { uid: '1', summary: ' Pão ', status: 'needs_action' },
    { uid: '2', summary: 'Leite', status: 'completed', description: '2 caixas' },
    { uid: '3', summary: '  ', status: 'needs_action' },
    { summary: 'sem uid', status: 'needs_action' },
    { uid: '4', summary: 'Café', status: 'needs_action', description: 'o de sempre' },
  ]);
  ok(r.abertos.map((i) => i.texto).join() === 'Pão,Café' && r.comprados.length === 1 && r.comprados[0].descricao === '2 caixas' && r.abertos[1].descricao === 'o de sempre', 'compras: abertos e comprados na ordem, sem item vazio', r);
  const recusa = (f) => { try { f(); return false; } catch { return true; } };
  ok(co.textoDoItem('  arroz   integral ') === 'arroz integral' && co.textoDoItem('x'.repeat(300)).length === 200 && recusa(() => co.textoDoItem('   ')), 'compras: texto limpo, até 200 letras, vazio recusado');
  const [s1, d1] = co.servicoDaAcao('adicionar', { texto: ' Ovos ' });
  const [s2, d2] = co.servicoDaAcao('marcar', { uid: 'u1', feito: true });
  const [s3, d3] = co.servicoDaAcao('marcar', { uid: 'u1', feito: false });
  const [s4, d4] = co.servicoDaAcao('renomear', { uid: 'u1', texto: 'Ovos caipira' });
  const [s5, d5] = co.servicoDaAcao('apagar', { uid: 'u1' });
  ok(s1 === 'add_item' && d1.item === 'Ovos' && s2 === 'update_item' && d2.status === 'completed' && d3.status === 'needs_action' && d4.rename === 'Ovos caipira' && s5 === 'remove_item' && d5.item[0] === 'u1' && co.servicoDaAcao('limpar')[0] === 'remove_completed_items', 'compras: cada pedido vira o serviço certo da central');
  ok(recusa(() => co.servicoDaAcao('marcar', {})) && recusa(() => co.servicoDaAcao('outra')), 'compras: pedido sem item ou desconhecido é recusado');
}

// 31. Bot próprio de cada morador: só tokens com cara de token, sem repetir o da casa nem o de outro morador.
{
  const { tokensProprios } = await import(new URL('../pacote/assistente/telegram.mjs', import.meta.url));
  const t = (n) => `${n}:${'x'.repeat(35)}`;
  const lista = [{ id: 'a', t: t(11111) }, { id: 'b', t: t(22222) }, { id: 'c', t: t(11111) }, { id: 'd', t: 'qualquer-coisa' }, { id: 'e', t: t(99999) }, { id: 'f', t: '' }];
  const r = tokensProprios(lista, (m) => m.t, t(99999));
  ok(r.get('a') === t(11111) && r.get('b') === t(22222) && r.size === 2, 'bot próprio: repetido, o da casa e token inválido ficam de fora');
}

// 32. Painel no celular (src/main/painel.mjs): login, sessão por cookie, só os canais do celular, arquivos só da pasta.
{
  const pn = await import(new URL('../src/main/painel.mjs', import.meta.url));
  const pedidoDe = (origin, host = '192.168.0.10:8133') => ({ headers: { host, ...(origin ? { origin } : {}) } });
  ok(pn.mesmaOrigem(pedidoDe('')) && pn.mesmaOrigem(pedidoDe('http://192.168.0.10:8133')) && !pn.mesmaOrigem(pedidoDe('http://192.168.0.10:8123'))
    && !pn.mesmaOrigem(pedidoDe('https://outro.exemplo')) && !pn.mesmaOrigem(pedidoDe('null')), 'painel: só as telas do próprio painel chamam os canais (outra porta ou outro site, não)');
  const fsx = await import('node:fs');
  const osx = await import('node:os');
  const px = await import('node:path');
  const pasta = fsx.mkdtempSync(px.join(osx.tmpdir(), 'solar-painel-'));
  fsx.writeFileSync(px.join(pasta, 'index.html'), '<!doctype html>oi');
  ok(pn.arquivoDe(pasta, '/') === px.join(pasta, 'index.html') && pn.arquivoDe(pasta, '/../segredo') === null && pn.arquivoDe(pasta, '/%2e%2e/x') === null, 'painel: só arquivos da pasta das telas');
  ok(pn.lerCookie('a=1; solar_celular=xyz; b=2') === 'xyz' && pn.lerCookie('') === '', 'painel: lê o cookie da sessão');
  ok(pn.cookieDaPorta(8133) === 'solar_celular_8133' && pn.cookieDaPorta(8134) !== pn.cookieDaPorta(8133) && pn.lerCookie('solar_celular_8133=a; solar_celular_8134=b', pn.cookieDaPorta(8134)) === 'b', 'painel: um login guardado por porta (o Solar instalado e o do código no mesmo computador)');
  const agora = Date.now();
  ok(Object.keys(pn.sessoesValidas({ a: { sessao: { moradorId: 'a' }, em: agora }, b: { sessao: { moradorId: 'b' }, em: agora - 91 * 864e5 }, c: {} }, agora)).join() === 'a', 'painel: sessão vencida ou vazia não vale');
  {
    const l = { a: { sessao: { moradorId: 'a' }, em: agora }, d: { sessao: { moradorId: 'd' }, em: agora, dormente: agora + 3600e3 }, v: { sessao: { moradorId: 'v' }, em: agora, dormente: agora - 1 } };
    ok(Object.keys(pn.sessoesValidas(l, agora)).join() === 'a,d' && Object.keys(pn.sessoesAtivas(l, agora)).join() === 'a', 'painel: quem saiu fica lembrado 12 h (dormente), sem valer como sessão; depois some');
  }
  const codigoDoPainel = pn.gerarCodigo();
  const codigos = Array.from({ length: 50 }, () => pn.gerarCodigo());
  ok(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(codigoDoPainel) && new Set(codigos).size === 50, 'painel da casa: código de 8 letras e números, sem os que se confundem');
  ok(pn.resumoDoCodigo(codigoDoPainel.toLowerCase().replace('-', ' ')) === pn.resumoDoCodigo(codigoDoPainel) && pn.resumoDoCodigo('AAAA-AAAA') !== pn.resumoDoCodigo('AAAA-AAAB'), 'painel da casa: o código vale digitado em minúsculas e sem o traço');
  let guardadas = {};
  const vistos = [];
  const conexoes = [];
  const p = pn.criarPainel({
    conexaoDoApp: (s, c, aberta) => conexoes.push([s.moradorId, aberta]),
    pasta,
    porta: 0,
    casa: () => 'Casa de Teste',
    tratador: (c) => ({ 'casa:painel': async (e, x) => ({ ok: true, celular: e.celular, x, quem: vistos.at(-1) }), 'perfil:fundo': async () => ({ ok: true }) })[c],
    comSessao: (s, fn) => (vistos.push(s.moradorId), fn()),
    entrar: async (u, s) => {
      if (s !== 'certa') throw new Error('Usuário ou senha errados.');
      return { moradorId: 'm1', nome: 'Ana', perfil: 'morador' };
    },
    entrarPainel: async (c) => {
      if (pn.resumoDoCodigo(c) !== pn.resumoDoCodigo(codigoDoPainel)) throw new Error('Código errado ou vencido.');
      return { painelId: 'p1', moradorId: '', nome: 'Sala', perfil: 'morador' };
    },
    lerSessoes: () => guardadas,
    gravarSessoes: (g) => (guardadas = g),
    estado: (s) => ({ config: { sessao: s } }),
  });
  const porta = await p.pronto();
  const quem = await (await fetch(`http://127.0.0.1:${porta}/api/casa`)).json();
  const doCelularTs = fs.readFileSync(path.join(raiz, 'src', 'renderer', 'celular.ts'), 'utf8').match(/const EVENTOS = \[([^\]]*)\]/)?.[1].match(/'[^']+'/g).map((x) => x.slice(1, -1)) || [];
  ok(doCelularTs.length === pn.EVENTOS_DO_CELULAR.size && doCelularTs.every((e) => pn.EVENTOS_DO_CELULAR.has(e)), 'painel: o celular escuta os mesmos eventos que o Solar manda (celular.ts e painel.mjs)');
  ok(quem.solar === true && quem.casa === 'Casa de Teste' && quem.dev === false && quem.seguro === false && Object.keys(quem).length === 4, 'painel: /api/casa diz só que é um Solar, o nome da casa, se é o do código e se fala HTTPS (o app do Android acha assim)');
  {
    const pedidos = [];
    const falso = (existe, aceita) => (cmd, args) => (pedidos.push([cmd, ...args].join(' ')), { status: cmd === 'netsh' ? (existe ? 0 : 1) : aceita ? 0 : 1 });
    const so = process.platform === 'win32';
    ok(!so || ((await pn.liberarNoFirewall(8133, falso(true, true))) === 'ja' && pedidos.length === 1), 'painel: com a regra no firewall, não pede nada');
    ok(!so || ((await pn.liberarNoFirewall(8133, falso(false, true))) === 'criada' && /RunAs/.test(pedidos.at(-1)) && pedidos.at(-1).includes("'remoteip=localsubnet'") && pedidos.at(-1).includes("'localport=8133'")), 'painel: sem a regra, pede ao Windows só a porta do painel e só a rede de casa');
    ok(!so || (await pn.liberarNoFirewall(8133, falso(false, false))) === 'recusada', 'painel: a pessoa recusou a permissão do Windows');
  }
  const pedir = (canal, args = [], cookie = '') => fetch(`http://127.0.0.1:${porta}/api/chamar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: JSON.stringify({ canal, args }) });
  const errada = await (await pedir('sessao:entrar', [{ usuario: 'ana', senha: 'x' }])).json();
  const r = await pedir('sessao:entrar', [{ usuario: 'ana', senha: 'certa' }]);
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  ok(!errada.valor.ok && (await r.json()).valor.ok && /HttpOnly/.test(r.headers.get('set-cookie')) && Object.keys(guardadas).length === 1 && !JSON.stringify(guardadas).includes(cookie.split('=')[1]), 'painel: entra com a senha certa e guarda só o resumo da sessão');
  const sem = await pedir('casa:painel');
  const painelErrado = await (await pedir('sessao:entrar-painel', [{ codigo: 'AAAA-AAAA' }])).json();
  const rp = await pedir('sessao:entrar-painel', [{ codigo: codigoDoPainel.toLowerCase() }]);
  const doPainel = (rp.headers.get('set-cookie') || '').split(';')[0];
  const comoPainel = await (await pedir('casa:painel', [1], doPainel)).json();
  ok(!painelErrado.valor.ok && Boolean(doPainel) && comoPainel.ok && vistos.at(-1) === '', 'painel da casa: entra com o código, sem morador');
  guardadas = Object.fromEntries(Object.entries(guardadas).filter(([, s]) => !s.sessao.painelId));
  const com = await (await pedir('casa:painel', [7], cookie)).json();
  const proibido = await pedir('instalar', [], cookie);
  const estado = await (await pedir('estado', [], cookie)).json();
  ok(sem.status === 401 && com.valor.celular === true && com.valor.x === 7 && com.valor.quem === 'm1' && proibido.status === 403 && estado.valor.config.sessao.nome === 'Ana', 'painel: sem sessão não entra; com ela, só os canais do celular, como quem entrou');
  const fora = await fetch(`http://127.0.0.1:${porta}/..%2f..%2fpackage.json`);
  const pagina = await (await fetch(`http://127.0.0.1:${porta}/`)).text();
  ok(fora.status === 404 && pagina.includes('oi'), 'painel: serve as telas e nada fora da pasta');
  // Os avisos chegam pelo /api/eventos.
  const ctl = new AbortController();
  const ev = await fetch(`http://127.0.0.1:${porta}/api/eventos`, { headers: { Cookie: cookie }, signal: ctl.signal });
  const leitor = ev.body.getReader();
  await leitor.read(); // o "retry"
  p.avisar('casa:item', { id: 'light.x' });
  p.avisar('instalar:log', { segredo: 1 });
  const pedaco = new TextDecoder().decode((await leitor.read()).value);
  ok(pedaco.includes('event: casa:item') && pedaco.includes('light.x') && !pedaco.includes('instalar'), 'painel: os avisos da casa chegam ao celular, os outros não');
  ctl.abort();
  // O app do celular pessoal com a presença: a conexão aberta conta o morador em casa (o Solar marca o tempo).
  const ctl2 = new AbortController();
  const ev2 = await fetch(`http://127.0.0.1:${porta}/api/eventos?presenca=1`, { headers: { Cookie: cookie }, signal: ctl2.signal });
  await ev2.body.getReader().read();
  const abriu = conexoes.map((x) => x.join()).join(';');
  ctl2.abort();
  await new Promise((r) => setTimeout(r, 150));
  ok(abriu === 'm1,true' && conexoes.map((x) => x.join()).join(';') === 'm1,true;m1,false', 'painel: a conexão do app com a presença avisa quando abre e quando fecha (a dos avisos, sem ela, não)');
  {
    // Sair: a sessão dorme 12 h; o celular oferece voltar sem a senha (só o nome) e volta com o mesmo token.
    const saiu = await pedir('sessao:sair', [], cookie);
    const lembrado = saiu.headers.getSetCookie().find((c) => /_lembrado=\S/.test(c) && !/Max-Age=0/.test(c))?.split(';')[0] || '';
    const depois = (await pedir('casa:painel', [], cookie)).status;
    const lista = (await (await pedir('sessao:lembradas', [], lembrado)).json()).valor;
    const semNada = (await (await pedir('sessao:lembradas')).json()).valor;
    const volta = await pedir('sessao:voltar', [], lembrado);
    const voltou = (await volta.clone().json()).valor;
    const deNovo = volta.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => !c.includes('_lembrado') && /=\S/.test(c));
    const dentro = (await pedir('casa:painel', [], deNovo)).status;
    const outraVez = (await (await pedir('sessao:voltar', [], lembrado)).json()).valor;
    ok(Boolean(lembrado) && depois === 401 && lista.length === 1 && lista[0].nome === 'Ana' && !JSON.stringify(lista).includes('m1') && semNada.length === 0 && voltou.ok && deNovo === cookie && dentro === 200 && !outraVez.ok, 'painel: quem sai fica lembrado 12 h e volta sem a senha, uma vez');
  }
  p.esquecer((s) => s.moradorId === 'm1');
  ok((await pedir('casa:painel', [], cookie)).status === 401, 'painel: morador removido, o celular dele sai');
  await (await pedir('sessao:sair', [], cookie)).text();
  await p.fechar();
  {
    // HTTPS na mesma porta: o certificado do próprio Solar; pelo HTTP, só o que o app de antes precisa.
    const { gerarCertificado, marcaDe } = await import(new URL('../src/main/certificado.mjs', import.meta.url));
    const https = await import('node:https');
    const cert = gerarCertificado();
    const x509 = new (await import('node:crypto')).X509Certificate(cert.cert);
    ok(x509.verify(x509.publicKey) && /^[0-9a-f]{64}$/.test(marcaDe(cert.cert)) && new Date(x509.validTo).getFullYear() >= new Date().getFullYear() + 19, 'certificado: assinado por ele mesmo, com a marca de 64 letras, por 20 anos');
    const ps = pn.criarPainel({ pasta, porta: 0, casa: () => 'Casa', certificado: () => cert, tratador: () => null, comSessao: (s, fn) => fn(), entrar: async (u, s) => {
      if (s !== 'certa') throw new Error('x');
      return { moradorId: 'm1', nome: 'Ana', perfil: 'morador' };
    }, entrarPainel: async () => { throw new Error('x'); }, lerSessoes: () => ({}), gravarSessoes: () => {}, estado: () => ({}) });
    const pt = await ps.pronto();
    const seguro = (caminho, { metodo = 'GET', corpo } = {}) => new Promise((ok2, falha) => {
      const q = https.request({ host: '127.0.0.1', port: pt, path: caminho, method: metodo, rejectUnauthorized: false, headers: corpo ? { 'Content-Type': 'application/json' } : {} }, (res) => {
        let b = '';
        res.on('data', (x) => (b += x));
        res.on('end', () => ok2({ status: res.statusCode, corpo: b, cookies: res.headers['set-cookie'] || [], marca: marcaDoPedido }));
      });
      let marcaDoPedido = '';
      q.on('socket', (sk) => sk.on('secureConnect', () => (marcaDoPedido = sk.getPeerCertificate().fingerprint256.replace(/:/g, '').toLowerCase())));
      q.on('error', falha);
      q.end(corpo ? JSON.stringify(corpo) : undefined);
    });
    const casaHttp = await fetch(`http://127.0.0.1:${pt}/api/casa`);
    const versao = await fetch(`http://127.0.0.1:${pt}/app.json`);
    const pagina = await fetch(`http://127.0.0.1:${pt}/`, { redirect: 'manual' });
    const login = await fetch(`http://127.0.0.1:${pt}/api/chamar`, { method: 'POST', redirect: 'manual', body: '{}' });
    ok((await casaHttp.clone().json()).seguro === true, 'painel: com o certificado, /api/casa diz que fala HTTPS');
    ok(casaHttp.status === 200 && versao.status === 200 && pagina.status === 308 && pagina.headers.get('location') === `https://127.0.0.1:${pt}/` && login.status === 308, 'painel: pelo HTTP, só achar o Solar e o app; o resto vai para o HTTPS');
    const tela = await seguro('/');
    const entrou = await seguro('/api/chamar', { metodo: 'POST', corpo: { canal: 'sessao:entrar', args: [{ usuario: 'ana', senha: 'certa' }] } });
    ok(tela.status === 200 && tela.corpo.includes('oi') && tela.marca === marcaDe(cert.cert), 'painel: as telas pelo HTTPS, com o certificado do Solar');
    ok(JSON.parse(entrou.corpo).valor.ok && entrou.cookies.length && entrou.cookies.every((c) => /; Secure/.test(c)), 'painel: o login pelo HTTPS volta com o cookie só para o HTTPS');
    await ps.fechar();
  }
  fsx.rmSync(pasta, { recursive: true, force: true });
}

// 33. Presença no Mac (src/main/presenca.mjs): a tabela ARP do Mac vira MAC -> IP, com os zeros de volta.
{
  const pr = await import(new URL('../src/main/presenca.mjs', import.meta.url));
  const arp = pr.lerArp(['? (192.168.0.5) at a:b:c:d:e:f on en0 ifscope [ethernet]', '? (192.168.0.9) at (incomplete) on en0 ifscope [ethernet]', '? (192.168.0.255) at ff:ff:ff:ff:ff:ff on en0 ifscope [ethernet]', '? (10.0.0.2) at 12:34:56:78:9a:bc on en1 ifscope [ethernet]'].join('\n'));
  ok(arp.get('0a:0b:0c:0d:0e:0f') === '192.168.0.5' && arp.get('12:34:56:78:9a:bc') === '10.0.0.2' && arp.size === 2, 'presença no Mac: lê a tabela ARP, sem os incompletos nem o broadcast');
  const cel = pr.celularesDe([{ pessoa: 'ana', celular_mac: 'A-B-C-D-E-F' }, { pessoa: 'rui', celular_mac: 'xx' }, { pessoa: '', celular_mac: '12:34:56:78:9a:bc' }]);
  ok(cel.length === 1 && cel[0].mac === '0a:0b:0c:0d:0e:0f', 'presença no Mac: só morador com Pessoa e MAC válido');
  const fs2 = await import('node:fs');
  const yml = fs2.readFileSync(new URL('../pacote/docker-compose.mac.yml', import.meta.url), 'utf8');
  ok(/PRESENCA_NO_SOLAR: "1"/.test(yml) && /process\.env\.PRESENCA_NO_SOLAR === '1'/.test(fs2.readFileSync(new URL('../pacote/assistente/presenca.mjs', import.meta.url), 'utf8')), 'presença no Mac: a assistente deixa a varredura com o Solar');
}

// 34. Outras integrações (src/main/fluxos.mjs): o catálogo da central e cada passo do assistente na tela.
{
  const fx = await import(new URL('../src/main/fluxos.mjs', import.meta.url));
  const cat = fx.catalogo({
    core: { integration: {
      shelly: { name: 'Shelly', integration_type: 'device', config_flow: true },
      google: { name: 'Google', integrations: { google_mail: { integration_type: 'service', config_flow: true, name: 'Google Mail' }, google_maps: { config_flow: false, name: 'Google Maps' } } },
      sun: { integration_type: 'service', config_flow: true },
      apelido: { integration_type: 'virtual', config_flow: true, name: 'Apelido' },
      tuya: { name: 'Tuya', config_flow: true },
      backup: { name: 'Backup', config_flow: false },
    } },
    custom: { integration: { xtend_tuya: { name: 'Xtend Tuya', config_flow: true }, minha: { name: 'Minha', config_flow: true } } },
  });
  ok(cat.map((i) => i.dominio).join() === 'google_mail,minha,shelly,sun' && cat[0].marca === 'Google', 'outras integrações: o catálogo só com assistente, sem as virtuais, as da Tuya e a Bambu');
  const con = fx.conexoes([{ entry_id: '1', domain: 'sun', source: 'import', title: 'Sol', state: 'loaded' }, { entry_id: '2', domain: 'shelly', source: 'zeroconf', title: 'Tomada', state: 'loaded' }, { entry_id: '3', domain: 'xtend_tuya', source: 'user', title: 'x', state: 'loaded' }, { entry_id: '4', domain: 'met', source: 'onboarding', title: 'Casa', state: 'loaded' }], { shelly: 'Shelly' });
  ok(con.length === 1 && con[0].id === '2' && con[0].integracao === 'Shelly', 'outras integrações: só as conexões feitas por alguém (as da central e as do Solar ficam fora)');
  ok(fx.achadas([{ flow_id: 'f1', handler: 'shelly', context: { source: 'zeroconf', title_placeholders: { name: 'Tomada da sala' } } }, { flow_id: 'f2', handler: 'shelly', context: { source: 'user' } }]).map((a) => a.fluxo + ':' + a.nome).join() === 'f1:Tomada da sala', 'outras integrações: as que a central achou na rede');
  const T = {
    'component.shelly.config.step.user.title': 'Configurar {nome}',
    'component.shelly.config.step.user.data.host': 'Endereço',
    'component.shelly.config.step.user.data_description.host': 'O IP do aparelho.',
    'component.shelly.config.step.user.data.password': 'Senha',
    'component.shelly.config.step.user.sections.avancado.name': 'Avançado',
    'component.shelly.config.step.user.sections.avancado.data.porta': 'Porta',
    'component.shelly.config.error.cannot_connect': 'Falha ao conectar',
    'component.shelly.selector.modo.options.rapido': 'Rápido',
    'component.shelly.config.abort.already_in_progress': 'Já em andamento',
  };
  const txt = (k) => T[k] || '';
  const form = fx.passoParaTela({
    type: 'form', flow_id: 'x', handler: 'shelly', step_id: 'user', description_placeholders: { nome: 'Shelly' }, errors: { base: 'cannot_connect' },
    data_schema: [
      { name: 'host', type: 'string', required: true },
      { name: 'password', selector: { text: { type: 'password' } }, required: false },
      { name: 'modo', selector: { select: { options: ['rapido', 'lento'], translation_key: 'modo' } }, required: true, default: 'lento' },
      { name: 'ligar', selector: { boolean: {} }, default: true },
      { name: 'avancado', type: 'expandable', schema: [{ name: 'porta', selector: { number: { min: 1, max: 65535 } }, default: 80 }] },
    ],
  }, txt);
  const [host, senha, modo, ligar, porta] = form.campos;
  ok(form.tipo === 'formulario' && form.titulo === 'Configurar Shelly' && form.erros.base === 'Falha ao conectar' && host.rotulo === 'Endereço' && host.ajuda === 'O IP do aparelho.' && host.obrigatorio
    && senha.tipo === 'senha' && modo.tipo === 'escolha' && modo.opcoes[0].rotulo === 'Rápido' && modo.opcoes[1].rotulo === 'lento' && modo.padrao === 'lento' && ligar.tipo === 'booleano'
    && porta.tipo === 'numero' && porta.secao === 'avancado' && porta.rotulo === 'Porta' && porta.secaoRotulo === 'Avançado', 'outras integrações: o formulário da central com os textos em português');
  ok(JSON.stringify(fx.respostas(form.campos, { host: '10.0.0.2', password: '', modo: 'rapido', ligar: 1, 'avancado.porta': '8080' })) === '{"host":"10.0.0.2","modo":"rapido","ligar":true,"avancado":{"porta":8080}}', 'outras integrações: as respostas voltam no jeito da central');
  ok(fx.passoParaTela({ type: 'menu', flow_id: 'x', handler: 'shelly', step_id: 'user', menu_options: ['a_b'] }).opcoes[0].rotulo === 'a b'
    && fx.passoParaTela({ type: 'external', flow_id: 'x', handler: 'spotify', step_id: 'auth', url: 'https://a.test' }).url === 'https://a.test'
    && fx.passoParaTela({ type: 'abort', flow_id: 'x', handler: 'shelly', reason: 'already_in_progress' }, txt).mensagem === 'Já em andamento.'
    && fx.passoParaTela({ type: 'create_entry', flow_id: 'x', handler: 'shelly', title: 'Tomada' }).tipo === 'pronto', 'outras integrações: menu, login no site, parada e fim');
}

// 35. Xiaomi (regras do mordomo): região do app (Singapura de partida), português, endereço de volta escondido, login no
// navegador (ou numa janela do Solar) e os identificadores pelo nome do aparelho.
{
  const fx = await import(new URL('../src/main/fluxos.mjs', import.meta.url));
  const ig = await import(new URL('../src/main/integracoes.mjs', import.meta.url));
  const auth = fx.passoParaTela({
    type: 'form', flow_id: 'x', handler: 'xiaomi_home', step_id: 'auth_config', errors: { base: '' },
    data_schema: [
      { name: 'cloud_server', type: 'select', options: [['cn', '中国大陆'], ['sg', 'Singapore'], ['us', 'United States']], required: true, default: 'cn' },
      { name: 'integration_language', type: 'select', options: [['en', 'English'], ['pt-BR', 'Português (Brasil)']], required: true, default: 'en' },
      { name: 'oauth_redirect_url', type: 'select', options: [['http://homeassistant.local:8123', 'http://homeassistant.local:8123']], required: true, default: 'http://homeassistant.local:8123' },
      { name: 'network_detect_config', type: 'boolean', required: true, default: false },
    ],
  });
  const de = (n) => auth.campos.find((c) => c.nome === n);
  const resp = fx.respostas(auth.campos, Object.fromEntries(auth.campos.map((c) => [c.nome, c.padrao])));
  ok(de('cloud_server').padrao === 'sg' && /Singapura/.test(de('cloud_server').ajuda) && de('integration_language').padrao === 'pt-BR' && de('oauth_redirect_url').tipo === 'fixo' && de('network_detect_config').tipo === 'fixo'
    && resp.oauth_redirect_url === 'http://homeassistant.local:8123' && resp.network_detect_config === false && resp.cloud_server === 'sg', 'xiaomi: região de partida, português e o endereço de volta sem a pessoa mexer');
  const login = fx.passoParaTela({ type: 'progress', flow_id: 'x', handler: 'xiaomi_home', step_id: 'oauth', progress_action: 'oauth', description_placeholders: { link_left: '<a href="https://account.xiaomi.com/oauth2/authorize?x=1" target="_blank">', link_right: '</a>' } }, (k) => (k.endsWith('progress.oauth') ? 'Clique {link_left}aqui{link_right} para entrar.' : ''));
  ok(login.tipo === 'externo' && login.voltaFixa && login.url.startsWith('https://account.xiaomi.com/') && login.descricao === 'Clique aqui para entrar.', 'xiaomi: o login é com a volta fixa da Xiaomi, sem o HTML no texto');
  ok(fx.caminhoDaVolta(' http://homeassistant.local:8123/api/webhook/abc-123?code=xyz&state=1 ') === '/api/webhook/abc-123?code=xyz&state=1'
    && fx.caminhoDaVolta('http://homeassistant:8123/api/webhook/a?code=1') === '/api/webhook/a?code=1'
    && !fx.caminhoDaVolta('http://outro.site/api/webhook/a?code=1') && !fx.caminhoDaVolta('http://homeassistant.local:8123/api/states?x=1')
    && !fx.caminhoDaVolta('http://homeassistant.local:8123/api/webhook/a') && !fx.caminhoDaVolta(''), 'xiaomi: o endereço colado só vale se for a volta do login');
  ok(ig.ehNomeDaXiaomi('xiaomi_us_5550001234_abc1_battery_level') && ig.ehNomeDaXiaomi('lamp2_sg_33445566') && !ig.ehNomeDaXiaomi('luminaria') && !ig.ehNomeDaXiaomi('us_open')
    && ig.nomeXiaomi('sensor', 'Aspirador', 'Bateria') === 'sensor.aspirador_bateria' && ig.nomeXiaomi('light', 'Luminária', null) === 'light.luminaria', 'xiaomi: identificadores da nuvem viram o nome do aparelho');
  const reg = [
    ['vacuum.robo', 'a'], ['sensor.robo_bateria', 'a'], ['sensor.robo_area', 'a'], ['switch.robo_tapete', 'a'], ['button.robo_pano', 'a'], ['select.robo_modo', 'a'],
    ['light.luminaria', 'b'], ['sensor.luminaria_saturacao', 'b'], ['button.luminaria_alternar', 'b'],
    ['switch.tomada', 'c'], ['switch.tomada_trava', 'c'], ['sensor.tomada_potencia', 'c'], ['sensor.tomada_falha', 'c'],
  ].map(([entity_id, device_id]) => ({ entity_id, device_id, platform: 'xiaomi_home', disabled_by: null }));
  reg.push({ entity_id: 'light.outra_marca', device_id: 'z', platform: 'tuya' });
  const classes = { 'sensor.robo_bateria': 'battery', 'sensor.tomada_potencia': 'power' };
  const xm = ig.quaisMostrarDaXiaomi(reg, (id) => classes[id] || '');
  const visiveis = reg.map((r) => r.entity_id).filter((id) => !xm.ocultar.has(id));
  ok(JSON.stringify(visiveis) === JSON.stringify(['vacuum.robo', 'light.luminaria', 'switch.tomada', 'sensor.tomada_potencia', 'light.outra_marca']) && xm.bateria.get('vacuum.robo') === 'sensor.robo_bateria',
    'xiaomi: em Dispositivos fica o aparelho em si (o robô com a bateria), e não cada ajuste do app');
}

// 36. Robô aspirador (src/main/robo.mjs): achado pelo vacuum, os extras da Xiaomi pelo unique_id, e cada pedido da tela
// conferido contra o que o robô tem.
{
  const rb = await import(new URL('../src/main/robo.mjs', import.meta.url));
  const pre = 'xiaomi_home.xiaomi_us_123456_abc1_';
  const ent = (entity_id, prop) => ({ entity_id, device_id: 'r', platform: 'xiaomi_home', unique_id: prop ? pre + prop : 'xiaomi_home.xiaomi_us_123456_abc1' });
  const reg = [
    ent('vacuum.robo'), ent('sensor.bat', 'battery_level_p_3_1'), ent('sensor.carga', 'charging_state_p_3_2'),
    ent('button.aspirar', 'start_only_sweep_a_2_4'), ent('button.pano', 'start_mop_a_2_5'),
    ent('notify.comodos', 'start_vacuum_room_sweep_a_2_16'), ent('sensor.mapa', 'room_information_p_2_16'),
    ent('select.succao', 'mode_p_2_9'), ent('select.tipo', 'sweep_type_p_2_5'),
    ent('sensor.saco', 'dust_bag_life_level_p_19_1'), ent('sensor.escova', 'brush_life_level_p_12_1'), ent('sensor.lateral', 'brush_life_level_p_13_1'),
    ent('sensor.suja', 'sewage_tank_status_p_2_97'), ent('sensor.falha', 'fault_p_2_3'), ent('sensor.falhas', 'fault_ids_p_2_66'),
    ent('sensor.ultima', 'last_clean_time_p_2_17'), ent('sensor.tempo', 'cleaning_time_p_2_7'),
  ];
  const est = {
    'vacuum.robo': { state: 'docked', attributes: { supported_features: 12828 } },
    'sensor.bat': { state: '87' }, 'sensor.carga': { state: 'Charging' },
    'sensor.mapa': { state: '{"rooms":[{"id":3,"name":"Sala"},{"id":5,"name":"Quarto"}]}' },
    'select.succao': { state: 'Turbo', attributes: { options: ['Silent', 'Standard', 'Strong', 'Turbo'] } },
    'select.tipo': { state: 'Zone', attributes: { options: ['Zone'] } },
    'sensor.saco': { state: '8' }, 'sensor.escova': { state: '91' }, 'sensor.lateral': { state: '4' },
    'sensor.suja': { state: 'Full' }, 'sensor.falha': { state: '210031' }, 'sensor.falhas': { state: '{}' },
    'sensor.ultima': { state: '1797192463' }, 'sensor.tempo': { state: '360', attributes: { unit_of_measurement: 's' } },
  };
  const [r] = rb.robosDe(reg, (id) => est[id] || null, () => ({ name: 'Robozinho' }));
  ok(r && r.nome === 'Robozinho' && r.estadoTexto === 'na base' && r.bateria === 87 && r.carregando && r.pode.pausar && r.pode.base && r.pode.localizar && r.pode.comecar && r.duracaoMin === 6 && r.ultima === 1797192463000,
    'robô: estado, bateria, o que ele sabe fazer e a última limpeza');
  ok(r.modos.map((m) => m.rotulo).join() === 'Aspirar,Pano' && r.comodos.map((c) => c.nome).join() === 'Sala,Quarto' && r.ajustes.length === 1 && r.ajustes[0].rotulo === 'Sucção' && r.ajustes[0].opcoes[3][1] === 'Turbo',
    'robô: modos, cômodos do mapa e só os ajustes que a tela conhece');
  ok(r.pecas.map((x) => `${x.rotulo}:${x.pct}:${x.baixo}`).join() === 'Saco de pó:8:true,Escova principal:91:false,Escova lateral:4:true' && r.tanques[0].texto === 'cheio'
    && r.fazer.length === 4 && r.fazer.some((f) => /tanque de água limpa/.test(f)), 'robô: peças, tanques e o que ele pede (a falha conhecida em português)');
  const s1 = rb.servicoDoRobo(r, 'comodos', [5, 3, 3, 99]);
  ok(s1.dominio === 'notify' && s1.alvo === 'notify.comodos' && s1.dados.message === '"5,3"' && rb.servicoDoRobo(r, 'base').servico === 'return_to_base'
    && rb.servicoDoRobo(r, 'ajuste', { id: 'select.succao', opcao: 'Silent' }).dados.option === 'Silent', 'robô: pedidos viram o serviço certo (cômodos entre aspas)');
  const recusa = (...a) => { try { rb.servicoDoRobo(r, ...a); return false; } catch { return true; } };
  ok(recusa('modo', 'button.outro') && recusa('ajuste', { id: 'select.succao', opcao: 'Nuclear' }) && recusa('ajuste', { id: 'select.tipo', opcao: 'Zone' }) && recusa('comodos', [99]) && recusa('apagar'),
    'robô: pedido fora do que o robô tem é recusado');
  const [outro] = rb.robosDe([{ entity_id: 'vacuum.outra_marca', platform: 'roborock' }], () => ({ state: 'cleaning', attributes: { battery_level: 50, supported_features: 8192 + 16 } }));
  ok(outro.bateria === 50 && outro.limpando && !outro.modos.length && !outro.pecas.length && outro.pode.base && !outro.pode.pausar, 'robô: de outra marca, fica o básico');
}

// 37. Eventos (src/main/eventos.mjs) e as preferências de Séries e filmes (moradores.mjs).
{
  const ev = await import(new URL('../src/main/eventos.mjs', import.meta.url));
  const mo = await import(new URL('../src/main/moradores.mjs', import.meta.url));
  // O turbo-stream: objetos com {"_<i>": <j>} e listas de índices.
  const plano = [{ _1: 2 }, 'nome', [3, 4], 'a', 'b'];
  const html = `<script>window.__reactRouterContext.streamController.enqueue(${JSON.stringify(JSON.stringify(plano))});</script>`;
  ok(JSON.stringify(ev.turbo(html)) === '{"nome":["a","b"]}', 'eventos: o turbo-stream do Sympla vira objeto');
  const perto = ev.escolherCidade([
    { city: 'Vila Nova', slug: 'vila-nova-rs', coordinates: { lat: -29, lon: -51 } },
    { city: 'Vila Nova', slug: 'vila-nova-sp', coordinates: { lat: -10, lon: -40 } },
  ], { lat: -29.1, lon: -51.1 }, 'sp');
  ok(perto.slug === 'vila-nova-sp', 'eventos: a cidade do mesmo estado vem antes da mais perto');
  const e1 = ev.evento({ id: 7, title: ' Show ', path: 'https://www.sympla.com.br/evento/x/7', image: 'javascript:x', location: 'Vila Nova, SP', startsAt: 2000, endsAt: 1000, isFree: false, price: { from: 4990 } }, { nome: 'Vila Nova', km: 3 });
  const e2 = ev.evento({ id: 8, title: 'Feira', path: 'https://outro.site/x', startsAt: 1, isFree: true }, { nome: 'Vila Nova', km: 3 });
  ok(e1.titulo === 'Show' && e1.url && !e1.imagem && e1.fim === null && e1.preco === 49.9 && !e2.url && e2.gratis, 'eventos: só links do Sympla, sem fim antes do começo, preço em reais');
  ok(ev.vivos([{ inicio: 5e6 }, { inicio: 1e6, fim: 2e6 }, { inicio: 3e6 }], 4e6).map((x) => x.inicio).join() === '3000000,5000000', 'eventos: os que já acabaram saem, sem fim vale 3 horas');
  const viz = ev.vizinhasDe([
    { lat: -20, lon: -45, tags: { name: 'Centro', population: '500.000' } },
    { lat: -20.3, lon: -45, tags: { name: 'Perto', population: '20000' } },
    { lat: -20.2, lon: -45, tags: { name: 'Maior', population: '90000' } },
    { lat: -20.2, lon: -45.1, tags: { name: 'maior' } },
    { lat: -21, lon: -45, tags: { name: 'Longe', population: '900000' } },
    { lat: -20.1, lon: -45, tags: {} },
  ], { lat: -20, lon: -45 });
  ok(viz.map((c) => c.nome).join() === 'Centro,Maior,Perto' && viz[2].km > 30 && viz[2].km < 35, 'eventos: as cidades em volta até 50 km, as maiores primeiro, sem repetir nome');
  const ph = ev.vizinhasDe(ev.doPhoton([
    { geometry: { coordinates: [-45, -20.1] }, properties: { name: 'Vila', osm_value: 'town' } },
    { geometry: { coordinates: [-45, -20.3] }, properties: { name: 'Cidade', osm_value: 'city' } },
    { properties: { name: 'Sem lugar' } },
  ]), { lat: -20, lon: -45 });
  ok(ph.map((c) => c.nome).join() === 'Cidade,Vila', 'eventos: pelo Photon, sem população, as cidades antes das vilas');
  const raio = new Map([['vila nova', 7], ['serra alta', 14]]);
  const ufs = new Set(['sc']);
  ok(JSON.stringify(ev.noRaio('Vila Nova, SC', raio, ufs)) === '{"cidade":"Vila Nova","km":7}' && !ev.noRaio('Vila Nova, SP', raio, ufs) && !ev.noRaio('Rio de Janeiro, RJ', raio, ufs) && !ev.noRaio('Evento Online', raio, ufs) && ev.noRaio('Serra Alta, sc', raio, ufs)?.km === 14, 'eventos: só os de cidade no raio, com a distância dela');
  ok(JSON.stringify(mo.PREFERENCIAS.streamings(['netflix', 'netflix', 'X Y', 'prime'])) === '["netflix","prime"]', 'séries e filmes: as preferências chegam limpas');
  {
    const gm = await import('../src/main/gmail.mjs');
    ok(gm.remetente('"Fulana de Tal" <fulana@exemplo.com>') === 'Fulana de Tal' && gm.remetente('<so@exemplo.com>') === 'so@exemplo.com' && gm.remetente('nada@exemplo.com') === 'nada@exemplo.com', 'gmail: o remetente pelo nome, ou pelo endereço');
    const r = gm.resumir({ messages: [{ id: 'a' }, { id: 'b' }], nextPageToken: 'x' }, [{ id: 'a', internalDate: '1700000000000', labelIds: ['IMPORTANT'], payload: { headers: [{ name: 'From', value: 'Loja <l@exemplo.com>' }, { name: 'Subject', value: 'Seu pedido' }] } }, null]);
    ok(r.naoLidos === 2 && r.mais && r.emails.length === 1 && r.emails[0].de === 'Loja' && r.emails[0].assunto === 'Seu pedido' && r.emails[0].importante && !('payload' in r.emails[0]), 'gmail: o resumo leva quantos, quem e o assunto, sem o corpo');
    ok(gm.ehIdDoGoogle('123456789012-abcdef0123456789abcdef.apps.googleusercontent.com') && !gm.ehIdDoGoogle('abc') && gm.ehSegredoDoGoogle('GOCSPX-abcdefghij_KLMN') && !gm.ehSegredoDoGoogle('segredo'), 'gmail: confere o ID e a chave secreta antes de abrir o login');
    {
      // O IMAP do Gmail (a senha de app), contra um servidor de mentira.
      const { EventEmitter } = await import('node:events');
      const cab1 = 'From: =?UTF-8?B?Sm/Do28gU2lsdmE=?= <joao@exemplo.com>\r\nSubject: =?ISO-8859-1?Q?Reuni=E3o_amanh=E3?=\r\n\r\n';
      const cab2 = 'From: Loja <loja@exemplo.com>\r\nSubject: Seu\r\n pedido\r\n\r\n';
      const lit = (x) => `{${Buffer.byteLength(x, 'latin1')}}\r\n${x}`;
      const vistos = [];
      const servidor = (senhaCerta) => () => {
        const sk = new EventEmitter();
        const manda = (x) => setImmediate(() => sk.emit('data', Buffer.from(x, 'latin1')));
        sk.write = (linha) => {
          const [tag, cmd] = linha.split(' ');
          vistos.push(cmd);
          if (cmd === 'LOGIN') return manda(linha.includes(senhaCerta) ? `${tag} OK logado\r\n` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)\r\n`);
          if (cmd === 'EXAMINE') return manda(`* 3 EXISTS\r\n${tag} OK [READ-ONLY] INBOX selected\r\n`);
          if (cmd === 'UID' && linha.includes('SEARCH')) return manda(`* SEARCH 10 12\r\n${tag} OK SEARCH completed\r\n`);
          if (cmd === 'UID' && linha.includes('FETCH')) return manda(`* 2 FETCH (X-GM-MSGID 1878543210987654321 X-GM-LABELS (\\Important \\Inbox) UID 12 INTERNALDATE "23-Dec-2026 10:00:00 +0000" BODY[HEADER.FIELDS (FROM SUBJECT)] ${lit(cab1)})\r\n* 1 FETCH (X-GM-MSGID 255 X-GM-LABELS (\\Inbox) UID 10 INTERNALDATE "22-Dec-2026 09:00:00 +0000" BODY[HEADER.FIELDS (FROM SUBJECT)] ${lit(cab2)})\r\n${tag} OK Success\r\n`);
        };
        sk.end = () => setImmediate(() => sk.emit('close'));
        manda('* OK Gimap ready\r\n');
        return sk;
      };
      const lido = await gm.lerPorSenha({ email: 'fulana@exemplo.com', senha: 'abcd efgh ijkl mnop' }, { conectar: servidor('abcdefghijklmnop') });
      ok(lido.naoLidos === 2 && !lido.mais && lido.emails.length === 2, 'gmail (senha de app): conta os não lidos da caixa de entrada');
      const [e1, e2] = lido.emails;
      ok(e1.de === 'João Silva' && e1.assunto === 'Reunião amanhã' && e1.importante && e1.id === BigInt('1878543210987654321').toString(16), 'gmail (senha de app): o remetente e o assunto com acento, a marca de importante e o id da web');
      ok(e2.de === 'Loja' && e2.assunto === 'Seu pedido' && !e2.importante && e2.quando < e1.quando, 'gmail (senha de app): o cabeçalho dobrado, e o mais novo primeiro');
      ok(vistos.includes('EXAMINE') && !vistos.includes('SELECT') && !vistos.includes('STORE'), 'gmail (senha de app): só olha (EXAMINE), sem marcar nada como lido');
      ok(await gm.lerPorSenha({ email: 'fulana@exemplo.com', senha: 'zzzzzzzzzzzzzzzz' }, { conectar: servidor('abcdefghijklmnop') }).then(() => false, (e) => /não aceitou/.test(e.message) && !e.message.includes('zzzz')), 'gmail (senha de app): senha errada vira frase, sem a senha');
      ok(gm.ehSenhaDeApp('abcd efgh ijkl mnop') && !gm.ehSenhaDeApp('abc') && gm.ehEmail('a@b.com') && !gm.ehEmail('ab.com'), 'gmail (senha de app): confere o e-mail e as 16 letras');
    }
    const duo = await import('../src/main/duolingo.mjs');
    const dec = (x) => duo.decidir({ dia: '2026-12-23', hm: '20:30', lembrete: '20:00', avisadoEm: null, ultimoDia: '2026-12-22', ...x });
    ok(dec({}) === 'lembrar' && dec({ hm: '19:59' }) === null && dec({ hm: '23:00' }) === null && dec({ avisadoEm: '2026-12-23' }) === null, 'duolingo: lembra uma vez, da hora escolhida até as 23 h');
    ok(dec({ ultimoDia: '2026-12-23', avisadoEm: '2026-12-23' }) === 'tirar' && dec({ ultimoDia: '2026-12-23' }) === null && dec({ ultimoDia: '2026-12-23', avisadoEm: '2026-12-23:feita' }) === null, 'duolingo: fez a lição, o aviso de hoje sai (uma vez)');
    ok(duo.horaDoLembrete({ duolingo_lembrete: '21:15' }) === '21:15' && duo.horaDoLembrete({ duolingo_lembrete: '25:00' }) === '20:00' && duo.horaDoLembrete({}) === '20:00', 'duolingo: a hora do lembrete, 20:00 sem uma válida');
    ok(duo.usuarioDe(' @fulano ') === 'fulano' && duo.usuarioDe('https://www.duolingo.com/profile/Fulano_1?via=x') === 'Fulano_1', 'duolingo: o usuário, também colado do endereço do perfil');
    const resposta = (corpo) => async () => ({ ok: true, json: async () => corpo });
    const p = await duo.lerPerfil('fulano', { buscar: resposta({ users: [{ streak: 12, streakData: { currentStreak: { endDate: '2026-12-23' } } }] }) });
    ok(p.sequencia === 12 && p.ultimoDia === '2026-12-23', 'duolingo: a sequência e o último dia do perfil público');
    ok(await duo.lerPerfil('ninguem', { buscar: resposta({ users: [] }) }).then(() => false, (e) => e.naoAchou === true), 'duolingo: usuário que não existe diz que não achou');
  }
  {
    const pv = await import('../src/main/previsao.mjs');
    const min = (iso) => Math.round(Date.parse(iso) / 60e3);
    const londres = pv.solDoDia(51.5, -0.13, '2026-06-21');
    ok(Math.abs(min(londres.nasce) - min('2026-06-21T03:43:00Z')) <= 3 && Math.abs(min(londres.poe) - min('2026-06-21T20:21:00Z')) <= 3, 'tempo: o nascer e o pôr do sol de um dia (Londres no solstício)');
    ok(pv.solDoDia(69.65, 18.96, '2026-06-21').nasce === null, 'tempo: sem nascer nem pôr no sol da meia-noite');
  }
  {
    const r = mo.PREFERENCIAS.resumoDoDia;
    ok(r({ manha: '06:00', noite: null }) === undefined && r(undefined) === undefined, 'resumo do dia: o padrão (de manhã às 6h) não se grava');
    ok(JSON.stringify(r({ manha: null, noite: '21:30' })) === '{"manha":null,"noite":"21:30"}', 'resumo do dia: desligar a manhã e ligar a noite');
    ok(JSON.stringify(r({ manha: '25:00', noite: 'x; rm' })) === undefined || r({ manha: '25:00', noite: 'x' }) === undefined, 'resumo do dia: hora que não é hora volta ao padrão');
  }
}

// Spotify (spotify.mjs) e o computador da casa (computador.mjs): as partes que não falam com a rede nem com o Windows.
{
  const sp = await import(new URL('../src/main/spotify.mjs', import.meta.url));
  ok(JSON.stringify(sp.pedidoDe('volume', 42)) === '["PUT","/me/player/volume?volume_percent=42"]' && sp.pedidoDe('repetir', 'track')[1].endsWith('state=track') && sp.pedidoDe('aparelho', 'abc-1')[2].device_ids[0] === 'abc-1', 'spotify: os pedidos viram as chamadas certas');
  const recusa = (f) => { try { f(); return false; } catch { return true; } };
  ok(recusa(() => sp.pedidoDe('volume', 150)) && recusa(() => sp.pedidoDe('repetir', 'sempre')) && recusa(() => sp.pedidoDe('aparelho', '../x')) && recusa(() => sp.pedidoDe('apagar')), 'spotify: pedido fora do esperado não vai à API');
  const r = sp.resumir({ is_playing: true, progress_ms: 1000, shuffle_state: true, repeat_state: 'context', item: { name: 'Música', duration_ms: 5000, artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'Disco', images: [{ url: 'g' }, { url: 'p' }] } }, device: { id: 'd', name: 'Sala', type: 'Speaker', volume_percent: 30 } });
  ok(r.ativo && r.tocando && r.artistas === 'A, B' && r.capa === 'g' && r.capaPequena === 'p' && r.aparelho.volume === 30 && r.repetir === 'context' && !sp.resumir(null).ativo, 'spotify: o resumo da tela, sem nada da conta');
  const l = sp.montarLetra({ syncedLyrics: '[00:01.50] um\n[01:02.00] dois\nsem tempo' });
  ok(l.sincronizada && l.linhas.length === 2 && l.linhas[1].t === 62 && !sp.montarLetra({}) && sp.montarLetra({ plainLyrics: 'a\nb' }).linhas.length === 2, 'spotify: a letra sincronizada e a simples');
  {
    // Cada morador com o próprio app: o token se renova com o Client ID guardado na conta, mesmo sem o da casa.
    const corpos = [];
    const buscar = async (url, op = {}) => {
      if (String(url).includes('/api/token')) {
        corpos.push(String(op.body));
        return new Response(JSON.stringify({ access_token: 'a', expires_in: 3600 }), { status: 200 });
      }
      return new Response(null, { status: 204 });
    };
    const daConta = 'a'.repeat(32);
    const s = sp.criarSpotify({ lerConta: async () => ({ refresh: 'r', nome: 'x', clientId: daConta }), gravarConta: async () => {}, clientId: async () => '', buscar });
    const e = await s.estado('m1');
    const semConta = await sp.criarSpotify({ lerConta: async () => null, gravarConta: async () => {}, clientId: async () => '', buscar }).estado('m2');
    ok(corpos.length === 1 && corpos[0].includes(`client_id=${daConta}`) && !e.semConta && semConta.semConta && semConta.semChave, 'spotify: cada um com o próprio app, sem precisar do da casa');
  }
  {
    // Play sem nada carregado: começa a última coisa ouvida, da playlist a partir da música, no aparelho de agora.
    const pedidos = [];
    const buscar = async (url, op = {}) => {
      const u = String(url);
      if (u.includes('/api/token')) return new Response(JSON.stringify({ access_token: 'a', expires_in: 3600 }), { status: 200 });
      pedidos.push([op.method, u.replace(/^https:\/\/[^/]+\/v1/, ''), op.body]);
      if (u.endsWith('/me/player')) return new Response(JSON.stringify({ device: { id: 'pc-1' }, item: null }), { status: 200 });
      if (u.includes('recently-played')) return new Response(JSON.stringify({ items: [{ track: { uri: 'spotify:track:t1' }, context: { uri: 'spotify:playlist:p1' } }] }), { status: 200 });
      return new Response(null, { status: 204 });
    };
    const conta = { refresh: 'r', nome: 'x', clientId: 'b'.repeat(32), escopos: 'user-read-recently-played' };
    const s = sp.criarSpotify({ lerConta: async () => conta, gravarConta: async () => {}, clientId: async () => '', buscar });
    await s.comando('m1', 'tocar');
    const play = pedidos.find(([m, u]) => m === 'PUT' && u.startsWith('/me/player/play'));
    const corpo = play && JSON.parse(play[2]);
    let pediuReligar = false;
    await sp.criarSpotify({ lerConta: async () => ({ ...conta, escopos: 'user-read-playback-state' }), gravarConta: async () => {}, clientId: async () => '', buscar }).comando('m2', 'tocar').catch((e) => (pediuReligar = /Ligar de novo/.test(e.message)));
    ok(play?.[1] === '/me/player/play?device_id=pc-1' && corpo.context_uri === 'spotify:playlist:p1' && corpo.offset.uri === 'spotify:track:t1' && pediuReligar, 'spotify: o play sem nada carregado começa a última música; sem a permissão, pede para ligar de novo');
  }
  const pc = await import(new URL('../src/main/computador.mjs', import.meta.url));
  ok(pc.aspas("fone’; calc; ’") === "'fone’’; calc; ’’'" && pc.aspas("a'b") === "'a''b'" && pc.aspas('normal') === "'normal'",
    'computador: o nome de um aparelho não escapa das aspas do PowerShell (nem pelas curvas)');
  const j = pc.juntarProcessos([{ nome: 'Code', cpu: 2, memMB: 100 }, { nome: 'Code', cpu: 3, memMB: 50 }, { nome: 'Outro', cpu: 1, memMB: 900 }, { cpu: 9 }]);
  ok(j.length === 2 && j[0].nome === 'Code' && j[0].cpu === 5 && j[0].quantos === 2, 'computador: os processos de mesmo nome juntos, os que mais gastam primeiro');
  ok(pc.nomeDoApp('Spotify.exe') === 'Spotify' && pc.nomeDoApp('MSEdge') === 'Edge' && pc.limparMidia([{ app: 'Chrome', titulo: 'x', estado: 'Paused' }, { app: 'Spotify.exe', titulo: 'y', estado: 'Playing', atual: true }])[0].app === 'Spotify', 'computador: a mídia do Windows com o nome do app, a atual primeiro');
  ok(pc.podeEncerrar('chrome') && pc.podeEncerrar('Code.exe') && !pc.podeEncerrar('svchost') && !pc.podeEncerrar('System') && !pc.podeEncerrar('Memory Compression') && !pc.podeEncerrar('vmmemWSL') && !pc.podeEncerrar('Solar') && !pc.podeEncerrar('electron') && !pc.podeEncerrar("x'; Stop-Computer") && !pc.podeEncerrar(''), 'computador: encerrar programa, nunca o que segura o sistema, a casa ou o Solar');
  const mem = { visto: new Map(), bateria: new Map(), subiu: new Map() };
  pc.juntarBluetooth([{ nome: 'Fone', bateria: 40, conectado: true }, { nome: 'Fone', bateria: 40, conectado: false }, { nome: 'Mouse', bateria: {}, conectado: true }], mem, 0);
  const bt = pc.juntarBluetooth([{ nome: 'Fone', bateria: 45, conectado: false }], mem, 60e3);
  ok(bt.length === 1 && bt[0].conectado && bt[0].carregando && pc.juntarBluetooth([{ nome: 'Fone', bateria: 45, conectado: false }], mem, 10 * 60e3)[0].conectado === false, 'computador: Bluetooth sem repetir, segue conectado por 3 min e carregando quando a bateria sobe');
}
{
  // Feriados das cidades (dados inventados, sem internet): junto aos nacionais, um evento por dia e nome com o "Onde";
  // o ano sem arquivo repete o anterior, com a Sexta-feira Santa recalculada pela Páscoa.
  const fer = await import(new URL('../src/main/feriados.mjs', import.meta.url));
  const ag = await import(new URL('../src/main/agenda.mjs', import.meta.url));
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-feriados-'));
  const dados = {
    'municipios': [{ 'municipio-id': 4299901, 'municipio-nome': 'Vila Inventada', 'UF-sigla': 'SC' }, { 'municipio-id': 3599902, 'municipio-nome': 'Outra Vila', 'UF-sigla': 'SP' }],
    'municipal/json/2026': [
      { data: '03/04/2026', nome: 'Sexta-Feira Santa', descricao: 'Lei municipal 1', uf: 'SC', codigo_ibge: 4299901 },
      { data: '10/05/2026', nome: 'Aniversário da Cidade', descricao: 'Lei municipal 2', uf: 'SC', codigo_ibge: 4299901 },
      { data: '11/05/2026', nome: 'Aniversário da Cidade', descricao: 'Lei de outra', uf: 'SP', codigo_ibge: 3599902 },
    ],
    'estadual/json/2026': [{ data: '11/08/2026', nome: 'Dia do Estado', descricao: 'Lei estadual', uf: 'SC', codigo_ibge: null }],
  };
  const buscar = async (url) => {
    const chave = String(url).includes('localidades') ? 'municipios' : String(url).replace(/^.*\/feriados\//, '').replace(/\.json$/, '');
    return dados[chave] ? new Response(JSON.stringify(dados[chave]), { status: 200 }) : new Response('', { status: 404 });
  };
  const f = fer.criarFeriados({ pasta, buscar });
  const achou = await f.buscar('vila inv');
  const cidade = [{ id: '4299901', nome: 'Vila Inventada', uf: 'SC' }];
  const ano = (a) => [new Date(a, 0, 1).getTime(), new Date(a + 1, 0, 1).getTime()];
  const [de26, ate26] = ano(2026);
  const r26 = await f.juntar(ag.feriados(de26, ate26), cidade, de26, ate26);
  const sexta = r26.find((e) => /sexta/i.test(e.titulo));
  const aniv = r26.find((e) => /anivers/i.test(e.titulo));
  const [de27, ate27] = ano(2027);
  const r27 = await f.juntar(ag.feriados(de27, ate27), cidade, de27, ate27);
  const sexta27 = r27.filter((e) => /sexta/i.test(e.titulo));
  fs.rmSync(pasta, { recursive: true, force: true });
  ok(
    achou.length === 1 && achou[0].id === '4299901' &&
      sexta.local === 'Nacional · Municipal (Vila Inventada)' && r26.filter((e) => /sexta/i.test(e.titulo)).length === 1 &&
      aniv.titulo === 'Aniversário da Cidade (Vila Inventada)' && r26.some((e) => e.local === 'Estadual (SC)') && !r26.some((e) => /Outra/.test(e.local)) &&
      sexta27.length === 1 && new Date(sexta27[0].inicio).getDate() === 26 && sexta27[0].local.includes('Municipal') &&
      r27.some((e) => /anivers/i.test(e.titulo) && new Date(e.inicio).getMonth() === 4 && new Date(e.inicio).getDate() === 10),
    'feriados: as cidades escolhidas junto aos nacionais, um evento por feriado com o "Onde", e o ano sem arquivo repetido (a Páscoa recalculada)',
  );
}

// Avisos e perguntas da casa nos celulares (src/main/avisos.mjs): quem vê, o quadro, a troca pelo mesmo id e o prazo.
{
  const av = await import(new URL('../src/main/avisos.mjs', import.meta.url));
  const gente = [
    { id: 'm1', nome: 'Ana', perfil: 'admin', pessoa: 'ana' },
    { id: 'm2', nome: 'Bia', perfil: 'morador', pessoa: 'bia' },
    { id: 'm3', nome: 'Caio', perfil: 'crianca', pessoa: 'caio' },
  ];
  const nomes = (para) => av.destinatarios(para, gente).map((m) => m.nome).join();
  ok(nomes('admins') === 'Ana' && nomes('todos') === 'Ana,Bia,Caio' && nomes('person.bia') === 'Bia' && nomes("['admins', 'caio']") === 'Ana,Caio' && nomes('group.solar_perfil_morador, m1') === 'Bia,Ana' && nomes('') === 'Ana', 'avisos: para quem (admins, todos, a Pessoa, o grupo do perfil, lista em texto)');
  const pessoas = [{ entidade: 'person.ana', id: 'ana', estado: 'not_home' }, { entidade: 'person.bia', id: 'bia', estado: 'home' }];
  const doAdmin = { para: 'admins' };
  const daBia = { para: 'person.bia' };
  const painel = { painelId: 'p1', moradorId: '', nome: 'Sala', perfil: 'morador' };
  ok(av.quemVe(doAdmin, { moradorId: 'm1' }, gente, pessoas) && !av.quemVe(doAdmin, { moradorId: 'm2' }, gente, pessoas) && !av.quemVe(doAdmin, null, gente, pessoas), 'avisos: o celular de cada um vê só os dele');
  ok(!av.quemVe(doAdmin, painel, gente, pessoas) && av.quemVe(daBia, painel, gente, pessoas) && av.quemVe({ para: 'person.caio' }, painel, gente, pessoas), 'avisos: o painel da casa vê os de quem está em casa (ou sem saber), e não os de quem saiu');
  ok(av.quemVe({ ...daBia, privado: true }, { moradorId: daBia.para }, gente, pessoas) === av.quemVe(daBia, { moradorId: daBia.para }, gente, pessoas) && !av.quemVe({ ...daBia, privado: true }, painel, gente, pessoas), 'avisos: o privado (o resumo do dia) vai ao celular dele, e não ao painel da casa');
  let agora = 1e6;
  const q = av.criarQuadro({ agora: () => agora });
  const a1 = q.aviso({ id: 'chuva', texto: 'Vai chover', minutos: 10 });
  q.aviso({ id: 'chuva', texto: 'Vai chover forte', minutos: 10 });
  const semId = q.aviso({ texto: 'Outro' });
  const p = q.pergunta({ id: 'porta x', texto: 'Fechar a porta?', opcoes: [{ rotulo: 'Fechar', valor: 'fechar' }, { rotulo: 'Deixar', valor: 'deixar' }, { rotulo: 'sem valor' }] });
  ok(a1.chave === 'aviso:chuva' && q.abertos().filter((i) => i.tipo === 'aviso').length === 2 && q.pegar('aviso:chuva').texto === 'Vai chover forte' && semId.id && p.id === 'portax' && p.opcoes.length === 2, 'avisos: o mesmo id troca o aviso; a pergunta guarda só as opções certas');
  ok(!q.aviso({ texto: '  ' }) && !q.pergunta({ id: 'x', texto: 'sem opções' }) && !Object.keys(av.paraTela(p)).includes('para'), 'avisos: sem texto ou sem opções não entra; a tela não recebe para quem mais vai');
  ok(q.fechar('portax')?.id === 'portax' && q.fechar('portax') === null, 'avisos: a pergunta fecha uma vez só (a primeira resposta)');
  agora += 11 * 60e3;
  ok(!q.pegar('aviso:chuva') && q.abertos().length === 1, 'avisos: o aviso some quando passa o tempo dele');
}

if (falhas) {
  console.log(`\n${falhas} falha(s).`);
  process.exit(1);
}
console.log('\nTudo certo.');
