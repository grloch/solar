import { t, nt } from './traduzir.mjs';
// O .env da casa (o que é da casa toda; o que é de cada pessoa fica em Moradores, moradores.mjs):
// o Solar conhece as chaves, explica cada uma e aceita um .env colado inteiro
// (de outra instalação). O que ele não conhece fica guardado como veio.

export const GRUPOS = [
  {
    nome: nt('Casa'),
    campos: [
      { chave: 'SOLAR_CASA', rotulo: nt('Nome da casa'), ajuda: nt('Aparece no Home Assistant e nas mensagens.'), auto: true },
      { chave: 'ASSISTENTE_NOME', rotulo: nt('Nome da assistente'), ajuda: nt('Como a assistente se apresenta (no bot, no painel e na voz).'), auto: true },
      { chave: 'TZ', rotulo: nt('Fuso horário'), ajuda: nt('Ex.: America/Sao_Paulo.'), auto: true },
    ],
  },
  {
    nome: nt('Telegram'),
    ajuda: nt('O bot da casa (crie com o @BotFather). O chat de cada morador fica em Moradores; quem quiser pode ter um bot só dele.'),
    campos: [
      { chave: 'TELEGRAM_TOKEN', rotulo: nt('Token do bot da casa'), segredo: true },
    ],
  },
  {
    nome: nt('Tuya'),
    ajuda: nt('Opcional: os aparelhos da Tuya conectam em Integrações só com o app. Com o Access ID e o Access Secret do projeto de nuvem (iot.tuya.com), o pote de ração e a caixa de areia aparecem em Dispositivos.'),
    campos: [
      { chave: 'TUYA_ACCESS_ID', rotulo: nt('Access ID') },
      { chave: 'TUYA_ACCESS_SECRET', rotulo: nt('Access Secret'), segredo: true },
      { chave: 'TUYA_ENDPOINT', rotulo: nt('Endpoint'), ajuda: nt('Ex.: https://openapi.tuyaus.com') },
      { chave: 'TUYA_CODIGO_USUARIO', rotulo: nt('Código de usuário do app'), ajuda: nt('No app: Eu › Configurações › Conta e segurança › Código de usuário. Com ele, Integrações vai direto ao QR code.'), segredo: true },
      { chave: 'TUYA_USUARIO', rotulo: nt('E-mail do app Smart Life (opcional)'), ajuda: nt('Com as chaves acima, libera recursos extras dos aparelhos.') },
      { chave: 'TUYA_SENHA', rotulo: nt('Senha do app Smart Life (opcional)'), segredo: true },
    ],
  },
  {
    nome: nt('Lazer'),
    campos: [
      { chave: 'TMDB_TOKEN', rotulo: nt('Token do TMDB (séries)'), segredo: true },
      { chave: 'SPOTIFY_CLIENT_ID', rotulo: nt('Client ID do Spotify'), ajuda: nt('Opcional: cada morador cria o próprio app pelo passo a passo de Meu perfil, Spotify. Este é um app da casa (developer.spotify.com, Create app, Redirect URI http://127.0.0.1:8135/spotify, Web API) para quem preferir usar o dela; só entra quem estiver em User Management, lá no site.') },
    ],
  },
  {
    nome: nt('Impressora 3D (Bambu Lab)'),
    campos: [
      { chave: 'BAMBU_IP', rotulo: 'IP' },
      { chave: 'BAMBU_SERIAL', rotulo: nt('Número de série') },
      { chave: 'BAMBU_ACCESS_CODE', rotulo: nt('Código de acesso'), segredo: true },
    ],
  },
  {
    nome: nt('Rede'),
    campos: [
      { chave: 'ROUTER_USER', rotulo: nt('Usuário do roteador') },
      { chave: 'ROUTER_PASS', rotulo: nt('Senha do roteador'), segredo: true },
      { chave: 'WIFI_VISITA', rotulo: nt('Wi-Fi das visitas'), ajuda: nt('rede|senha'), segredo: true },
    ],
  },
];

// Chaves que o próprio Solar cuida (não aparecem para editar).
export const GERENCIADAS = ['HA_TOKEN', 'COMPOSE_FILE', 'COMPOSE_PROJECT_NAME', 'SOLAR_VERSAO', 'SOLAR_PORTA_HA'];
// O que fica legível no .env: o que não é segredo (o compose lê algumas, como o fuso e os arquivos). Todo o resto,
// inclusive o que o Solar não conhece, vai cifrado (cofre.mjs; a assistente abre ao ligar).
export const PUBLICAS = new Set([...GRUPOS.flatMap((g) => g.campos.filter((c) => !c.segredo).map((c) => c.chave)), ...GERENCIADAS.filter((k) => k !== 'HA_TOKEN')]);

export function lerEnv(texto) {
  const valores = {};
  for (const linha of String(texto || '').split(/\r?\n/)) {
    const m = linha.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    valores[m[1]] = v;
  }
  return valores;
}

export function escreverEnv(valores) {
  const conhecidas = new Set(GRUPOS.flatMap((g) => g.campos.map((c) => c.chave)));
  const linhas = ['# .env da casa, gerado pelo Solar. Pode editar pelo programa (Chaves).'];
  const linha = (k) => {
    const v = String(valores[k] ?? '');
    return `${k}=${/[\s#"'$]/.test(v) ? JSON.stringify(v) : v}`;
  };
  for (const g of GRUPOS) {
    const presentes = g.campos.filter((c) => valores[c.chave] != null && valores[c.chave] !== '');
    if (!presentes.length) continue;
    linhas.push('', `# ${g.nome}`, ...presentes.map((c) => linha(c.chave)));
  }
  const solar = GERENCIADAS.filter((k) => valores[k] != null);
  if (solar.length) linhas.push('', '# Cuidadas pelo Solar', ...solar.map(linha));
  const outras = Object.keys(valores).filter((k) => !conhecidas.has(k) && !GERENCIADAS.includes(k) && valores[k] !== '');
  if (outras.length) linhas.push('', '# Outras', ...outras.map(linha));
  return linhas.join('\n') + '\n';
}

// Para a tela: os campos com o valor atual (segredos só dizem se estão preenchidos).
export function camposParaTela(valores) {
  const conhecidas = new Set(GRUPOS.flatMap((g) => g.campos.map((c) => c.chave)));
  return {
    grupos: GRUPOS.map((g) => ({
      ...g,
      nome: t(g.nome),
      ...(g.ajuda && { ajuda: t(g.ajuda) }),
      campos: g.campos.map((c) => ({
        ...c,
        rotulo: t(c.rotulo),
        ...(c.ajuda && { ajuda: t(c.ajuda) }),
        preenchido: Boolean(valores[c.chave]),
        valor: c.segredo ? '' : valores[c.chave] || '',
      })),
    })),
    outras: Object.keys(valores).filter((k) => !conhecidas.has(k) && !GERENCIADAS.includes(k)),
  };
}
