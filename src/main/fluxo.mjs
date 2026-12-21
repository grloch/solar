// Os fluxos maiores (instalar a casa, salvar os moradores), fora do main.mjs para o teste de
// instalação (scripts/teste-instalar.mjs) rodar exatamente o mesmo caminho que a tela.
import { lerConfig, salvarConfig, lerSegredos, salvarSegredos } from './config.mjs';
import { lerChave, verificar } from './licenca.mjs';
import { lerEnv } from './env.mjs';
import * as pilha from './pilha.mjs';
import { acharUrl, configurarInicio, renovarCasa, tokenLongo, comWebSocket } from './ha.mjs';
import { lerMoradores, salvarMoradores, primeiroMorador, mesclar, moradoresParaTela, sincronizarPessoas, conferir, tirarDoHa, cortarTelegram, CHAVES_PESSOAIS, CAMPOS_PESSOAIS } from './moradores.mjs';
import { lerPermissoes, salvarPermissoes, perfisDaCasa } from './permissoes.mjs';

// Os grupos e os rastreadores dos moradores mudaram: a central relê sem reiniciar.
async function relerPessoas(url, token) {
  await comWebSocket(url, token, async (ws) => {
    for (const domain of ['group', 'template']) await ws({ type: 'call_service', domain, service: 'reload' }).catch(() => {});
  }).catch(() => {});
}

export const limpos = (v = {}) => Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && String(x).trim() !== ''));

// dados: { licenca, destino, casa, assistente, admin: {nome, usuario, senha}, colado, valores }
// etapa(id, estado, extra): progresso para a tela (licenca, preparar, baixar, ligar, esperar, configurar).
export async function instalarCasa(dados, log, etapa = () => {}) {
  etapa('licenca', 'andando');
  const casa = lerChave(dados.licenca);
  salvarConfig({
    licenca: casa.chave,
    casaId: casa.casa,
    casa: dados.casa,
    assistente: dados.assistente,
    destino: dados.destino,
    instaladoEm: lerConfig()?.instaladoEm || new Date().toISOString(),
  });
  log(`Chave conferida: ${casa.nome}.\n`);
  const lic = await verificar(lerConfig());
  if (lic.guardar) salvarConfig({ ultimaLista: lic.guardar });
  if (lic.estado === 'cortada' || lic.estado === 'vencida') throw new Error(lic.mensagem);
  log(`Licença: ${lic.mensagem}\n`);
  etapa('licenca', 'feito');

  // .env colado de outra casa: o que é pessoal vai para o primeiro morador; o resto, para a casa.
  const colado = lerEnv(dados.colado);
  const daCasa = Object.fromEntries(Object.entries(colado).filter(([k]) => !CHAVES_PESSOAIS.includes(k)));
  const env = await pilha.instalar(
    dados.destino,
    { ...daCasa, ...limpos(dados.valores), SOLAR_CASA: dados.casa, ASSISTENTE_NOME: dados.assistente },
    log,
    etapa,
  );
  let moradores = await lerMoradores(dados.destino);
  if (!moradores.length) {
    moradores = await salvarMoradores(dados.destino, [primeiroMorador(dados.admin.nome, colado, dados.admin.usuario)]);
    log(`Primeiro morador: ${dados.admin.nome}.\n`);
  }

  etapa('esperar', 'andando');
  log('Esperando o Home Assistant ficar pronto');
  const url = await acharUrl(dados.destino, { minutos: 10, log });
  if (!url) throw new Error('O Home Assistant não respondeu em 10 minutos. Veja em Status > Registro.');
  log(`\nHome Assistant no ar em ${url}.\n`);
  salvarConfig({ haUrl: url });
  etapa('esperar', 'feito');

  etapa('configurar', 'andando');
  const tokens = await configurarInicio(url, { ...dados.admin, casa: dados.casa, log });
  if (tokens) {
    salvarSegredos({ refresh_token: tokens.refresh_token });
    salvarConfig({ haUsuario: dados.admin.usuario, haClientId: `${url}/` });
    const longo = await tokenLongo(url, tokens.access_token);
    await pilha.salvarEnvDaCasa(dados.destino, { ...env, HA_TOKEN: longo });
    log('Criando as Pessoas dos moradores no Home Assistant...\n');
    moradores = await comWebSocket(url, tokens.access_token, async (ws) => {
      const eu = await ws({ type: 'auth/current_user' });
      salvarConfig({ haDonoId: eu.id });
      return sincronizarPessoas(ws, moradores, { donoUserId: eu.id });
    });
    await salvarMoradores(dados.destino, moradores);
    await relerPessoas(url, tokens.access_token);
    await pilha.acao(dados.destino, 'subir');
    const dono = moradores.find((m) => m.perfil === 'admin');
    if (dono) salvarConfig({ sessao: { moradorId: dono.id, nome: dono.nome, perfil: 'admin' } });
  }
  salvarConfig({ instalado: true });
  etapa('configurar', 'feito');
  log('\nPronto! A casa está instalada.\n');
  return { lic };
}

