// A casa no destino: a pasta ~/solar com o docker-compose, a configuração do HA e o .env.
// O pacote (pasta "pacote" do programa) é copiado inteiro; os arquivos que a casa edita
// (solar.json > preservar) só são escritos na primeira vez.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rodar, escrever, ler, aspas } from './executor.mjs';
import { lerEnv, escreverEnv, PUBLICAS } from './env.mjs';
import { lerMoradores, pacoteDasPessoas, pacoteDaPresenca, semRastreadoresAntigos, cifrarSegredos, PRESENCA } from './moradores.mjs';
import { lerConfig, chaveDaCasa } from './config.mjs';
import { chaveDe, cifrar, decifrar, cifrado } from './cofre.mjs';
import { anunciar } from './rede.mjs';
import { t } from './traduzir.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
export const pastaPacote = () =>
  app.isPackaged ? path.join(process.resourcesPath, 'pacote') : path.join(aqui, '..', '..', 'pacote');

export const manifesto = () => JSON.parse(fs.readFileSync(path.join(pastaPacote(), 'solar.json'), 'utf8'));

function arquivosDoPacote(dir = pastaPacote(), base = '') {
  const lista = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) lista.push(...arquivosDoPacote(path.join(dir, e.name), rel));
    else lista.push(rel);
  }
  return lista;
}

// A chave dos segredos vai para a assistente pelo ambiente do compose (SOLAR_CHAVE, no docker-compose.yml), pela
// entrada do comando: nunca na linha de comando nem num arquivo da casa. Vai em todo comando, porque um "up" sem ela
// recriaria a assistente sem a chave.
const compose = (destino, args, opcoes = {}) =>
  rodar(destino, `read -r SOLAR_CHAVE; export SOLAR_CHAVE; cd "$HOME/solar" && docker compose ${args}`, { ...opcoes, entrada: `${chaveDaCasa() || ''}\n` });

// Arquivos do compose conforme o destino: no Mac (Docker numa VM) a rede "host" não chega ao
// computador, e com a 8123 ocupada o HA vai para outra porta; nos dois casos, portas publicadas. No Mac, também a
// presença sai da assistente (o Solar vigia, presenca.mjs).
export const portaHa = (destino) => Number(destino?.portaHa) || 8123;
function arquivosCompose(destino) {
  const mac = (destino?.tipo || 'local') === 'local' && process.platform === 'darwin';
  if (mac) return 'docker-compose.yml:docker-compose.portas.yml:docker-compose.mac.yml'; // no Mac, a presença é do Solar
  return portaHa(destino) !== 8123 ? 'docker-compose.yml:docker-compose.portas.yml' : 'docker-compose.yml';
}

// A chave para gravar cifrado, só numa casa cuja assistente sabe abrir (o pacote com a SOLAR_CHAVE no compose): numa
// casa ainda de antes da atualização, grava legível, como antes. A resposta "sim" fica guardada; o "não" se confere de novo.
const prontas = new Set();
export async function chaveParaGravar(destino) {
  const k = JSON.stringify(destino || {});
  if (!prontas.has(k) && String((await ler(destino, 'docker-compose.yml')) || '').includes('SOLAR_CHAVE')) prontas.add(k);
  return prontas.has(k) ? chaveDe(chaveDaCasa()) : null;
}

// Os valores secretos do .env ficam cifrados (cofre.mjs). O que não abre (sem a chave) fica como veio: regravar o
// .env não o perde.
export async function lerEnvDaCasa(destino) {
  const valores = lerEnv((await ler(destino, '.env')) || '');
  const cifrados = Object.keys(valores).filter((k) => cifrado(valores[k]));
  const chave = cifrados.length ? chaveDe(chaveDaCasa()) : null;
  for (const k of cifrados) {
    try {
      valores[k] = decifrar(valores[k], chave);
    } catch {}
  }
  return valores;
}

export async function salvarEnvDaCasa(destino, valores) {
  const chave = await chaveParaGravar(destino);
  const saida = { ...valores };
  if (chave) for (const [k, v] of Object.entries(saida)) if (v && !PUBLICAS.has(k) && !cifrado(v)) saida[k] = cifrar(v, chave);
  await escrever(destino, '.env', escreverEnv(saida), { privado: true });
}

