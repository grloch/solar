// Integrações: o Solar liga os aparelhos de cada marca à central sem a pessoa abrir o Home Assistant.
// Instala o componente extra da marca (quando o HA não traz) e conduz o fluxo de configuração dele pela
// API REST da central (/api/config/config_entries/flow), mostrando na tela do Solar só o que a pessoa
// precisa fazer (ex.: ler um QR code com o app). As chaves da casa (Chaves) entram sozinhas.
import QRCode from 'qrcode';
import { rodar, aspas } from './executor.mjs';

// Componentes de fora do HA, com versão fixa (testada). Vão para homeassistant/custom_components.
const COMPONENTES = {
  xtend_tuya: { versao: 'v4.5.5', url: 'https://github.com/azerty9971/xtend_tuya/archive/refs/tags/v4.5.5.tar.gz' },
};

// Instala (ou atualiza) o componente na pasta da casa. Devolve true quando mudou algo (a central
// precisa reiniciar para carregar). Os arquivos do HA são do root: quem grava é um contêiner.
export async function garantirComponente(destino, nome, log) {
  const c = COMPONENTES[nome];
  const marca = `$HOME/solar/homeassistant/custom_components/${nome}/.solar-versao`;
  const atual = await rodar(destino, `cat "${marca}" 2>/dev/null`);
  if (atual.saida.trim() === c.versao) return false;
  log?.(`Instalando o componente ${nome} ${c.versao}...\n`);
  const script = [
    'set -e',
    'cd /tmp',
    `wget -qO c.tgz ${aspas(c.url)}`,
    'tar xzf c.tgz',
    `rm -rf /c/custom_components/${nome}`,
    'mkdir -p /c/custom_components',
    `cp -r */custom_components/${nome} /c/custom_components/`,
    `echo ${c.versao} > /c/custom_components/${nome}/.solar-versao`,
  ].join(' && ');
  const r = await rodar(destino, `docker run --rm -v "$HOME/solar/homeassistant":/c alpine sh -c ${aspas(script)}`, { tempo: 300000 });
  if (r.codigo !== 0) throw new Error(`Não consegui baixar o componente ${nome}: ${(r.erro || r.saida).slice(-300)}`);
  return true;
}

