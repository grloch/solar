// Moradores da casa: cada um tem o seu mordomo (nome da assistente, Telegram, agendas, tarefas,
// e-mail, celular na presença). Ficam em ~/solar/moradores.json no destino (só o dono lê), e cada
// um vira uma Pessoa no Home Assistant, que é o que as rotinas e os blueprints usam.
import crypto from 'node:crypto';
import { ler, escrever, rodar } from './executor.mjs';
import { t, nt } from './traduzir.mjs';
import { cifrar, decifrar, cifrado } from './cofre.mjs';

// Perfis: o que cada morador pode no Home Assistant, no bot e nos avisos. "pode" é a lista que a
// assistente consulta antes de atender um pedido (no bot e no painel). Estes são os de fábrica; os que
// o administrador cria ficam nas permissões (perfisDaCasa, em permissoes.mjs).
export const PERFIS = {
  admin: {
    rotulo: nt('Administrador'),
    descricao: nt('Tudo, inclusive o Solar (chaves, moradores, atualização). No HA, administrador.'),
    grupoHa: 'system-admin',
    soRedeDeCasa: false,
    pode: ['luzes', 'cenas', 'porta', 'cameras', 'rotinas', 'visitas', 'avisos_da_casa', 'configurar'],
  },
  morador: {
    rotulo: nt('Morador'),
    descricao: nt('Usa a casa toda (luzes, porta, câmeras, rotinas, visitas) e recebe os avisos dele; não mexe nas chaves nem na configuração.'),
    grupoHa: 'system-users',
    soRedeDeCasa: false,
    pode: ['luzes', 'cenas', 'porta', 'cameras', 'rotinas', 'visitas', 'avisos_da_casa'],
  },
  crianca: {
    rotulo: nt('Criança'),
    descricao: nt('Luzes e cenas. Não abre a porta, não vê câmeras, não mexe em rotinas. Os administradores são avisados quando ela chega ou sai. No HA, só entra pela rede de casa.'),
    grupoHa: 'system-users',
    soRedeDeCasa: true,
    pode: ['luzes', 'cenas'],
    avisarAdmins: ['chegou', 'saiu'],
  },
  visita: {
    rotulo: nt('Visita'),
    descricao: nt('Hóspede ou visita que fica um tempo: entra só pela rede de casa e vê só o que o administrador liberar em Perfis (começa com luzes e cenas). Conta como alguém em casa.'),
    grupoHa: 'system-users',
    soRedeDeCasa: true,
    pode: ['luzes', 'cenas'],
  },
};

function opcoesDePerfil(perfis) {
  return Object.entries(perfis).map(([valor, p]) => ({ valor, rotulo: p.rotulo, descricao: p.descricao }));
}

// Campos de cada morador. "segredo": a tela não mostra o valor, só se está preenchido.
// "env": a chave do .env antigo (de uma casa de um morador só) que vira esse campo.
// "uso_unico": usado ao salvar e não guardado (a senha do HA fica só no HA).
export const CAMPOS_MORADOR = [
  { chave: 'nome', rotulo: nt('Nome'), obrigatorio: true },
  {
    chave: 'perfil',
    rotulo: nt('Perfil'),
    opcoes: opcoesDePerfil(PERFIS),
  },
  { chave: 'usuario_ha', rotulo: nt('Login no Home Assistant (opcional)'), ajuda: nt('Para ele entrar pelo app ou navegador. Em branco, sem login.') },
  { chave: 'senha_ha', rotulo: nt('Senha do login'), ajuda: nt('Só para criar o login (mínimo 8 caracteres); não fica guardada no Solar.'), segredo: true, uso_unico: true },
  { chave: 'assistente', rotulo: nt('Nome do mordomo dele'), ajuda: nt('Em branco, usa o nome da assistente da casa.') },
  // Não se digita: liga-se pelo link de uso único (telegram.mjs). A tela mostra se está ligado.
  { chave: 'telegram_chat', rotulo: nt('Telegram'), ajuda: nt('Para onde vão os avisos dele e de onde ele fala com o bot.'), env: 'TELEGRAM_CHAT', vinculo: true },
  { chave: 'telegram_token', rotulo: nt('Bot próprio (opcional)'), ajuda: nt('Token de um bot só dele (crie no @BotFather e mande /start para ele); em branco, usa o bot da casa. Não use um bot que já roda em outro programa.'), segredo: true },
  { chave: 'agendas', rotulo: nt('Agendas (links .ics, um por linha)'), multilinha: true, segredo: true, env: 'TRABALHO_ICS' },
  { chave: 'todoist_token', rotulo: nt('Token do Todoist'), segredo: true, env: 'TODOIST_TOKEN' },
  { chave: 'duolingo_usuario', rotulo: nt('Usuário do Duolingo'), ajuda: nt('O nome do seu perfil no Duolingo: no app, em Perfil, o que vem embaixo do seu nome (sem o @).'), env: 'DUOLINGO_USUARIO' },
  { chave: 'duolingo_lembrete', rotulo: nt('Hora do lembrete do Duolingo'), ajuda: nt('Se a lição do dia ainda faltar, o lembrete chega a essa hora (até as 23 h). Em branco, às 20:00.'), hora: true, env: 'DUOLINGO_LEMBRETE' },
  { chave: 'tmdb_token', rotulo: nt('Token do TMDB (filmes e séries)'), ajuda: nt('O token de leitura da API do TMDB (themoviedb.org, em Configurações, API).'), segredo: true, env: 'TMDB_TOKEN' },
  { chave: 'celular_mac', rotulo: nt('MAC do celular (presença)'), ajuda: nt('O MAC que o celular usa no Wi-Fi da casa (o Android usa um aleatório por rede).') },
];