// Copia o pacote para o destino. log(texto) acompanha.
export async function copiarPacote(destino, log) {
  const { preservar = [] } = manifesto();
  const existentes = new Set(
    (await rodar(destino, 'cd "$HOME/solar" 2>/dev/null && find . -type f | sed "s|^./||"')).saida.split('\n'),
  );
  for (const rel of arquivosDoPacote()) {
    if (rel === 'solar.json' || (preservar.includes(rel) && existentes.has(rel))) continue;
    const conteudo = fs.readFileSync(path.join(pastaPacote(), rel), 'utf8');
    await escrever(destino, rel, conteudo);
    log?.(`  ${rel}\n`);
  }
  // O dicionário dos idiomas vai junto para a assistente (o mesmo das telas; no git, só um).
  await escrever(destino, 'assistente/textos.json', fs.readFileSync(new URL('./idiomas/textos.json', import.meta.url), 'utf8'));
  // Casa de antes do grupo das visitas: gera a partir dos moradores (depois, salvar moradores regera).
  if (!existentes.has('homeassistant/solar/pessoas.yaml')) {
    await escrever(destino, 'homeassistant/solar/pessoas.yaml', pacoteDasPessoas(await lerMoradores(destino)));
  }
  await escrever(destino, 'solar.json', JSON.stringify({ ...manifesto(), versaoPrograma: app.getVersion() }, null, 2));
}

// Os rastreadores da presença mudaram (ou a casa ainda tem os antigos): grava e para a central, que relê ao subir.
async function prepararPresenca(destino, log) {
  const CONHECIDOS = 'homeassistant/known_devices.yaml';
  const moradores = await lerMoradores(destino);
  const novo = pacoteDaPresenca(moradores);
  const antes = String((await ler(destino, CONHECIDOS).catch(() => '')) || '').replace(/\r/g, '');
  const depois = semRastreadoresAntigos(antes, moradores);
  const mudou = String((await ler(destino, PRESENCA).catch(() => '')) || '').trim() !== novo.trim();
  if (!mudou && antes === depois) return;
  log?.('Atualizando a presença...\n');
  await compose(destino, 'stop homeassistant', { tempo: 180000 });
  await escrever(destino, PRESENCA, novo);
  // O arquivo é do root (quem grava é a central, no contêiner).
  if (antes !== depois) {
    const r = await rodar(destino, 'docker run --rm -i -v "$HOME/solar/homeassistant":/c alpine sh -c "cat > /c/known_devices.yaml"', { entrada: depois, tempo: 120000 });
    if (r.codigo !== 0) throw new Error(t('Não consegui atualizar a presença: {erro}', { erro: (r.erro || r.saida).slice(-300) }));
  }
}

// Progresso do "docker compose --progress plain pull": cada camada da imagem passa por baixando
// (com bytes), baixada, extraindo e pronta. aviso({ fracao, baixado, total }) a cada mudança.
export function medidorDoDownload(aviso) {
  const unidades = { B: 1, kB: 1e3, KB: 1e3, MB: 1e6, GB: 1e9 };
  const bytes = (s) => {
    const m = /([\d.]+)\s*([kKMG]?B)/.exec(s);
    return m ? parseFloat(m[1]) * (unidades[m[2]] || 1) : 0;
  };
  const camadas = new Map();
  let resto = '';
  let ultimo = -1;
  return (texto) => {
    const linhas = (resto + texto).split(/\r?\n|\r/);
    resto = linhas.pop();
    for (const l of linhas) {
      const m = /^\s*([0-9a-f]{12})\s+(.*)$/.exec(l);
      if (!m) continue;
      const c = camadas.get(m[1]) || { feito: 0, total: 0, fase: 0 };
      const st = m[2];
      const p = /([\d.]+\s*[kKMG]?B)\/([\d.]+\s*[kKMG]?B)/.exec(st);
      if (/Downloading/.test(st) && p) Object.assign(c, { feito: bytes(p[1]), total: bytes(p[2]) });
      else if (/Verifying|Download complete/.test(st)) Object.assign(c, { fase: Math.max(c.fase, 1), feito: c.total });
      else if (/Extracting/.test(st)) c.fase = Math.max(c.fase, 2);
      else if (/Pull complete|Already exists/.test(st)) Object.assign(c, { fase: 3, feito: c.total });
      camadas.set(m[1], c);
    }
    const lista = [...camadas.values()];
    if (!lista.length) return;
    const conhecidas = lista.filter((c) => c.total);
    if (!conhecidas.length) return; // sem nenhum tamanho ainda, a conta engana (camadas pequenas contam como grandes)
    const media = conhecidas.length ? conhecidas.reduce((s, c) => s + c.total, 0) / conhecidas.length : 1;
    let soma = 0;
    let pesos = 0;
    for (const c of lista) {
      const peso = c.total || media;
      const f = c.fase === 3 ? 1 : c.fase === 2 ? 0.9 : c.fase === 1 ? 0.8 : c.total ? (0.8 * c.feito) / c.total : 0;
      soma += peso * f;
      pesos += peso;
    }
    const fracao = Math.min(1, soma / pesos);
    if (Math.abs(fracao - ultimo) < 0.005 && fracao < 1) return;
    ultimo = fracao;
    aviso({
      fracao,
      baixado: conhecidas.reduce((s, c) => s + c.feito, 0),
      total: conhecidas.reduce((s, c) => s + c.total, 0),
    });
  };
}