// Salva os moradores e cria no HA a Pessoa de quem é novo. Quem não veio da tela continua como está (a tela pode ter
// sido aberta antes de alguém entrar pelo bot): só sai quem está em `remover`, e sai por inteiro: a Pessoa e o login
// na central, os segredos, as regras próprias nas permissões e o Telegram (o bot para de responder).
// eu: o id de quem está salvando (ninguém tira a si mesmo).
// "Meu perfil": o morador muda o próprio nome e as próprias chaves (os segredos só ele vê). O resto do cadastro fica.
// "limpar": segredos que a pessoa esvaziou de propósito (como apagar a última agenda).
export async function salvarMeuPerfil(eu, valores, { limpar = [] } = {}) {
  const permitidas = ['nome', ...CAMPOS_PESSOAIS.map((c) => c.chave)];
  const t = { id: eu.id, ...Object.fromEntries(Object.entries(valores || {}).filter(([k]) => permitidas.includes(k)).map(([k, v]) => [k, String(v ?? '')])) };
  t.limpar = limpar.filter((k) => permitidas.includes(k));
  if (!('nome' in t)) t.nome = eu.nome;
  const r = await salvarMoradoresCasa([t], { eu: eu.id, euUserId: eu.ha_user_id || 'sem-login' });
  return r.ok ? { ok: true, mensagem: r.mensagem.replace(/^Moradores salvos/, 'Perfil salvo') } : r;
}

export async function salvarMoradoresCasa(daTela, { eu = '', remover = [], euUserId } = {}) {
  const c = lerConfig();
  if (daTela.some((m) => !String(m.nome || '').trim())) return { ok: false, mensagem: 'Todo morador precisa de um nome.' };
  const permissoes = await lerPermissoes(c.destino);
  const perfis = perfisDaCasa(permissoes);
  const antigos = await lerMoradores(c.destino);
  const saem = antigos.filter((a) => remover.includes(a.id));
  let moradores = mesclar(antigos, daTela.filter((t) => !remover.includes(t.id)), euUserId ?? c.haDonoId, perfis);
  moradores = [...moradores, ...antigos.filter((a) => !saem.includes(a) && !moradores.some((m) => m.id === a.id))];
  if (saem.some((m) => c.haDonoId && m.ha_user_id === c.haDonoId)) return { ok: false, mensagem: 'Quem instalou a casa não sai da lista.' };
  if (eu && saem.some((m) => m.id === eu)) return { ok: false, mensagem: 'Você não pode tirar a si mesmo da casa: peça a outro administrador.' };
  const problema = conferir(moradores);
  if (problema) return { ok: false, mensagem: problema };
  let aviso = '';
  let t = null;
  const { refresh_token } = lerSegredos();
  if (refresh_token && c.haUrl) {
    try {
      const r = await renovarCasa(c, refresh_token);
      if (r.clientId !== c.haClientId) salvarConfig({ haClientId: r.clientId });
      t = r.tokens;
      moradores = await comWebSocket(c.haUrl, t.access_token, async (ws) => {
        const lista = await sincronizarPessoas(ws, moradores, { donoUserId: c.haDonoId, perfis });
        const falhas = await tirarDoHa(ws, saem, c.haDonoId);
        if (falhas.length) aviso = ` (não deu para apagar o login de ${falhas.join('; ')})`;
        return lista;
      });
    } catch (e) {
      aviso = ` (não deu para ${saem.length ? 'tirar da central quem saiu nem ' : ''}criar as Pessoas no HA: ${e.message})`;
    }
  } else {
    aviso = ' (crie as Pessoas no HA em Configurações > Pessoas)';
  }
  await salvarMoradores(c.destino, moradores);
  if (saem.length) {
    await cortarTelegram(c.destino, saem, moradores).catch((e) => (aviso += ` (Telegram: ${e.message})`));
    if (saem.some((m) => permissoes.moradores?.[m.id])) {
      const p = { ...permissoes, moradores: { ...permissoes.moradores } };
      for (const m of saem) delete p.moradores[m.id];
      await salvarPermissoes(c.destino, p, moradores).catch(() => {});
    }
  }
  if (t) await relerPessoas(c.haUrl, t.access_token);
  await pilha.reiniciarMordomo(c.destino).catch(() => {});
  return { ok: true, mensagem: `Moradores salvos${aviso}.`, ...moradoresParaTela(await lerMoradores(c.destino), c.haDonoId, perfis) };
}