// Um campo como vai para a tela: os textos no idioma de quem pediu (as listas ficam em português, marcadas com nt).
export const naTela = (c) => ({
  ...c,
  rotulo: t(c.rotulo),
  ...(c.ajuda && { ajuda: t(c.ajuda) }),
  ...(c.opcoes && { opcoes: c.opcoes.map((o) => ({ ...o, rotulo: t(o.rotulo), ...(o.descricao && { descricao: t(o.descricao) }) })) }),
});
export const CHAVES_PESSOAIS = CAMPOS_MORADOR.filter((c) => c.env).map((c) => c.env);
// O que cada um muda em "Meu perfil" (além do nome): perfil, login e Telegram ficam com o administrador e o link.
export const CAMPOS_PESSOAIS = CAMPOS_MORADOR.filter((c) => !['nome', 'perfil', 'usuario_ha', 'senha_ha', 'telegram_chat'].includes(c.chave));

const novoId = () => crypto.randomBytes(4).toString('hex');
// O nome vira o id da Pessoa no HA e do rastreador da presença (person.ana, device_tracker.ana).
export const slug = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || 'morador';

// Os segredos de cada morador (senhas, tokens, agendas) não ficam no moradores.json: cada um tem o
// seu arquivo, segredos/<id>.json, que só o dono do sistema lê. Assim o cadastro da casa pode ser
// lido (pelo painel, pelo bot) sem levar junto as senhas de ninguém.
// "spotify" e "gmail": as contas ligadas pelo login em Meu perfil (spotify.mjs, gmail.mjs); não são campos de tela.
const SEGREDOS = [...CAMPOS_MORADOR.filter((c) => c.segredo && !c.uso_unico).map((c) => c.chave), 'spotify', 'gmail'];
const arqSegredos = (id) => `segredos/${String(id).replace(/[^a-z0-9]/gi, '')}.json`;

export async function lerMoradores(destino) {
  let moradores;
  try {
    moradores = JSON.parse((await ler(destino, 'moradores.json')) || '{"moradores":[]}').moradores || [];
  } catch {
    return [];
  }
  for (const m of moradores) {
    try {
      Object.assign(m, await lerSegredosDe(destino, m.id));
    } catch {}
  }
  return moradores;
}