// Casa de antes de cifrar (ou com algo ainda legível): o .env e os segredos dos moradores passam a ir cifrados. Na
// atualização e ao abrir o Solar (a casa pode ter recebido o pacote de outro Solar da mesma versão).
export async function cifrarCasa(destino) {
  if (!(await chaveParaGravar(destino))) return;
  const bruto = lerEnv((await ler(destino, '.env')) || '');
  if (Object.entries(bruto).some(([k, v]) => v && !PUBLICAS.has(k) && !cifrado(v))) await salvarEnvDaCasa(destino, await lerEnvDaCasa(destino));
  await cifrarSegredos(destino);
}

// Instala ou atualiza a casa: pacote, .env e contêineres. etapa(id, estado, extra) alimenta a tela
// de progresso (preparar, baixar, ligar); log(texto) vai para os detalhes técnicos.
export async function instalar(destino, valores, log, etapa = () => {}) {
  etapa('preparar', 'andando');
  log('Copiando o pacote da casa...\n');
  await copiarPacote(destino, log);
  // Sem o anúncio, a casa funciona; só não é achada pelos outros computadores.
  await anunciar(destino, lerConfig(), app.getVersion()).catch((e) => log(`Anúncio na rede: ${e.message}\n`));

  log('Gravando o .env...\n');
  const env = { ...(await lerEnvDaCasa(destino)), ...valores };
  env.COMPOSE_FILE = arquivosCompose(destino);
  env.COMPOSE_PROJECT_NAME = 'solar';
  env.SOLAR_VERSAO = app.getVersion();
  env.SOLAR_PORTA_HA = String(portaHa(destino));
  if (!env.TZ) env.TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  await salvarEnvDaCasa(destino, env);
  await cifrarCasa(destino).catch((e) => log(`Segredos cifrados: ${e.message}\n`));

  etapa('preparar', 'feito');

  etapa('baixar', 'andando');
  log('Baixando as imagens (a primeira vez demora alguns minutos)...\n');
  const medir = medidorDoDownload((p) => etapa('baixar', 'andando', p));
  const pull = await compose(destino, '--progress plain pull --ignore-buildable', { aoSair: (item) => { log(item); medir(item); } });
  if (pull.codigo !== 0) throw new Error(t('Não consegui baixar as imagens: {erro}', { erro: (pull.erro || pull.saida).slice(-400) }));

  etapa('baixar', 'feito');

  etapa('ligar', 'andando');
  await prepararPresenca(destino, log);
  log('Subindo os contêineres...\n');
  const up = await compose(destino, 'up -d --build --remove-orphans', { aoSair: log });
  if (up.codigo !== 0) throw new Error(t('Não consegui subir os contêineres: {erro}', { erro: (up.erro || up.saida).slice(-400) }));
  etapa('ligar', 'feito');
  return env;
}

// Instalar do zero: derruba os contêineres com os volumes e apaga ~/solar. Os arquivos do HA são do
// root (gravados pelo contêiner), então quem apaga é um contêiner também.
export async function apagarCasa(destino, log) {
  log?.('Derrubando os contêineres...\n');
  await compose(destino, 'down -v --remove-orphans', { aoSair: log, tempo: 180000 });
  log?.('Apagando a pasta da casa...\n');
  const r = await rodar(destino, 'docker run --rm -v "$HOME":/h alpine rm -rf /h/solar || rm -rf "$HOME/solar"', { aoSair: log, tempo: 180000 });
  return r.codigo === 0;
}

export async function status(destino) {
  const r = await compose(destino, 'ps --all --format json', { tempo: 30000 });
  if (r.codigo !== 0) return { erro: r.erro || r.saida || t('Sem resposta do Docker.'), servicos: [] };
  const linhas = r.saida.startsWith('[') ? JSON.parse(r.saida) : r.saida.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return {
    servicos: linhas.map((s) => ({
      nome: s.Service,
      estado: s.State,
      saude: s.Health || '',
      status: s.Status,
      imagem: s.Image,
    })),
  };
}

export async function acao(destino, qual, servico) {
  const alvo = servico ? ` ${aspas(servico)}` : '';
  const comandos = {
    subir: `up -d${alvo}`,
    parar: `stop${alvo}`,
    reiniciar: `restart${alvo}`,
    logs: `logs --no-color --tail 300${alvo}`,
  };
  if (!comandos[qual]) throw new Error(t('Ação desconhecida: {qual}', { qual }));
  return compose(destino, comandos[qual], { tempo: 180000 });
}

// Moradores mudaram: só a parte da assistente relê (o HA não precisa reiniciar).
export async function reiniciarMordomo(destino) {
  const { mordomo = [] } = manifesto();
  if (!mordomo.length) return { codigo: 0, saida: '' };
  return compose(destino, `restart ${mordomo.map(aspas).join(' ')}`, { tempo: 180000 });
}

export async function versaoInstalada(destino) {
  try {
    return JSON.parse((await ler(destino, 'solar.json')) || '{}').versaoPrograma || null;
  } catch {
    return null;
  }
}
