// A casa no destino: a pasta ~/solar com o docker-compose, a configuração do HA e o .env.
// O pacote (pasta "pacote" do programa) é copiado inteiro; os arquivos que a casa edita
// (solar.json > preservar) só são escritos na primeira vez.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rodar, escrever, ler, aspas } from './executor.mjs';
import { lerEnv, escreverEnv } from './env.mjs';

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

const compose = (destino, args, opcoes) => rodar(destino, `cd "$HOME/solar" && docker compose ${args}`, opcoes);

// Arquivos do compose conforme o destino: no Mac (Docker numa VM) a rede "host" não chega ao
// computador, e com a 8123 ocupada o HA vai para outra porta; nos dois casos, portas publicadas.
export const portaHa = (destino) => Number(destino?.portaHa) || 8123;
function arquivosCompose(destino) {
  const mac = (destino?.tipo || 'local') === 'local' && process.platform === 'darwin';
  return mac || portaHa(destino) !== 8123 ? 'docker-compose.yml:docker-compose.portas.yml' : 'docker-compose.yml';
}

export async function lerEnvDaCasa(destino) {
  return lerEnv((await ler(destino, '.env')) || '');
}

export async function salvarEnvDaCasa(destino, valores) {
  await escrever(destino, '.env', escreverEnv(valores), { privado: true });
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
  await escrever(destino, 'solar.json', JSON.stringify({ ...manifesto(), versaoPrograma: app.getVersion() }, null, 2));
}

// Instala ou atualiza a casa: pacote, .env e contêineres.
export async function instalar(destino, valores, log) {
  log('Copiando o pacote da casa...\n');
  await copiarPacote(destino, log);

  log('Gravando o .env...\n');
  const env = { ...(await lerEnvDaCasa(destino)), ...valores };
  env.COMPOSE_FILE = arquivosCompose(destino);
  env.COMPOSE_PROJECT_NAME = 'solar';
  env.SOLAR_VERSAO = app.getVersion();
  env.SOLAR_PORTA_HA = String(portaHa(destino));
  if (!env.TZ) env.TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  await salvarEnvDaCasa(destino, env);

  log('Baixando as imagens (a primeira vez demora alguns minutos)...\n');
  const pull = await compose(destino, 'pull', { aoSair: log });
  if (pull.codigo !== 0) throw new Error('Não consegui baixar as imagens: ' + (pull.erro || pull.saida).slice(-400));

  log('Subindo os contêineres...\n');
  const up = await compose(destino, 'up -d --remove-orphans', { aoSair: log });
  if (up.codigo !== 0) throw new Error('Não consegui subir os contêineres: ' + (up.erro || up.saida).slice(-400));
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
  if (r.codigo !== 0) return { erro: r.erro || r.saida || 'Sem resposta do Docker.', servicos: [] };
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
  if (!comandos[qual]) throw new Error('Ação desconhecida: ' + qual);
  return compose(destino, comandos[qual], { tempo: 180000 });
}

// Licença cortada: para só a parte da assistente (lista "mordomo" do solar.json). O Home
// Assistant, as luzes e a fechadura seguem funcionando: ninguém fica trancado nem no escuro.
export async function cortar(destino) {
  const { mordomo = [] } = manifesto();
  if (!mordomo.length) return { codigo: 0, saida: 'Nada a parar.' };
  return compose(destino, `stop ${mordomo.map(aspas).join(' ')}`, { tempo: 120000 });
}

export async function retomar(destino) {
  const { mordomo = [] } = manifesto();
  if (!mordomo.length) return { codigo: 0, saida: '' };
  return compose(destino, `up -d ${mordomo.map(aspas).join(' ')}`, { tempo: 180000 });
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