// O arquivo de segredos de cada morador vai cifrado (cofre.mjs), com a chave do Solar da casa. Quem a dá é o main
// (usarChave: a chave para a casa, ou nada numa casa que ainda não cifra), porque este arquivo também roda nos testes,
// sem o Electron; sem ela, grava e lê como antes.
let chaveAtual = async () => null;
export const usarChave = (f) => {
  chaveAtual = f;
};
async function lerSegredosDe(destino, id) {
  const bruto = (await ler(destino, arqSegredos(id)).catch(() => '')) || '';
  return JSON.parse(decifrar(bruto, cifrado(bruto) ? await chaveAtual(destino) : null) || '{}');
}
// Grava os segredos de um morador. Sem a chave (o Solar do código antes de o instalado criar a dele), não regrava um
// arquivo que já está cifrado: ele não abriu, e gravar por cima apagaria o que o morador preencheu.
async function gravarSegredosDe(destino, id, dados) {
  const chave = await chaveAtual(destino);
  if (!chave && cifrado(await ler(destino, arqSegredos(id)).catch(() => ''))) return;
  const texto = JSON.stringify(dados, null, 2) + '\n';
  await escrever(destino, arqSegredos(id), chave ? cifrar(texto, chave) + '\n' : texto, { privado: true });
}
// Casa de antes de cifrar (ou com algum arquivo ainda legível): passa cada um para cifrado.
export async function cifrarSegredos(destino) {
  if (!(await chaveAtual(destino))) return;
  const lista = (await rodar(destino, 'ls "$HOME/solar/segredos" 2>/dev/null')).saida.split('\n').filter((a) => /^[a-z0-9]+\.json$/i.test(a));
  for (const a of lista) {
    const id = a.slice(0, -'.json'.length);
    const bruto = (await ler(destino, arqSegredos(id)).catch(() => '')) || '';
    if (!bruto || cifrado(bruto)) continue;
    await gravarSegredosDe(destino, id, JSON.parse(bruto));
  }
}

// Um grupo na central para cada perfil, com as Pessoas dele (group.solar_perfil_<id>; o da Visita é
// group.solar_visitas). As rotinas usam para "ninguém do perfil em casa" sem escolher pessoa por pessoa:
// mudou o perfil de alguém, o grupo acompanha.
export const grupoDoPerfil = (id) => (id === 'visita' ? 'solar_visitas' : `solar_perfil_${String(id).toLowerCase().replace(/[^a-z0-9]/g, '_')}`);
// Todos os moradores e visitas: quem for cadastrado depois entra sozinho nas rotinas que usam.
export const GRUPO_TODOS = 'solar_todos';
export function pacoteDasPessoas(moradores) {
  const perfis = [...new Set([...Object.keys(PERFIS), ...moradores.map((m) => m.perfil).filter(Boolean)])];
  const pessoas = (id) => JSON.stringify(moradores.filter((m) => m.perfil === id && m.pessoa).map((m) => `person.${m.pessoa}`));
  return [
    '# Gerado pelo Solar a cada vez que os moradores são salvos: não edite.',
    'group:',
    `  ${GRUPO_TODOS}:`,
    '    name: "Todos da casa"',
    '    icon: mdi:home-account',
    `    entities: ${JSON.stringify(moradores.filter((m) => m.pessoa).map((m) => `person.${m.pessoa}`))}`,
    ...perfis.flatMap((id) => [
      `  ${grupoDoPerfil(id)}:`,
      `    name: ${JSON.stringify(id === 'visita' ? 'Visitas' : `Perfil ${PERFIS[id]?.rotulo || id}`)}`,
      `    icon: ${id === 'visita' ? 'mdi:account-clock' : 'mdi:account-group'}`,
      `    entities: ${pessoas(id)}`,
    ]),
    '',
  ].join('\n');
}

// Sem um MAC que a assistente aceite (a mesma regra do presenca.mjs), nem o app do Android contando a presença
// (presencaApp), a casa não sabe se a pessoa está em casa.
const temCelular = (m) => /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(String(m.celular_mac || '').trim().toLowerCase().replace(/-/g, ':'));
export const temPresenca = (m) => Boolean(m.celular_mac) || m.presencaApp === true;
export const semCelular = (moradores) => moradores.filter((m) => !temCelular(m) && m.presencaApp !== true).map((m) => m.nome);