// Chamada à API da central com o acesso do administrador.
async function api(url, token, caminho, corpo, metodo) {
  const r = await fetch(`${url}/api/${caminho}`, {
    method: metodo || (corpo ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const texto = await r.text();
  let j = null;
  try {
    j = JSON.parse(texto);
  } catch {}
  if (!r.ok) throw Object.assign(new Error(j?.message || `A central respondeu ${r.status}.`), { status: r.status });
  return j;
}

export const entradas = (url, token, dominio) => api(url, token, `config/config_entries/entry?domain=${dominio}`);
// Desconectar: tira a integração da central (os aparelhos dela somem; nada muda no app da marca).
export const removerEntrada = (url, token, id) => api(url, token, `config/config_entries/entry/${encodeURIComponent(id)}`, null, 'DELETE');

// ---------- Tuya (Xtend Tuya) ----------
// Passos: código de usuário (do app Smart Life) -> QR code lido pelo app -> chaves da nuvem (Chaves).
// Sem as chaves da nuvem, conecta só com o app (no_openapi); com elas, libera os recursos extras.

const PAISES = { 'America/Sao_Paulo': 'Brazil', 'America/Bahia': 'Brazil', 'America/Fortaleza': 'Brazil', 'America/Recife': 'Brazil', 'America/Manaus': 'Brazil', 'America/Belem': 'Brazil', 'America/Cuiaba': 'Brazil', 'America/Campo_Grande': 'Brazil', 'America/Porto_Velho': 'Brazil', 'America/Boa_Vista': 'Brazil', 'America/Rio_Branco': 'Brazil', 'America/Maceio': 'Brazil', 'America/Araguaina': 'Brazil', 'America/Santarem': 'Brazil', 'America/Noronha': 'Brazil', 'Europe/Lisbon': 'Portugal' };

const mensagemTuya = (r) => r?.description_placeholders?.msg || r?.description_placeholders?.message || '';

// O QR code do passo "scan" e o token dentro dele (tuyaSmart--qrLogin?token=...), que serve para perguntar
// à Tuya se o app já leu.
const tokens = new Map(); // fluxo -> { token, codigo }
async function qrDoPasso(r, fluxo, codigo) {
  const campo = (r.data_schema || []).find((c) => c.name === 'QR');
  const dados = campo?.selector?.qr_code?.data;
  if (!dados) throw new Error('A central não mandou o QR code.');
  const token = new URLSearchParams(dados.split('?')[1] || '').get('token');
  if (token) tokens.set(fluxo, { token, codigo: codigo ?? tokens.get(fluxo)?.codigo });
  return QRCode.toDataURL(dados, { width: 320, margin: 2, errorCorrectionLevel: 'Q' });
}

// O app já leu o QR code e confirmou? Pergunta direto à Tuya (a mesma consulta que a central faz ao
// concluir), sem mexer no fluxo: apertar o passo da central sem o app ter lido troca o QR code.
const TUYA_LOGIN = 'https://apigw.iotbing.com/v1.0/m/life/home-assistant/qrcode/tokens';
const TUYA_CLIENTE = 'HA_3y9q4ak7g4ephrvke'; // o cadastro da integração na Tuya (o app mostra "Home Assistant")
export async function tuyaLido(fluxo) {
  const t = tokens.get(fluxo);
  if (!t?.token || !t.codigo) return false;
  const r = await fetch(`${TUYA_LOGIN}/${encodeURIComponent(t.token)}?clientid=${TUYA_CLIENTE}&usercode=${encodeURIComponent(t.codigo)}`, {
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  const j = await r?.json().catch(() => null);
  return !!j?.success;
}

export async function tuyaComecar(url, token) {
  const r = await api(url, token, 'config/config_entries/flow', { handler: 'xtend_tuya', show_advanced_options: false });
  if (r.type === 'abort') throw new Error(r.reason === 'already_configured' ? 'A Tuya já está conectada.' : `A central não começou a conexão (${r.reason}).`);
  if (r.step_id !== 'user') throw new Error(`Passo inesperado da central: ${r.step_id || r.type}.`);
  return { fluxo: r.flow_id };
}

export async function tuyaCodigo(url, token, fluxo, codigo) {
  const r = await api(url, token, `config/config_entries/flow/${fluxo}`, { user_code: String(codigo || '').trim() });
  if (r.step_id === 'scan') return { ok: true, qr: await qrDoPasso(r, fluxo, String(codigo || '').trim()) };
  return { ok: false, mensagem: `A Tuya não aceitou o código${mensagemTuya(r) ? ` (${mensagemTuya(r)})` : ''}. Confira o código de usuário no app.` };
}

// Depois de ler o QR code no app. env: as chaves da casa (TUYA_*), tz: o fuso da casa.
export async function tuyaConfirmar(url, token, fluxo, env, tz) {
  let r = await api(url, token, `config/config_entries/flow/${fluxo}`, {});
  if (r.step_id === 'scan') return { ok: false, qr: await qrDoPasso(r, fluxo), mensagem: 'O app ainda não confirmou. Leia o QR code novo e toque em Confirmar no app.' };
  if (r.step_id !== 'configure_api') return fim(r);
  const comChaves = !!(env.TUYA_ACCESS_ID && env.TUYA_ACCESS_SECRET);
  const passo = (semNuvem) => ({
    no_openapi: semNuvem,
    country_code: PAISES[tz] || 'United States',
    endpoint: env.TUYA_ENDPOINT || 'https://openapi.tuyaus.com',
    access_id: semNuvem ? '' : env.TUYA_ACCESS_ID,
    access_secret: semNuvem ? '' : env.TUYA_ACCESS_SECRET,
    username: semNuvem ? '' : env.TUYA_USUARIO || '',
    password: semNuvem ? '' : env.TUYA_SENHA || '',
  });
  r = await api(url, token, `config/config_entries/flow/${fluxo}`, passo(!comChaves));
  // As chaves da nuvem não serviram: conecta só com o app e avisa.
  if (comChaves && r.type === 'form') {
    r = await api(url, token, `config/config_entries/flow/${fluxo}`, passo(true));
    if (r.type === 'create_entry') return { ok: true, aviso: 'Conectado pelo app. As chaves da nuvem (Chaves › Tuya) não funcionaram; confira o Access ID, o Secret e o e-mail e a senha do app.' };
  }
  return fim(r);
}

function fim(r) {
  if (r.type === 'create_entry') return { ok: true };
  if (r.type === 'abort') return { ok: false, mensagem: r.reason === 'already_configured' ? 'Esta conta da Tuya já está conectada.' : `A central parou a conexão (${r.reason}).` };
  return { ok: false, mensagem: `A central não terminou a conexão${mensagemTuya(r) ? ` (${mensagemTuya(r)})` : ''}.` };
}

export async function cancelarFluxo(url, token, fluxo) {
  tokens.delete(fluxo);
  await api(url, token, `config/config_entries/flow/${fluxo}`, null, 'DELETE').catch(() => {});
}
