// Conferência rápida sem Electron: sintaxe de todos os .mjs/.cjs/.js e o que dá para testar em
// Node puro (licença com chave de teste, .env, moradores). Roda no CI antes de gerar os instaladores.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let falhas = 0;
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

// 2. Formato da licença com um par de teste (mesmo algoritmo e formato do solar-chaves).
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const b64 = (b) => Buffer.from(b).toString('base64url');
const dados = b64(JSON.stringify({ v: 1, casa: 'teste123', nome: 'Casa de teste', emitida: new Date().toISOString() }));
const chave = `SOLAR-${dados}.${b64(crypto.sign(null, Buffer.from(dados), privateKey))}`;
const m = chave.match(/^SOLAR-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
ok(Boolean(m) && crypto.verify(null, Buffer.from(m[1]), publicKey, Buffer.from(m[2], 'base64url')), 'licença: assinatura confere');
const adulterada = b64(JSON.stringify({ v: 1, casa: 'outra', nome: 'x' }));
ok(!crypto.verify(null, Buffer.from(adulterada), publicKey, Buffer.from(m[2], 'base64url')), 'licença: dados trocados não conferem');

// 3. Chave pública do programa existe e é Ed25519.
try {
  const pub = crypto.createPublicKey(fs.readFileSync(path.join(raiz, 'src', 'main', 'chave-publica.pem'), 'utf8'));
  ok(pub.asymmetricKeyType === 'ed25519', 'chave pública Ed25519');
} catch (e) {
  ok(false, 'chave pública: ' + e.message);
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
const { limparPermissoes, perfisDaCasa, nivel, acessoDoAparelho } = await import(new URL('../src/main/permissoes.mjs', import.meta.url));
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
ok(semRastreadoresAntigos('bia:\n  name: bia\n  track: true\n\ntv_sala:\n  name: TV\n\npresenca_rede:\n  name: x\n', [{ pessoa: 'bia' }]) === 'tv_sala:\n  name: TV\n', 'presença: sai do arquivo antigo só o que é do Solar');
const { semCelular } = await import(new URL('../src/main/moradores.mjs', import.meta.url));
ok(semCelular([{ nome: 'Bia', celular_mac: '02-00-00-00-00-0A' }, { nome: 'Leo' }, { nome: 'Rui', celular_mac: '02:00' }]).join() === 'Leo,Rui', 'presença: avisa quem está sem celular ou com o MAC errado');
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
const { transformWithEsbuild } = await import('vite');
const arqLogica = path.join(raiz, 'src', 'renderer', 'rotinas', 'logica.ts');
const { code } = await transformWithEsbuild(fs.readFileSync(arqLogica, 'utf8'), arqLogica, { sourcemap: false, tsconfigRaw: {} });
const tela = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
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
  s.close();
  s.closeAllConnections();
  ok(['{', '{"solar":1,"id":"x","casa":"a"}', '<html>'].every((t) => !rede.conferirAnuncio(t)), 'rede: anúncio estranho é ignorado');
  ok(rede.urlDigitada('10.0.0.5') === 'http://10.0.0.5:8123' && rede.urlDigitada('casa.local:8124/') === 'http://casa.local:8124', 'rede: endereço digitado');
  const yaml = rede.pacoteDosDados(cfg, [{ id: 'a', nome: 'Ana', perfil: 'admin', pessoa: 'ana', ha_user_id: 'u', telegram_token: 'SEGREDO', usuario_ha: 'ana' }], { conjuntos: [] });
  const dados = rede.lerDados({ attributes: { dados: /dados: "(.*)"/.exec(yaml)[1] } });
  ok(dados.casa === cfg.casa && dados.moradores[0].nome === 'Ana' && !/SEGREDO|usuario_ha/.test(JSON.stringify(dados)) && !yaml.includes('{{'), 'rede: os dados publicados não levam segredos');
  ok((await rodar({ tipo: 'rede' }, 'echo oi')).codigo === -1, 'rede: nenhum comando roda na casa de outro aparelho');
}

if (falhas) {
  console.log(`\n${falhas} falha(s).`);
  process.exit(1);
}
console.log('\nTudo certo.');