// Rastreadores da presença: device_tracker.<pessoa> para cada celular cadastrado e o sinal de vida da varredura.
// A assistente só conta quem respondeu (evento solar_presenca); quem decide "saiu" é a central, quando passa o
// tempo do evento sem notícia. Valem pelo reload de template, sem reiniciar a central.
export const PRESENCA = 'homeassistant/solar/presenca.yaml';
export const SINAL_DA_REDE = 'presenca_rede';
// Desde quando o rastreador está no estado atual (modelo da central). Rastreador que não é do Solar: o last_changed.
export const desdeDe = (e) => `(state_attr('${e}', 'desde') | as_datetime(default=states['${e}'].last_changed))`;
export function pacoteDaPresenca(moradores) {
  const rastreador = (id, nome, icone) => {
    const e = `device_tracker.${id}`;
    const rede = `device_tracker.${SINAL_DA_REDE}`;
    const passou = `is_state('${e}', 'home') and now() >= (state_attr('${e}', 'ate') | as_datetime(default=now()))`;
    // Celular que a central nunca viu: com a varredura andando há 10 min, está fora.
    const nuncaVisto = `states('${e}') == 'unknown' and is_state('${rede}', 'home') and now() - ${desdeDe(rede)} >= timedelta(minutes=10)`;
    return {
      triggers: [
        { trigger: 'event', event_type: 'solar_presenca', event_data: { quem: id }, id: 'visto' },
        { trigger: 'time_pattern', minutes: '/1', id: 'relogio' },
        { trigger: 'homeassistant', event: 'start', id: 'relogio' },
      ],
      conditions: [{ condition: 'template', value_template: `{{ trigger.id == 'visto' or (${passou}) or (${nuncaVisto}) }}` }],
      device_tracker: [
        {
          name: nome,
          unique_id: `solar_presenca_${id}`,
          default_entity_id: e,
          icon: icone,
          in_zones: "{{ ['zone.home'] if trigger.id == 'visto' else [] }}",
          attributes: {
            ate: `{{ (now() + timedelta(seconds=trigger.event.data.segundos | int(600))).isoformat() if trigger.id == 'visto' else state_attr('${e}', 'ate') }}`,
            // Desde quando está assim. O last_changed não serve: a central o renova a cada notícia, mesmo sem mudar.
            desde: `{{ state_attr('${e}', 'desde') if trigger.id == 'visto' and is_state('${e}', 'home') and state_attr('${e}', 'desde') else now().isoformat() }}`,
          },
        },
      ],
    };
  };
  // O nome também é um modelo para a central: sem chaves.
  const limpo = (n) => String(n || '').replace(/[{}]/g, '').trim();
  const itens = [
    rastreador(SINAL_DA_REDE, 'Varredura da rede', 'mdi:radar'),
    ...moradores.filter((m) => temPresenca(m) && /^[a-z0-9_]+$/.test(m.pessoa || '') && m.pessoa !== SINAL_DA_REDE).map((m) => rastreador(m.pessoa, `Celular: ${limpo(m.nome) || m.pessoa}`, 'mdi:cellphone')),
  ];
  // JSON é YAML válido, e nada do que a pessoa escreveu escapa das aspas.
  return `# Gerado pelo Solar a cada vez que os moradores são salvos: não edite.\ntemplate: ${JSON.stringify(itens, null, 2)}\n`;
}
// Até a 0.1.11 a presença usava device_tracker.see (sai da central na 2027.5), que guarda cada celular no
// known_devices.yaml. Se ficar lá, o rastreador novo nasce com outro nome. Tira só os nossos; devolve o texto novo.
export function semRastreadoresAntigos(conhecidos, moradores) {
  const nossos = new Set([SINAL_DA_REDE, ...moradores.map((m) => m.pessoa).filter(Boolean)]);
  let tirando = false;
  return String(conhecidos || '')
    .split('\n')
    .filter((l) => {
      const m = /^["']?([^\s"'#:][^"':]*)["']?:/.exec(l);
      if (m) tirando = nossos.has(m[1]);
      return !tirando;
    })
    .join('\n');
}

// Casa de antes dos grupos por perfil: regrava o arquivo. Devolve se mudou (a central precisa reler os grupos).
export async function garantirGrupos(destino, moradores) {
  const arq = 'homeassistant/solar/pessoas.yaml';
  const novo = pacoteDasPessoas(moradores);
  if (String(await ler(destino, arq).catch(() => '')).trim() === novo.trim()) return false;
  await escrever(destino, arq, novo);
  return true;
}

