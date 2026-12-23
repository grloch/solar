// Teste de ponta a ponta da instalação, sem a tela: roda o mesmo fluxo do botão "Instalar" numa
// pasta de dados temporária e confere o resultado no Home Assistant instalado.
// Uso: [SOLAR_TESTE_PORTA=8124] npx electron scripts/teste-instalar.mjs
// Depois: wsl -e bash -lc 'cd ~/solar && docker compose down -v' e apagar ~/solar.
import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'solar-teste-'));
app.setPath('userData', pasta);
app.disableHardwareAcceleration();

const passo = (nome, ok, extra = '') => console.log(`${ok ? 'ok  ' : 'ERRO'} ${nome}${extra ? `: ${extra}` : ''}`);

app.whenReady().then(async () => {
  const { detectar } = await import('../src/main/ambiente.mjs');
  const { instalarCasa, salvarMoradoresCasa } = await import('../src/main/fluxo.mjs');
  const { lerConfig, lerSegredos } = await import('../src/main/config.mjs');
  const { renovarCasa, comWebSocket } = await import('../src/main/ha.mjs');
  const { lerMoradores, usarChave } = await import('../src/main/moradores.mjs');
usarChave((d) => pilha.chaveParaGravar(d)); // como no main: os segredos dos moradores vão cifrados
  const pilha = await import('../src/main/pilha.mjs');
  const porta = Number(process.env.SOLAR_TESTE_PORTA || 8124);
  try {
    const d8123 = await detectar({ tipo: 'local' });
    passo('detectar: Docker no destino', Boolean(d8123.docker), `Docker ${d8123.docker}, Compose ${d8123.compose}`);
    passo('detectar: porta 8123 ocupada é avisada', d8123.portaOcupada === 8123 || d8123.pronto, d8123.explicacao || 'livre');
    const destino = { tipo: 'local', portaHa: porta };
    const d = await detectar(destino);
    passo(`detectar: porta ${porta} livre`, d.pronto, d.explicacao || '');
    if (!d.pronto) throw new Error('Destino não está pronto.');

    const senha = crypto.randomBytes(12).toString('base64url');
    const inicio = Date.now();
    await instalarCasa(
      {
        destino,
        casa: 'Casa de teste',
        assistente: 'Aurora',
        admin: { nome: 'Pessoa Teste', usuario: 'teste', senha },
        colado: 'TELEGRAM_CHAT=123456\nTUYA_ENDPOINT=https://openapi.tuyaus.com\nALGO_NOVO=1',
        valores: { TMDB_TOKEN: '' },
      },
      (t) => process.stdout.write(t),
    );
    passo('instalar', true, `${Math.round((Date.now() - inicio) / 1000)} s`);

    const c = lerConfig();
    const { refresh_token } = lerSegredos();
    passo('config: casa, URL e acesso guardados', c.instalado && c.haUrl && Boolean(refresh_token), c.haUrl);

    const env = await pilha.lerEnvDaCasa(destino);
    passo('.env: chaves da casa', ['SOLAR_CASA', 'ASSISTENTE_NOME', 'TUYA_ENDPOINT', 'ALGO_NOVO', 'HA_TOKEN', 'SOLAR_PORTA_HA'].every((k) => env[k]), Object.keys(env).join(' '));
    passo('.env: chave pessoal foi para o morador', !env.TELEGRAM_CHAT);
    const envBruto = (await (await import('../src/main/executor.mjs')).ler(destino, '.env')) || '';
    passo('.env: o token da central vai cifrado, o fuso legível', /^HA_TOKEN=cifrado:1:/m.test(envBruto) && /^TZ=[A-Za-z]/m.test(envBruto));
    const moradores = await lerMoradores(destino);
    passo('moradores.json: primeiro morador com o chat', moradores.length === 1 && moradores[0].telegram_chat === '123456', moradores.map((m) => `${m.nome} → person.${m.pessoa}`).join(', '));

    const r2 = await salvarMoradoresCasa([{ id: moradores[0].id, nome: moradores[0].nome }, { nome: 'Bia Teste', perfil: 'crianca', telegram_token: 'token-de-teste', assistente: 'Lume', celular_mac: 'AA:BB:CC:DD:EE:FF', usuario_ha: 'bia', senha_ha: crypto.randomBytes(9).toString('base64url') }]);
    passo('moradores: segundo morador salvo', r2.ok, r2.mensagem);

    const { tokens: t } = await renovarCasa(c, refresh_token);
    const res = await comWebSocket(c.haUrl, t.access_token, async (ws) => ({
      pessoas: await ws({ type: 'person/list' }),
      bps: await ws({ type: 'blueprint/list', domain: 'automation' }),
      bpsScript: await ws({ type: 'blueprint/list', domain: 'script' }),
      core: await ws({ type: 'get_config' }),
      usuarios: await ws({ type: 'config/auth/list' }),
    }));
    const pessoas = (res.pessoas.storage || []).map((p) => `${p.name} (${p.id}, ${p.device_trackers.join(',') || 'sem celular'})`);
    passo('HA: Pessoas dos dois moradores', pessoas.length === 2, pessoas.join('; '));
    const daCasa = (await lerMoradores(destino));
    const bia = res.usuarios.find((u) => u.name === 'Bia Teste');
    const dono = res.usuarios.find((u) => u.name === 'Pessoa Teste');
    passo('perfil criança: login comum, só pela rede de casa', bia && bia.group_ids.includes('system-users') && bia.local_only === true, bia ? `${bia.group_ids} local_only=${bia.local_only}` : 'sem usuário');
    passo('perfil admin: dono continua administrador', dono?.group_ids.includes('system-admin'), dono?.group_ids.join(','));
    passo('moradores.json: perfis e sem senha guardada', daCasa[0].perfil === 'admin' && daCasa[1].perfil === 'crianca' && daCasa.every((m) => !('senha_ha' in m)), daCasa.map((m) => `${m.nome}: ${m.perfil}${m.ha_user_id ? ' (com login)' : ''}`).join(', '));
    const { rodar } = await import('../src/main/executor.mjs');
    const arq = await rodar(destino, 'cat "$HOME/solar/moradores.json"; stat -c "%a %n" "$HOME/solar/segredos" "$HOME/solar/segredos/"*');
    passo('segredos fora do moradores.json, um arquivo por morador', !arq.saida.includes('telegram_token') && (arq.saida.match(/^600 /gm) || []).length === 2 && /^700 /m.test(arq.saida), arq.saida.split('\n').filter((l) => /^[67]00 /.test(l)).join('; '));
    passo('admin não grava segredo de outro morador', !daCasa[1].telegram_token);
    const segDono = await salvarMoradoresCasa([{ id: daCasa[0].id, nome: daCasa[0].nome, todoist_token: 'meu-token' }, { id: daCasa[1].id, nome: daCasa[1].nome }]);
    const meu = await rodar(destino, `cat "$HOME/solar/segredos/${daCasa[0].id}.json"`);
    const meuAberto = (await lerMoradores(destino)).find((m) => m.id === daCasa[0].id);
    passo('dono grava o próprio segredo, cifrado', segDono.ok && meuAberto?.todoist_token === 'meu-token' && meu.saida.startsWith('cifrado:1:') && !meu.saida.includes('meu-token'));
    const semAdmin = await salvarMoradoresCasa(daCasa.map((m) => ({ id: m.id, nome: m.nome, perfil: 'morador' })));
    passo('sem administrador é recusado', !semAdmin.ok, semAdmin.mensagem);
    const bps = Object.keys(res.bps).filter((k) => k.startsWith('solar/'));
    passo('HA: blueprints do Solar', bps.length === 5 && Object.keys(res.bpsScript).some((k) => k.startsWith('solar/')), [...bps, ...Object.keys(res.bpsScript)].join(' '));
    passo('HA: nome, fuso e idioma da casa', res.core.location_name === 'Casa de teste' && res.core.language === 'pt-BR', `${res.core.location_name}, ${res.core.time_zone}, ${res.core.language}`);
    const est = await (await fetch(`${c.haUrl}/api/states/binary_sensor.casa_vazia`, { headers: { Authorization: `Bearer ${t.access_token}` } })).json();
    passo('HA: sensor Casa vazia', ['on', 'off'].includes(est.state), est.state);
    const longo = await fetch(`${c.haUrl}/api/`, { headers: { Authorization: `Bearer ${env.HA_TOKEN}` } });
    passo('HA_TOKEN do .env funciona', longo.ok, String(longo.status));

    const st = await pilha.status(destino);
    passo('status dos contêineres', st.servicos.some((s) => s.estado === 'running'), st.servicos.map((s) => `${s.nome}: ${s.status}`).join(', '));
    passo('a casa ganhou identidade', Boolean(lerConfig()?.casaId));
  } catch (e) {
    passo('teste', false, e.stack || e.message);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
    app.quit();
  }
});