export async function salvarMoradores(destino, moradores) {
  const limpos = paraGuardar(moradores).map((m) => ({ ...m, celular_mac: (m.celular_mac || '').trim().toLowerCase() }));
  await escrever(destino, 'homeassistant/solar/pessoas.yaml', pacoteDasPessoas(limpos));
  // Casa ainda com a assistente antiga (o arquivo não existe): quem passa para os rastreadores novos é a atualização.
  if (await ler(destino, PRESENCA).catch(() => '')) await escrever(destino, PRESENCA, pacoteDaPresenca(limpos));
  const publicos = limpos.map((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !SEGREDOS.includes(k))));
  await escrever(destino, 'moradores.json', JSON.stringify({ moradores: publicos }, null, 2) + '\n', { privado: true });
  for (const m of limpos) {
    const seus = Object.fromEntries(SEGREDOS.filter((k) => m[k]).map((k) => [k, m[k]]));
    await gravarSegredosDe(destino, m.id, seus);
  }
  // Morador que saiu da lista: o arquivo de segredos dele vai junto.
  const ids = new Set(limpos.map((m) => arqSegredos(m.id).slice('segredos/'.length)));
  const sobra = (await rodar(destino, 'ls "$HOME/solar/segredos" 2>/dev/null')).saida.split('\n').filter((a) => a && !ids.has(a));
  if (sobra.length) await rodar(destino, `cd "$HOME/solar/segredos" && rm -f ${sobra.map((a) => `'${a.replace(/[^a-z0-9.]/gi, '')}'`).join(' ')}`);
  await rodar(destino, 'chmod 700 "$HOME/solar/segredos"');
  return limpos;
}

// Primeiro morador a partir da instalação: o nome do administrador e as chaves pessoais do .env
// colado (de uma casa antiga, de um morador só).
export function primeiroMorador(nome, envColado = {}, usuario = '') {
  const m = { id: novoId(), nome, pessoa: slug(nome), perfil: 'admin', usuario_ha: usuario };
  for (const c of CAMPOS_MORADOR) if (c.env && envColado[c.env]) m[c.chave] = envColado[c.env];
  return m;
}

// Junta o que veio da tela: segredo em branco mantém o valor que já estava.
// Quem usa o Solar só mexe nos próprios segredos (euUserId = o login dele no HA): os dos outros
// moradores (senha do e-mail, tokens, agendas) quem preenche é o próprio morador, e aqui chegam
// sempre como estavam. A senha do login novo no HA é a exceção: é só a inicial, e ele troca no HA.
export const ehEu = (m, euUserId) => Boolean(euUserId) && m.ha_user_id === euUserId;
export function mesclar(antigos, daTela, euUserId, perfis = PERFIS) {
  return daTela.map((item) => {
    const antigo = antigos.find((a) => a.id === item.id) || {};
    const m = { ...antigo, id: item.id || novoId() };
    const meu = ehEu(antigo, euUserId);
    for (const c of CAMPOS_MORADOR) {
      if (!(c.chave in item) || c.vinculo) continue; // campo que não veio da tela (ou que não se digita): mantém o que já estava
      if (c.segredo && !c.uso_unico && !meu) continue; // segredo de outro morador: intocável
      if (c.segredo && (item.limpar || []).includes(c.chave)) {
        m[c.chave] = ''; // o próprio morador apagou (em branco, sem isso, quer dizer "mantém o que estava")
        continue;
      }
      const v = (item[c.chave] ?? '').toString().trim();
      if (c.segredo && !v) continue;
      m[c.chave] = v;
    }
    m.pessoa = antigo.pessoa || slug(m.nome);
    // Perfil que não existe: fica o que já estava (nunca vira Morador sozinho, que controla a casa toda).
    if (!perfis[m.perfil]) m.perfil = antigo.perfil || 'morador';
    m.usuario_ha = (m.usuario_ha || '').toLowerCase();
    return m;
  });
}

// Liga (ou desliga, chat vazio) o Telegram de um morador. Um chat é de um morador só: sai de quem o tinha.
export async function ligarTelegram(destino, id, chat) {
  const dados = JSON.parse((await ler(destino, 'moradores.json')) || '{"moradores":[]}');
  const lista = dados.moradores || [];
  const m = lista.find((x) => x.id === id);
  if (!m) throw new Error(t('Morador não encontrado.'));
  for (const x of lista) if (chat && String(x.telegram_chat || '') === String(chat)) x.telegram_chat = '';
  m.telegram_chat = String(chat || '');
  await escrever(destino, 'moradores.json', JSON.stringify({ ...dados, moradores: lista }, null, 2) + '\n', { privado: true });
  return m;
}

// Um segredo de um morador que não se digita (a conta do Spotify): grava só no arquivo dele. Vazio apaga.
export async function definirSegredo(destino, id, chave, valor) {
  if (!SEGREDOS.includes(chave)) throw new Error(t('Segredo desconhecido.'));
  // Com a chave e o arquivo sem abrir, a chave antiga se perdeu (o Solar foi reinstalado): o que estava lá não volta.
  let dados;
  try {
    dados = await lerSegredosDe(destino, id);
  } catch {
    if (!(await chaveAtual(destino))) throw new Error(t('Os segredos da casa estão cifrados pelo Solar instalado. Abra o Solar instalado uma vez e tente de novo.'));
    dados = {};
  }
  if (valor) dados[chave] = valor;
  else delete dados[chave];
  await gravarSegredosDe(destino, id, dados);
}

// O local do tempo de um morador (Meu perfil): null volta ao da casa. Não é segredo, fica no moradores.json.
export async function definirLocal(destino, id, local) {
  const dados = JSON.parse((await ler(destino, 'moradores.json')) || '{"moradores":[]}');
  const lista = dados.moradores || [];
  const m = lista.find((x) => x.id === id);
  if (!m) throw new Error(t('Morador não encontrado.'));
  if (local) m.local_tempo = local;
  else delete m.local_tempo;
  await escrever(destino, 'moradores.json', JSON.stringify({ ...dados, moradores: lista }, null, 2) + '\n', { privado: true });
  return m;
}

// O que cada morador escolhe: os streamings que assina (Lazer), a ordem do menu do celular e os gráficos do som.
// Não é segredo: fica no moradores.json, como o local. Lista vazia (ou o padrão) apaga.
export const RESUMO_PADRAO = { manha: '06:00', noite: null };
export const PREFERENCIAS = {
  streamings: (v) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((s) => /^[a-z0-9]{2,20}$/.test(s)))].slice(0, 30),
  // A ordem dos blocos do menu do celular (ids das páginas), escolhida no computador. Vazia: a ordem padrão.
  menuCelular: (v) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((s) => /^[a-z][a-z0-9:_-]{1,40}$/.test(s)))].slice(0, 40),
  // Os gráficos do som no Spotify do celular: vêm ligados; só o desligado fica gravado.
  graficosDoSom: (v) => (v === false ? false : undefined),
  // O estilo deles (as barras são o padrão) e se o protetor de tela do painel vira os gráficos com a música.
  estiloDoSom: (v) => (['led', 'espelho', 'espiral', 'tunel', 'explosao', 'anel'].includes(v) ? v : undefined),
  somNoProtetor: (v) => (v === true ? true : undefined),
  // As cidades dos feriados estaduais e municipais na agenda ("4205407|Florianópolis|SC"; feriados.mjs).
  feriadosCidades: (v) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((s) => /^\d{7}\|[^|]{1,60}\|[A-Z]{2}$/.test(s)))].slice(0, 10),
  // A agenda do morador também no painel da casa (o celular na parede): vem desligada, porque a agenda é de cada um.
  agendaNoPainel: (v) => (v === true ? true : undefined),
  // O app do Android conta que o morador está em casa (a conexão dele com o Solar): ganha um rastreador como o do MAC.
  presencaApp: (v) => (v === true ? true : undefined),
  // O idioma escolhido em Meu perfil, para a assistente (o Telegram); sem ele, o do Telegram da pessoa.
  idioma: (v) => (['en', 'pt', 'es'].includes(v) ? v : undefined),
  // O resumo do dia (hoje/BomDia.tsx): de manhã, o de hoje; à noite, o de amanhã; cada um com a hora ou null (desligado).
  // Sem nada gravado vale o padrão (de manhã às 6h, à noite desligado).
  resumoDoDia: (v) => {
    const hora = (x, padrao) => (x === null || x === false ? null : /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x)) ? String(x) : padrao);
    const r = { manha: hora(v?.manha, RESUMO_PADRAO.manha), noite: hora(v?.noite, RESUMO_PADRAO.noite) };
    return r.manha === RESUMO_PADRAO.manha && r.noite === RESUMO_PADRAO.noite ? undefined : r;
  },
};
export async function definirPreferencias(destino, id, mudar) {
  const dados = JSON.parse((await ler(destino, 'moradores.json')) || '{"moradores":[]}');
  const lista = dados.moradores || [];
  const m = lista.find((x) => x.id === id);
  if (!m) throw new Error(t('Morador não encontrado.'));
  for (const [chave, limpar] of Object.entries(PREFERENCIAS)) {
    if (!(chave in (mudar || {}))) continue;
    const v = limpar(mudar[chave]);
    if (v !== undefined && !(Array.isArray(v) && !v.length)) m[chave] = v;
    else delete m[chave];
  }
  await escrever(destino, 'moradores.json', JSON.stringify({ ...dados, moradores: lista }, null, 2) + '\n', { privado: true });
  return m;
}

// Quem saiu da casa sai também da central: a Pessoa e o login (o do dono nunca). Devolve o que não deu para apagar.
export async function tirarDoHa(chamarWs, saem, donoUserId) {
  const falhas = [];
  for (const m of saem) {
    if (m.pessoa) await chamarWs({ type: 'person/delete', person_id: m.pessoa }).catch(() => {}); // Pessoa do YAML não sai por aqui
    if (m.ha_user_id && m.ha_user_id !== donoUserId) {
      await chamarWs({ type: 'config/auth/delete', user_id: m.ha_user_id }).catch((e) => falhas.push(`${m.nome}: ${e.message}`));
    }
  }
  return falhas;
}

// Telegram de quem saiu da casa: o bot apaga o menu desse chat e não responde mais a ele (nem abre pedido aos
// administradores). Se a pessoa voltar com o link do Telegram (Meu perfil), vale de novo. Sem ler nem gravar: o checar testa.
export const TELEGRAM_REMOVIDOS = 'telegram-removidos.json';
export function comRemovidos(antes, saem, ficam, agora = Date.now()) {
  const lista = { ...(antes && typeof antes === 'object' && !Array.isArray(antes) ? antes : {}) };
  for (const m of saem) if (String(m.telegram_chat || '').trim()) lista[String(m.telegram_chat).trim()] = agora;
  for (const m of ficam) delete lista[String(m.telegram_chat || '').trim()];
  return lista;
}
export async function cortarTelegram(destino, saem, ficam) {
  let antes = {};
  try {
    antes = JSON.parse((await ler(destino, TELEGRAM_REMOVIDOS)) || '{}');
  } catch {}
  const lista = comRemovidos(antes, saem, ficam);
  if (JSON.stringify(lista) !== JSON.stringify(antes)) await escrever(destino, TELEGRAM_REMOVIDOS, JSON.stringify(lista, null, 2) + '\n', { privado: true });
}

// Confere o que só dá para conferir com todos juntos. Devolve a mensagem do problema, ou ''.
export function conferir(moradores) {
  if (!moradores.some((m) => m.perfil === 'admin')) return t('A casa precisa de pelo menos um administrador.');
  for (const m of moradores) {
    if (m.usuario_ha && !/^[a-z0-9._-]+$/.test(m.usuario_ha)) return t('Login de {nome}: só letras minúsculas, números, ponto, traço ou sublinhado.', { nome: m.nome });
    if (m.usuario_ha && !m.ha_user_id && (m.senha_ha || '').length < 8) return t('Para criar o login de {nome}, a senha precisa de pelo menos 8 caracteres.', { nome: m.nome });
  }
  for (const m of moradores) if (String(m.duolingo_lembrete || '').trim() && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.duolingo_lembrete).trim())) return t('A hora do lembrete do Duolingo vai como 20:00.');
  const logins = moradores.map((m) => m.usuario_ha).filter(Boolean);
  if (new Set(logins).size !== logins.length) return t('Dois moradores com o mesmo login.');
  return '';
}

// O que vai para o moradores.json (sem o que é de uso único, como a senha).
export const paraGuardar = (moradores) =>
  moradores.map((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !CAMPOS_MORADOR.find((c) => c.chave === k)?.uso_unico)));

// Para a tela: segredos só dizem se estão preenchidos.
export function moradoresParaTela(moradores, euUserId, perfis = PERFIS) {
  return {
    campos: CAMPOS_MORADOR.map((c) => naTela(c.chave === 'perfil' ? { ...c, opcoes: opcoesDePerfil(perfis) } : c)),
    moradores: moradores.map((m) =>
      Object.fromEntries([
        ['id', m.id],
        ['eu', ehEu(m, euUserId)],
        ['pessoa', m.pessoa],
        ['temLogin', Boolean(m.ha_user_id)],
        ...CAMPOS_MORADOR.map((c) => [c.chave, c.segredo ? '' : m[c.chave] || (c.chave === 'perfil' ? 'morador' : '')]),
        ['preenchidos', CAMPOS_MORADOR.filter((c) => c.segredo && m[c.chave]).map((c) => c.chave)],
      ]),
    ),
  };
}

// Leva os moradores para o HA (pela API do WebSocket): o login de cada um, no grupo do perfil, e a
// Pessoa ligada ao login e ao rastreador do celular (device_tracker.<pessoa>, que a presença da
// casa cria a partir do MAC). Quem já existe é atualizado (perfil, nome, celular).
// donoUserId: o usuário que fez a instalação, ligado ao primeiro administrador.
// O rastreador da presença na Pessoa de um morador (o app passou a contar, ou deixou), sem mexer no resto dela.
export async function rastreadorNaPessoa(chamarWs, m) {
  const existentes = await chamarWs({ type: 'person/list' });
  const pessoa = [...(existentes.storage || [])].find((p) => p.id === m.pessoa);
  if (!pessoa) return false;
  const rastreador = `device_tracker.${m.pessoa}`;
  const outros = (pessoa.device_trackers || []).filter((item) => item !== rastreador);
  const novos = temPresenca(m) ? [...outros, rastreador] : outros;
  if (JSON.stringify(novos) === JSON.stringify(pessoa.device_trackers || [])) return false;
  await chamarWs({ type: 'person/update', person_id: pessoa.id, name: pessoa.name, user_id: pessoa.user_id || null, device_trackers: novos, picture: pessoa.picture || null });
  return true;
}

export async function sincronizarPessoas(chamarWs, moradores, { donoUserId, perfis = PERFIS } = {}) {
  const usuarios = await chamarWs({ type: 'config/auth/list' });
  for (const m of moradores) {
    const perfil = perfis[m.perfil] || PERFIS.visita; // desconhecido: o mais restrito
    if (!m.ha_user_id && donoUserId && m.perfil === 'admin' && !moradores.some((o) => o.ha_user_id === donoUserId)) {
      m.ha_user_id = donoUserId;
    }
    let usuario = usuarios.find((u) => u.id === m.ha_user_id);
    if (!usuario && m.usuario_ha && m.senha_ha) {
      const r = await chamarWs({ type: 'config/auth/create', name: m.nome, group_ids: [perfil.grupoHa], local_only: perfil.soRedeDeCasa });
      usuario = r.user;
      await chamarWs({ type: 'config/auth_provider/homeassistant/create', user_id: usuario.id, username: m.usuario_ha, password: m.senha_ha });
      m.ha_user_id = usuario.id;
    } else if (usuario && !usuario.system_generated) {
      // Perfil mudou: o grupo e o "só pela rede de casa" acompanham. O dono nunca perde o administrador.
      const grupo = usuario.id === donoUserId ? 'system-admin' : perfil.grupoHa;
      if (!usuario.group_ids?.includes(grupo) || usuario.local_only !== perfil.soRedeDeCasa || usuario.name !== m.nome) {
        await chamarWs({ type: 'config/auth/update', user_id: usuario.id, name: m.nome, group_ids: [grupo], local_only: usuario.id === donoUserId ? false : perfil.soRedeDeCasa });
      }
    }
  }

  const existentes = await chamarWs({ type: 'person/list' });
  const pessoas = [...(existentes.storage || []), ...(existentes.config || [])];
  for (const m of moradores) {
    const rastreadores = temPresenca(m) ? [`device_tracker.${m.pessoa}`] : [];
    const pessoa = pessoas.find((p) => p.id === m.pessoa) || pessoas.find((p) => m.ha_user_id && p.user_id === m.ha_user_id);
    if (!pessoa) {
      const criada = await chamarWs({ type: 'person/create', name: m.nome, user_id: m.ha_user_id || null, device_trackers: rastreadores });
      m.pessoa = criada?.id || m.pessoa;
    } else {
      m.pessoa = pessoa.id;
      // O onboarding já cria a Pessoa do dono: aqui ela ganha o nome e o celular do morador.
      await chamarWs({ type: 'person/update', person_id: pessoa.id, name: m.nome, user_id: m.ha_user_id || pessoa.user_id || null, device_trackers: rastreadores, picture: pessoa.picture || null });
    }
  }
  return moradores;
}
