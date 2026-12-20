// Telas do Solar: a instalação (passo a passo) e o console da casa.
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const chamar = window.solar.chamar;

let estado = null;
const dados = { licenca: '', destino: { tipo: 'local' }, casa: '', assistente: '', admin: {}, colado: '', valores: {} };

const PASSOS = [
  ['licenca', 'Chave'],
  ['destino', 'Onde'],
  ['casa', 'Casa'],
  ['chaves', 'Serviços'],
  ['instalar', 'Instalar'],
];

function irPara(passo) {
  $$('.passo').forEach((s) => (s.hidden = s.dataset.passo !== passo));
  const i = PASSOS.findIndex(([p]) => p === passo);
  $('#passos').innerHTML = PASSOS.map(([, n], j) => `<li class="${j < i ? 'feito' : j === i ? 'atual' : ''}">${n}</li>`).join('');
}
const voltar = () => {
  const atual = $$('.passo').find((s) => !s.hidden).dataset.passo;
  const i = PASSOS.findIndex(([p]) => p === atual);
  irPara(PASSOS[Math.max(0, i - 1)][0]);
};
$$('[data-voltar]').forEach((b) => b.addEventListener('click', voltar));

const msg = (el, texto, tipo = '') => {
  el.textContent = texto || '';
  el.className = `msg ${tipo}`;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- Passo 1: chave ----------
$('#chave-seguir').addEventListener('click', async () => {
  try {
    const c = await chamar('licenca:ler', $('#chave').value);
    dados.licenca = $('#chave').value.trim();
    msg($('#chave-msg'), `Chave da casa "${c.nome}"${c.validade ? `, válida até ${c.validade}` : ''}.`, 'ok');
    if (!$('#casa-nome').value) $('#casa-nome').value = c.nome;
    setTimeout(() => irPara('destino'), 600);
  } catch (e) {
    msg($('#chave-msg'), limparErro(e), 'erro');
  }
});
const limparErro = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---------- Passo 2: destino ----------
const DICA_LOCAL = {
  win32: 'Windows: roda no Ubuntu do WSL (o Solar ajuda a instalar).',
  darwin: 'Mac: precisa do Docker Desktop ou do Colima.',
  linux: 'Linux: usa o Docker do sistema.',
};
$$('input[name=destino]').forEach((r) =>
  r.addEventListener('change', () => {
    $('#ssh-campos').hidden = r.value !== 'ssh' || !r.checked;
    $('#ambiente-res').hidden = true;
    $('#ambiente-preparar').hidden = true;
  }),
);
$('#destino-voltar').addEventListener('click', () => irPara('licenca'));

function lerDestino() {
  const tipo = $('input[name=destino]:checked').value;
  const portaHa = Number($('#porta-ha').value.trim()) || undefined;
  if (tipo === 'local') return { tipo, portaHa };
  return { tipo, portaHa, host: $('#ssh-host').value.trim(), usuario: $('#ssh-usuario').value.trim(), porta: $('#ssh-porta').value.trim() || undefined };
}
$('#porta-ha').addEventListener('input', () => {
  $('#ambiente-conferir').dataset.pronto = '';
  $('#ambiente-conferir').textContent = 'Conferir';
});

let falta = null;
$('#ambiente-conferir').addEventListener('click', async () => {
  const destino = lerDestino();
  if (destino.tipo === 'ssh' && !destino.host) return mostrarAmbiente('Diga o endereço do aparelho.', 'erro');
  if (falta === null && $('#ambiente-conferir').dataset.pronto === '1') {
    dados.destino = destino;
    return irPara('casa');
  }
  mostrarAmbiente('Conferindo...', '');
  $('#ambiente-conferir').disabled = true;
  try {
    const r = await chamar('ambiente:detectar', destino);
    if (r.pronto) {
      falta = null;
      dados.destino = destino;
      mostrarAmbiente(`Tudo certo: Docker ${r.docker}, Compose ${r.compose} (${r.arquitetura}).`, 'ok');
      $('#ambiente-preparar').hidden = true;
      $('#ambiente-conferir').textContent = 'Seguir';
      $('#ambiente-conferir').dataset.pronto = '1';
    } else {
      falta = r.falta;
      mostrarAmbiente(r.explicacao, 'aviso');
      $('#ambiente-preparar').hidden = !r.falta || r.falta === 'ssh';
      $('#ambiente-conferir').textContent = 'Conferir de novo';
    }
  } catch (e) {
    mostrarAmbiente(limparErro(e), 'erro');
  }
  $('#ambiente-conferir').disabled = false;
});
$('#ambiente-preparar').addEventListener('click', async () => {
  mostrarAmbiente(await chamar('ambiente:preparar', lerDestino(), falta), 'aviso');
});
function mostrarAmbiente(texto, tipo) {
  const el = $('#ambiente-res');
  el.hidden = false;
  el.className = `caixa ${tipo}`;
  el.textContent = texto;
}

// ---------- Passo 3: casa ----------
$('#casa-seguir').addEventListener('click', () => {
  const casa = $('#casa-nome').value.trim();
  const assistente = $('#casa-assistente').value.trim();
  const admin = {
    nome: $('#admin-nome').value.trim(),
    usuario: $('#admin-usuario').value.trim().toLowerCase(),
    senha: $('#admin-senha').value,
  };
  const erro =
    !casa ? 'Dê um nome para a casa.'
    : !assistente ? 'Dê um nome para a assistente.'
    : !admin.nome || !admin.usuario ? 'Preencha o seu nome e o usuário.'
    : !/^[a-z0-9._-]+$/.test(admin.usuario) ? 'Usuário só com letras minúsculas, números, ponto, traço ou sublinhado.'
    : admin.senha.length < 8 ? 'A senha precisa de pelo menos 8 caracteres.'
    : admin.senha !== $('#admin-senha2').value ? 'As senhas não conferem.'
    : '';
  if (erro) return msg($('#casa-msg'), erro, 'erro');
  Object.assign(dados, { casa, assistente, admin });
  msg($('#casa-msg'), '');
  irPara('chaves');
});

// ---------- Passo 4: chaves ----------
const camposDesenhados = new Map(); // alvo -> o que está na tela (para o .env colado preencher)
function desenharCampos(alvo, campos) {
  camposDesenhados.set(alvo, campos);
  // Só o que a pessoa preenche: campos automáticos (nome da casa, assistente, fuso) vêm do passo Casa.
  const grupos = campos.grupos
    .map((g) => ({ ...g, campos: g.campos.filter((c) => !c.auto) }))
    .filter((g) => g.campos.length);
  alvo.innerHTML = grupos
    .map(
      (g) => `
    <details class="grupo" ${g.campos.some((c) => c.preenchido) ? 'open' : ''}>
      <summary>${esc(g.nome)} <small>${g.campos.filter((c) => c.preenchido).length}/${g.campos.length}</small></summary>
      ${g.ajuda ? `<p class="sub">${esc(g.ajuda)}</p>` : ''}
      <div class="grade">
        ${g.campos
          .map(
            (c) => `<label>${esc(c.rotulo)}
              <input data-chave="${c.chave}" type="${c.segredo ? 'password' : 'text'}" value="${esc(c.valor)}"
                placeholder="${c.segredo && c.preenchido ? 'preenchido' : ''}" autocomplete="off" spellcheck="false">
              ${c.ajuda ? `<small>${esc(c.ajuda)}</small>` : ''}</label>`,
          )
          .join('')}
      </div>
    </details>`,
    )
    .join('');
}
const lerCampos = (alvo) => Object.fromEntries([...alvo.querySelectorAll('[data-chave]')].map((i) => [i.dataset.chave, i.value.trim()]));

// Colou um .env: preenche os campos na hora (o colado vence o que estava digitado) e abre os grupos.
async function preencherDoColado(alvo, texto, aviso, destinoPessoal) {
  const base = camposDesenhados.get(alvo);
  if (!base) return;
  const { valores, pessoais, extras } = await chamar('env:ler', texto);
  const digitado = lerCampos(alvo);
  let preenchidos = 0;
  const grupos = base.grupos.map((g) => ({
    ...g,
    campos: g.campos.map((c) => {
      const colado = c.auto ? '' : valores[c.chave] || '';
      if (colado) preenchidos++;
      const valor = colado || digitado[c.chave] || c.valor || '';
      return { ...c, valor, preenchido: c.preenchido || Boolean(valor) };
    }),
  }));
  desenharCampos(alvo, { ...base, grupos });
  const partes = [];
  if (preenchidos) partes.push(`${preenchidos} campo(s) preenchido(s) acima`);
  if (pessoais.length) partes.push(`Pessoais (${destinoPessoal}): ${pessoais.join(', ')}`);
  if (extras.length) partes.push(`Guardadas como estão: ${extras.join(', ')}`);
  msg(aviso, partes.join('. ') + (partes.length ? '.' : ''), 'ok');
}
$('#env-colado').addEventListener('input', () => preencherDoColado($('#env-campos-instalar'), $('#env-colado').value, $('#env-colado-msg'), 'vão para o seu morador'));
$('#env-colado2').addEventListener('input', () => preencherDoColado($('#env-campos'), $('#env-colado2').value, $('#env-colado2-msg'), 'preencha em Moradores'));

$('#chaves-seguir').addEventListener('click', () => {
  dados.colado = $('#env-colado').value;
  dados.valores = lerCampos($('#env-campos-instalar'));
  instalar();
});

// ---------- Passo 5: instalar ----------
// Etapas em linguagem de gente; o peso diz quanto cada uma vale na barra geral.
const ETAPAS = [
  { id: 'licenca', nome: 'Conferindo a chave da casa', peso: 2 },
  { id: 'preparar', nome: 'Preparando a casa', peso: 3 },
  { id: 'baixar', nome: 'Baixando a central da casa', det: 'O maior passo: cerca de 1 GB na primeira vez.', peso: 60 },
  { id: 'ligar', nome: 'Ligando a casa', peso: 5 },
  { id: 'esperar', nome: 'Esperando a central acordar', det: 'Na primeira vez ela se prepara por 1 a 3 minutos.', peso: 20 },
  { id: 'configurar', nome: 'Configurando a casa e os moradores', peso: 10 },
];
let progresso = {};
const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2).replace('.', ',')} GB` : `${Math.round(b / 1e6)} MB`);
function desenharEtapas() {
  $('#etapas').innerHTML = ETAPAS.map((e) => {
    const p = progresso[e.id] || {};
    let det = e.det || '';
    if (e.id === 'baixar' && p.estado === 'andando' && p.total) det = `${mb(p.baixado)} de ${mb(p.total)} até agora`;
    if (p.estado === 'feito') det = '';
    return `<li class="${p.estado || ''}"><span class="bola"></span><span><span class="nome">${esc(e.nome)}</span>${det && p.estado !== 'erro' ? `<span class="det">${esc(det)}</span>` : ''}</span></li>`;
  }).join('');
  // Barra geral: etapas feitas inteiras, a do download pela fração, esperar pelo tempo, as outras pela metade.
  const total = ETAPAS.reduce((s, e) => s + e.peso, 0);
  let feito = 0;
  for (const e of ETAPAS) {
    const p = progresso[e.id] || {};
    let f = p.estado === 'feito' ? 1 : 0;
    if (p.estado === 'andando') {
      if (e.id === 'baixar') f = p.fracao || 0;
      else if (e.id === 'esperar') f = Math.min(0.95, 1 - Math.exp(-(Date.now() - p.desde) / 60000));
      else f = 0.5;
    }
    feito += e.peso * f;
  }
  const pct = Math.round((feito / total) * 100);
  $('#progresso-barra').style.width = `${pct}%`;
  const atual = ETAPAS.find((e) => progresso[e.id]?.estado === 'andando');
  $('#progresso-texto').textContent = pct >= 100 ? 'Pronto.' : `${pct}%${atual ? ` · ${atual.nome}` : ''}`;
}
window.solar.ouvir('instalar:etapa', ({ id, estado, ...extra }) => {
  const antes = progresso[id] || {};
  progresso[id] = { ...antes, ...extra, estado, desde: antes.estado === estado ? antes.desde : Date.now() };
  desenharEtapas();
});
let relogioEtapas = null;

async function instalar() {
  irPara('instalar');
  progresso = {};
  desenharEtapas();
  clearInterval(relogioEtapas);
  relogioEtapas = setInterval(desenharEtapas, 2000);
  $('#registro').textContent = '';
  msg($('#instalar-msg'), '');
  $('#instalar-voltar').hidden = true;
  $('#instalar-abrir').hidden = true;
  const r = await chamar('instalar', dados);
  clearInterval(relogioEtapas);
  if (!r.ok) {
    const atual = ETAPAS.find((e) => progresso[e.id]?.estado === 'andando');
    if (atual) progresso[atual.id].estado = 'erro';
    $('#registro').closest('details').open = true;
  }
  desenharEtapas();
  if (r.ok) {
    msg($('#instalar-msg'), 'A casa está no ar.', 'ok');
    $('#instalar-abrir').hidden = false;
  } else {
    msg($('#instalar-msg'), r.mensagem, 'erro');
    $('#instalar-voltar').hidden = false;
  }
}
window.solar.ouvir('instalar:log', (t) => {
  for (const el of [$('#registro'), $('#logs')]) {
    if (el.offsetParent === null && el.id === 'logs') continue;
    el.textContent += t;
    el.scrollTop = el.scrollHeight;
  }
});
$('#instalar-voltar').addEventListener('click', () => irPara('chaves'));
$('#instalar-abrir').addEventListener('click', () => iniciar());

// ---------- Console ----------
let abaAtual = 'casa';
// Avançado agrupa a central (avancado), as chaves, a licença (sobre) e a documentação, em sub-abas.
const SUBABAS = [
  ['avancado', 'Central da casa'],
  ['chaves', 'Chaves'],
  ['sobre', 'Licença e versão'],
  ['docs', 'Documentação'],
];
let ultimaSubaba = 'avancado';
for (const [tela] of SUBABAS) {
  const nav = document.createElement('nav');
  nav.className = 'subabas';
  nav.innerHTML = SUBABAS.map(([id, nome]) => `<button data-subaba="${id}" class="${id === tela ? 'ativa' : ''}">${nome}</button>`).join('');
  document.querySelector(`.tela[data-tela="${tela}"]`).prepend(nav);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-subaba]');
  if (b) abrirAba(b.dataset.subaba);
});

async function abrirAba(aba) {
  abaAtual = aba;
  const sub = SUBABAS.some(([id]) => id === aba);
  if (sub) ultimaSubaba = aba;
  $$('.aba').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === (sub ? 'avancado' : aba)));
  $$('.tela').forEach((t) => (t.hidden = t.dataset.tela !== aba));
  await posicionarVista();
  if (aba === 'status') carregarStatus();
  if (aba === 'moradores') desenharMoradores(await chamar('moradores:ler'));
  if (aba === 'chaves') desenharCampos($('#env-campos'), await chamar('env:campos'));
  if (aba === 'docs' && !$('#docs').src) $('#docs').src = await chamar('docs:url');
  if (aba === 'sobre') desenharSobre();
  if (aba === 'casa' && !precisaEntrar) carregarCasa();
  if (aba === 'dispositivos') carregarDispositivos();
  if (aba === 'perfis') carregarPerfis();
  if (aba === 'rotinas') carregarRotinas();
  if (aba === 'integracoes') carregarIntegracoes();
}
// Avançado na lateral volta para a última sub-aba aberta.
$$('.aba').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.aba === 'avancado' ? ultimaSubaba : b.dataset.aba)));

// ---------- Casa (pelo Solar) ----------
// Textos de estado em linguagem de gente, por tipo de aparelho.
function textoEstado(i) {
  if (!i.disponivel) return 'Sem resposta';
  const e = i.estado;
  if (['light', 'switch', 'fan', 'input_boolean'].includes(i.dominio)) return e === 'on' ? (i.dominio === 'light' ? 'Acesa' : 'Ligado') : i.dominio === 'light' ? 'Apagada' : 'Desligado';
  if (i.dominio === 'lock') return { locked: 'Trancada', unlocked: 'Destrancada', locking: 'Trancando...', unlocking: 'Destrancando...', jammed: 'Travada' }[e] || e;
  if (i.dominio === 'cover') return { open: 'Aberta', closed: 'Fechada', opening: 'Abrindo...', closing: 'Fechando...' }[e] || e;
  if (i.dominio === 'scene' || i.dominio === 'script') return i.dominio === 'scene' ? 'Cena' : 'Rotina';
  if (i.dominio === 'binary_sensor') {
    const ligado = e === 'on';
    if (['door', 'window', 'opening', 'garage_door'].includes(i.classe)) return ligado ? 'Aberta' : 'Fechada';
    if (['motion', 'occupancy', 'presence'].includes(i.classe)) return ligado ? 'Movimento' : 'Parado';
    if (i.classe === 'moisture') return ligado ? 'Molhado' : 'Seco';
    return ligado ? 'Ligado' : 'Desligado';
  }
  if (i.dominio === 'media_player') return { playing: 'Tocando', paused: 'Pausado', idle: 'Parado', off: 'Desligado', on: 'Ligado' }[e] || e;
  if (i.dominio === 'vacuum') return { cleaning: 'Limpando', docked: 'Na base', returning: 'Voltando', idle: 'Parado', paused: 'Pausado' }[e] || e;
  if (i.dominio === 'climate') return e === 'off' ? 'Desligado' : 'Ligado';
  return e;
}
const ACIONAVEIS = ['light', 'switch', 'fan', 'input_boolean', 'scene', 'script', 'cover', 'lock', 'media_player', 'vacuum', 'climate'];
const ligado = (i) => i.disponivel && ['on', 'open', 'unlocked', 'playing', 'cleaning'].includes(i.estado) && !['binary_sensor', 'sensor'].includes(i.dominio);
function cartao(i) {
  const classes = ['cartao', ligado(i) ? 'ligado' : '', i.disponivel ? '' : 'indisponivel'].join(' ');
  if (i.dominio === 'sensor') {
    const n = Number(i.estado);
    const valor = i.disponivel ? (Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : i.estado) : '—';
    return `<div class="${classes}" data-id="${esc(i.id)}"><span class="nome">${esc(i.nome)}</span><span class="valor">${esc(valor)}<small>${esc(i.unidade)}</small></span></div>`;
  }
  const tag = ACIONAVEIS.includes(i.dominio) && i.disponivel && i.nivel !== 'ver' && !i.naPorta ? 'button' : 'div';
  // Fechadura que só abre na porta: o estado não diz nada; mostra a bateria e o que mais tiver.
  const texto = i.naPorta && i.disponivel ? (i.info || []).join(' · ') || '—' : textoEstado(i);
  return `<${tag} class="${classes}" data-id="${esc(i.id)}" data-dominio="${i.dominio}" data-estado="${esc(i.estado)}"><span class="nome">${esc(i.nome)}</span><span class="estado">${esc(texto)}</span></${tag}>`;
}
const itensCasa = new Map();
async function carregarCasa() {
  $('#casa-titulo').textContent = estado?.config?.casa || 'Casa';
  const r = await chamar('casa:painel');
  if (!r.ok) {
    $('#comodos').innerHTML = '';
    return msg($('#casa-msg'), precisaEntrar ? '' : `${r.mensagem} Se a casa acabou de ligar, espere um pouco.`, 'aviso');
  }
  msg($('#casa-msg'), '');
  itensCasa.clear();
  $('#casa-quem').innerHTML = r.moradores.map((m) => `<span class="${m.emCasa ? 'em-casa' : ''}" data-pessoa="${esc(m.id)}">${esc(m.nome)} · ${m.emCasa ? 'em casa' : 'fora'}</span>`).join('');
  $('#comodos').innerHTML = r.comodos.length
    ? r.comodos.map((c) => {
        c.itens.forEach((i) => itensCasa.set(i.id, i));
        return `<section class="comodo"><h3>${esc(c.nome)}</h3><div class="cartoes">${c.itens.map(cartao).join('')}</div></section>`;
      }).join('')
    : '<p class="vazio">Ainda não há aparelhos na casa. Eles aparecem aqui assim que forem adicionados.</p>';
}
// Aparelho que não está na tela mudou: a central acabou de ligar e ainda carregava os aparelhos, ou
// um aparelho foi adicionado. Recarrega a tela (uma vez por aparelho: o que a tela não mostra, como
// os internos da central, não recarrega de novo).
const semCartao = new Set();
let recarga = null;
function aparelhoNovo(id) {
  if (abaAtual !== 'casa' || precisaEntrar || semCartao.has(id)) return;
  semCartao.add(id);
  clearTimeout(recarga);
  recarga = setTimeout(carregarCasa, 1500);
}
// A conexão com a central caiu e voltou: redesenha a casa inteira.
window.solar.ouvir('casa:recarregar', () => {
  if (abaAtual !== 'casa' || precisaEntrar) return;
  clearTimeout(recarga);
  recarga = setTimeout(carregarCasa, 500);
});
window.solar.ouvir('casa:item', (i) => {
  if (i.dominio === 'person') {
    const el = document.querySelector(`[data-pessoa="${CSS.escape(i.id)}"]`);
    if (el) { const em = i.estado === 'home'; el.className = em ? 'em-casa' : ''; el.textContent = `${i.nome} · ${em ? 'em casa' : 'fora'}`; }
    return;
  }
  const el = document.querySelector(`.cartao[data-id="${CSS.escape(i.id)}"]`);
  if (!el) return aparelhoNovo(i.id);
  i.nome = itensCasa.get(i.id)?.nome || i.nome;
  itensCasa.set(i.id, i);
  el.outerHTML = cartao(i);
});
$('#comodos').addEventListener('click', async (e) => {
  const b = e.target.closest('button.cartao');
  if (!b) return;
  if (b.dataset.dominio === 'lock' && b.dataset.estado === 'locked' && !confirm('Destrancar a porta?')) return;
  b.classList.add('esperando');
  const r = await chamar('casa:comando', b.dataset.id);
  b.classList.remove('esperando');
  if (!r.ok) msg($('#casa-msg'), r.mensagem, 'erro');
});

// A interface da central (HA) é uma vista do próprio programa, sobre a área da aba Avançado.
// ---------- Dispositivos e permissões ----------
const NIVEL_ROTULO = { oculto: 'Não vê', ver: 'Só vê', controlar: 'Controla' };
const NIVEIS = ['oculto', 'ver', 'controlar'];
let disp = null; // o que veio do programa
let perm = null; // cópia em edição: { conjuntos, perfis: { id: {...} }, moradores: { id: { conjuntos, regras } | null } }
let alvo = '';   // '' (só a lista), 'm:<id>' (morador), 'p:<perfil>' ou 'c:<id>' (conjunto)
const moradorDe = (id) => disp.moradores.find((m) => m.id === id);
const perfilDe = (id) => disp.perfis.find((p) => p.id === id);
// Morador sem regras próprias (null) segue o padrão do perfil.
const seguePerfil = (id) => !perm.moradores[id];
const regrasEfetivas = (id) => perm.moradores[id] || perm.perfis[moradorDe(id)?.perfil] || { conjuntos: [], regras: {} };
let agrupar = 'tipo'; // 'tipo' (luzes por último) ou 'comodo'
const tipoDe = (dominio) => disp.tipos.find((t) => t.dominios.includes(dominio))?.id || 'outros';

// Mesma conta do programa (permissoes.mjs), só para mostrar na tela o que fica valendo.
function nivelEfetivo(moradorId, item) {
  const m = regrasEfetivas(moradorId);
  const deQuem = seguePerfil(moradorId) ? `perfil ${perfilDe(moradorDe(moradorId)?.perfil)?.nome || ''}` : 'deste morador';
  const chaves = [item.id, item.comodo ? `area:${item.comodo}` : null, `tipo:${tipoDe(item.dominio)}`, '*'].filter(Boolean);
  for (const k of chaves) {
    if (m.regras[k]) return { nivel: m.regras[k], de: deQuem };
    const achados = m.conjuntos.map((id) => perm.conjuntos.find((c) => c.id === id)).filter((c) => c?.regras?.[k]);
    if (achados.length) {
      const c = achados.reduce((a, b) => (NIVEIS.indexOf(b.regras[k]) > NIVEIS.indexOf(a.regras[k]) ? b : a));
      return { nivel: c.regras[k], de: c.nome };
    }
  }
  return { nivel: 'oculto', de: '' };
}
function regrasDoAlvo() {
  if (alvo.startsWith('m:')) return regrasEfetivas(alvo.slice(2)).regras;
  if (alvo.startsWith('p:')) return perm.perfis[alvo.slice(2)]?.regras;
  if (alvo.startsWith('c:')) return perm.conjuntos.find((c) => c.id === alvo.slice(2))?.regras;
  return null;
}
function seletor(chave) {
  const atual = regrasDoAlvo()[chave] || '';
  const travado = alvo.startsWith('m:') && seguePerfil(alvo.slice(2)) ? 'disabled' : '';
  return `<select data-regra="${esc(chave)}" ${travado}><option value="">Herdar</option>${NIVEIS.map((n) => `<option value="${n}" ${atual === n ? 'selected' : ''}>${NIVEL_ROTULO[n]}</option>`).join('')}</select>`;
}
function fica(item) {
  if (!alvo.startsWith('m:')) return '';
  const r = nivelEfetivo(alvo.slice(2), item);
  return `<span class="fica">Fica: ${NIVEL_ROTULO[r.nivel]}${r.de ? ` (${esc(r.de)})` : ''}</span>`;
}
// Grupos da lista: por tipo (na ordem de TIPOS, luzes por último) ou por cômodo. Cada grupo traz a
// chave da regra que vale para ele inteiro (tipo:<id> ou area:<id>).
function gruposDaLista() {
  const itens = disp.comodos.flatMap((c) => c.itens.map((i) => ({ ...i, comodoNome: c.id ? c.nome : '' })));
  if (agrupar === 'comodo')
    return disp.comodos.map((c) => ({ nome: c.nome, chave: c.id ? `area:${c.id}` : '', itens: itens.filter((i) => i.comodo === c.id) }));
  const grupos = [...disp.tipos, { id: 'outros', nome: 'Outros', dominios: [] }].map((t) => ({
    nome: t.nome,
    chave: t.id === 'outros' ? '' : `tipo:${t.id}`,
    itens: itens.filter((i) => tipoDe(i.dominio) === t.id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  }));
  return grupos.filter((g) => g.itens.length);
}
function desenharDispositivos() {
  $('#disp-acoes').hidden = !disp.admin;
  $$('#disp-agrupar button').forEach((b) => b.classList.toggle('ativo', b.dataset.agrupar === agrupar));
  const grupos = gruposDaLista();
  if (!grupos.length) {
    $('#disp-lista').innerHTML = '<p class="vazio">A casa ainda não tem aparelhos. Eles aparecem aqui assim que forem adicionados à central.</p>';
    return;
  }
  const comodoCol = (i) => `<span class="sub">${agrupar === 'tipo' ? esc(i.comodoNome || '—') : ''}</span>`;
  const cabeca = (ultima) => `<div class="disp-linha cabeca"><span>Aparelho</span><span>${agrupar === 'tipo' ? 'Cômodo' : ''}</span><span>Estado</span><span>${ultima}</span><span></span></div>`;
  if (!alvo) {
    $('#disp-lista').innerHTML =
      cabeca('Acesso') +
      grupos
        .map(
          (g) => `
        <section class="disp-comodo">
          <div class="disp-linha comodo-linha"><span>${esc(g.nome)}</span><span></span><span></span><span></span><span></span></div>
          ${g.itens.map((i) => `<div class="disp-linha"><span>${esc(i.nome)}</span>${comodoCol(i)}<span class="sub">${esc(textoEstado(i))}</span><span class="nivel ${i.nivel}">${NIVEL_ROTULO[i.nivel]}</span><span></span></div>`).join('')}
        </section>`,
        )
        .join('');
    return;
  }
  $('#disp-lista').innerHTML =
    cabeca('Regra') +
    `<div class="disp-linha todos"><span>Todos os aparelhos da casa</span><span></span><span></span>${seletor('*')}<span></span></div>` +
    grupos
      .map(
        (g) => `
      <section class="disp-comodo">
        <div class="disp-linha comodo-linha"><span>${esc(g.nome)}</span><span></span><span></span>${g.chave ? seletor(g.chave) : '<span></span>'}<span></span></div>
        ${g.itens.map((i) => `<div class="disp-linha"><span>${esc(i.nome)}</span>${comodoCol(i)}<span class="sub">${esc(textoEstado(i))}</span>${seletor(i.id)}${fica(i)}</div>`).join('')}
      </section>`,
      )
      .join('');
}
$('#disp-agrupar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-agrupar]');
  if (!b) return;
  agrupar = b.dataset.agrupar;
  desenharDispositivos();
});
function desenharAlvos() {
  const opcoes = ['<option value="">Ninguém (só ver a lista)</option>'];
  if (disp.moradores.length) opcoes.push(`<optgroup label="Moradores">${disp.moradores.map((m) => `<option value="m:${esc(m.id)}">${esc(m.nome)}</option>`).join('')}</optgroup>`);
  opcoes.push(`<optgroup label="Perfis (padrão)">${disp.perfis.map((p) => `<option value="p:${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</optgroup>`);
  if (perm.conjuntos.length) opcoes.push(`<optgroup label="Conjuntos">${perm.conjuntos.map((c) => `<option value="c:${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</optgroup>`);
  $('#disp-alvo').innerHTML = opcoes.join('');
  $('#disp-alvo').value = alvo;
  const caixa = $('#disp-conjuntos');
  const checks = (lista) =>
    `<div class="checks">${perm.conjuntos.map((c) => `<label><input type="checkbox" data-conjunto="${esc(c.id)}" ${lista.includes(c.id) ? 'checked' : ''}>${esc(c.nome)}</label>`).join('') || '<span class="sub">Nenhum conjunto criado.</span>'}</div>`;
  if (alvo.startsWith('m:') && seguePerfil(alvo.slice(2))) {
    const p = perfilDe(moradorDe(alvo.slice(2))?.perfil);
    caixa.hidden = false;
    caixa.innerHTML = `<b>Segue o padrão do perfil ${esc(p?.nome || '')}</b> <small>Mudou o perfil em Perfis, muda para ele também.</small>
      <div class="checks"><button id="morador-personalizar">Personalizar só para este morador</button></div>`;
  } else if (alvo.startsWith('p:')) {
    const p = perfilDe(alvo.slice(2));
    const quem = disp.moradores.filter((m) => m.perfil === p.id && seguePerfil(m.id)).map((m) => m.nome);
    caixa.hidden = false;
    caixa.innerHTML = `<b>Padrão do perfil ${esc(p.nome)}</b> <small>Quem segue: ${quem.length ? esc(quem.join(', ')) : 'ninguém ainda'}.</small>${checks(perm.perfis[p.id].conjuntos)}`;
  } else if (alvo.startsWith('m:')) {
    const m = perm.moradores[alvo.slice(2)];
    caixa.hidden = false;
    caixa.innerHTML = `<div class="checks"><button id="morador-padrao">Voltar ao padrão do perfil</button></div><b>Conjuntos deste morador</b> <small>O nível mais alto entre os conjuntos vale; as regras abaixo são exceções só dele.</small>
      <div class="checks">${perm.conjuntos.map((c) => `<label><input type="checkbox" data-conjunto="${esc(c.id)}" ${m.conjuntos.includes(c.id) ? 'checked' : ''}>${esc(c.nome)}</label>`).join('') || '<span class="sub">Nenhum conjunto criado.</span>'}</div>`;
  } else if (alvo.startsWith('c:')) {
    const c = perm.conjuntos.find((x) => x.id === alvo.slice(2));
    const quem = [
      ...disp.moradores.filter((m) => regrasEfetivas(m.id).conjuntos.includes(c.id)).map((m) => m.nome),
      ...disp.perfis.filter((p) => perm.perfis[p.id].conjuntos.includes(c.id)).map((p) => `perfil ${p.nome}`),
    ];
    caixa.hidden = false;
    caixa.innerHTML = `<div class="checks"><label>Nome<input id="conjunto-renomear" class="curto" value="${esc(c.nome)}"></label>
      <button id="conjunto-apagar">Apagar conjunto</button></div>
      <small>Quem tem este conjunto: ${quem.length ? esc(quem.join(', ')) : 'ninguém ainda'}.</small>`;
  } else caixa.hidden = true;
}
function guardarPermissoes(r) {
  disp = r;
  if (!r.admin) return;
  perm = {
    conjuntos: structuredClone(r.conjuntos),
    perfis: Object.fromEntries(r.perfis.map((p) => [p.id, { conjuntos: [...p.conjuntos], regras: { ...p.regras } }])),
    moradores: Object.fromEntries(r.moradores.map((m) => [m.id, m.proprio ? structuredClone(m.proprio) : null])),
  };
}
async function carregarDispositivos() {
  msg($('#disp-msg'), '');
  const r = await chamar('dispositivos:ler');
  if (!r.ok) {
    $('#disp-lista').innerHTML = '';
    return msg($('#disp-msg'), r.mensagem, 'aviso');
  }
  guardarPermissoes(r);
  $('#disp-editor').hidden = !r.admin;
  $('#disp-sub').textContent = r.admin
    ? 'Você vê todos os aparelhos. Escolha um morador ou um conjunto para dizer o que cada um vê e comanda.'
    : 'Os aparelhos que você pode ver. "Controla": você liga e desliga; "Só vê": você acompanha o estado.';
  if (r.admin) {
    const existe = { m: (id) => id in perm.moradores, p: (id) => id in perm.perfis, c: (id) => perm.conjuntos.some((c) => c.id === id) };
    if (alvo && !existe[alvo[0]]?.(alvo.slice(2))) alvo = '';
    desenharAlvos();
  } else alvo = '';
  desenharDispositivos();
}
$('#disp-alvo').addEventListener('change', () => {
  alvo = $('#disp-alvo').value;
  desenharAlvos();
  desenharDispositivos();
});
$('#disp-lista').addEventListener('change', (e) => {
  const s = e.target.closest('select[data-regra]');
  if (!s) return;
  const regras = regrasDoAlvo();
  if (s.value) regras[s.dataset.regra] = s.value;
  else delete regras[s.dataset.regra];
  desenharDispositivos();
});
$('#disp-conjuntos').addEventListener('change', (e) => {
  const cb = e.target.closest('[data-conjunto]');
  const dono = alvo.startsWith('m:') ? perm.moradores[alvo.slice(2)] : alvo.startsWith('p:') ? perm.perfis[alvo.slice(2)] : null;
  if (cb && dono) {
    const m = dono;
    m.conjuntos = cb.checked ? [...new Set([...m.conjuntos, cb.dataset.conjunto])] : m.conjuntos.filter((x) => x !== cb.dataset.conjunto);
    desenharDispositivos();
  }
  if (e.target.id === 'conjunto-renomear') {
    const c = perm.conjuntos.find((x) => x.id === alvo.slice(2));
    if (c && e.target.value.trim()) c.nome = e.target.value.trim();
    desenharAlvos();
  }
});
$('#disp-conjuntos').addEventListener('click', (e) => {
  if (e.target.id === 'morador-personalizar' || e.target.id === 'morador-padrao') {
    const id = alvo.slice(2);
    perm.moradores[id] = e.target.id === 'morador-padrao' ? null : structuredClone(regrasEfetivas(id));
    desenharAlvos();
    desenharDispositivos();
    return msg($('#disp-msg'), 'Clique em Salvar permissões para valer.', 'aviso');
  }
  if (e.target.id !== 'conjunto-apagar') return;
  const id = alvo.slice(2);
  perm.conjuntos = perm.conjuntos.filter((c) => c.id !== id);
  for (const m of [...Object.values(perm.moradores), ...Object.values(perm.perfis)].filter(Boolean)) m.conjuntos = m.conjuntos.filter((x) => x !== id);
  alvo = '';
  desenharAlvos();
  desenharDispositivos();
  msg($('#disp-msg'), 'Conjunto apagado. Clique em Salvar permissões para valer.', 'aviso');
});
$('#conjunto-criar').addEventListener('click', () => {
  const nome = $('#conjunto-nome').value.trim();
  if (!nome) return msg($('#disp-msg'), 'Dê um nome para o conjunto.', 'erro');
  const id = `${nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'conjunto'}-${Math.random().toString(36).slice(2, 6)}`;
  perm.conjuntos.push({ id, nome, regras: {} });
  $('#conjunto-nome').value = '';
  alvo = `c:${id}`;
  desenharAlvos();
  desenharDispositivos();
});
$('#disp-salvar').addEventListener('click', async () => {
  msg($('#disp-msg'), 'Salvando...');
  const r = await chamar('permissoes:salvar', perm);
  msg($('#disp-msg'), r.mensagem, r.ok ? 'ok' : 'erro');
  if (r.ok) carregarDispositivos();
});

// ---------- Integrações ----------
// Por enquanto a Tuya; cada marca é um cartão com o estado e o botão de conectar.
let tuyaFluxo = null;
// Com o QR code na tela, pergunta a cada 5 s se o app já leu; leu, conclui sozinho. Para em 5 min
// (o QR code da Tuya vence) e ao sair do passo.
let tuyaVigia = null;
function tuyaVigiar() {
  clearInterval(tuyaVigia);
  const inicio = Date.now();
  $('#tuya-esperando').textContent = 'Esperando o app...';
  tuyaVigia = setInterval(async () => {
    if (!tuyaFluxo || $('[data-tuya-passo=qr]').hidden) return clearInterval(tuyaVigia);
    if (Date.now() - inicio > 5 * 60e3) {
      clearInterval(tuyaVigia);
      $('#tuya-esperando').textContent = 'O QR code pode ter vencido. Se já confirmou no app, clique no botão; senão, cancele e conecte de novo.';
      return;
    }
    const r = await chamar('integracoes:tuya:lido', tuyaFluxo);
    if (r.ok && r.lido) {
      clearInterval(tuyaVigia);
      tuyaConcluir();
    }
  }, 5000);
}
async function carregarIntegracoes() {
  msg($('#integ-msg'), '');
  const r = await chamar('integracoes:ler');
  if (!r.ok) return msg($('#integ-msg'), r.mensagem, 'aviso');
  const contas = r.tuya.contas;
  const ok = contas.some((c) => c.estado === 'loaded');
  $('#integ-lista').innerHTML = `<section class="perfil-cartao">
      <h3>Tuya (Smart Life)</h3>
      <p class="sub">Lâmpadas, tomadas, fechaduras, pote de ração e outros aparelhos que usam o app Smart Life ou Tuya Smart.</p>
      ${contas.length
        ? contas.map((c) => `<div class="integ-conta"><span class="integ-estado ${c.estado === 'loaded' ? 'ok' : ''}">Conectada: ${esc(c.nome || 'conta')}${c.estado === 'loaded' ? '' : ' (com problema)'}</span><button data-desconectar="${esc(c.id)}" data-nome="${esc(c.nome || 'conta')}">Desconectar</button></div>`).join('')
        : '<p class="integ-estado">Não conectada</p>'}
      <div class="acoes esquerda"><button id="tuya-comecar" class="${contas.length ? '' : 'primario'}">${contas.length ? 'Conectar outra conta' : 'Conectar'}</button></div>
    </section>
    <section class="perfil-cartao"><h3>Xiaomi e impressora 3D Bambu Lab</h3><p class="sub">Em breve.</p></section>`;
}
function tuyaPasso(qual) {
  $$('[data-tuya-passo]').forEach((d) => (d.hidden = d.dataset.tuyaPasso !== qual));
}
function tuyaFechar() {
  clearInterval(tuyaVigia);
  $('#tuya-assistente').hidden = true;
  $('#integ-lista').hidden = false;
  tuyaFluxo = null;
}
window.solar.ouvir('integracao:andamento', (t) => ($('#tuya-andamento').textContent = t));
$('#integ-lista').addEventListener('click', async (e) => {
  const d = e.target.closest('[data-desconectar]');
  if (d) {
    if (!confirm(`Desconectar a conta "${d.dataset.nome}" da Tuya? Os aparelhos dela somem do Solar (nada muda no app). Dá para conectar de novo depois.`)) return;
    d.disabled = true;
    msg($('#integ-msg'), 'Desconectando...');
    const r = await chamar('integracoes:desconectar', d.dataset.desconectar);
    await carregarIntegracoes();
    return msg($('#integ-msg'), r.ok ? 'Tuya desconectada.' : r.mensagem, r.ok ? 'ok' : 'erro');
  }
  if (e.target.id !== 'tuya-comecar') return;
  $('#integ-lista').hidden = true;
  $('#tuya-assistente').hidden = false;
  msg($('#tuya-msg'), '');
  $('#tuya-andamento').textContent = 'Preparando a central...';
  tuyaPasso('preparar');
  const r = await chamar('integracoes:tuya:comecar');
  if (!r.ok) return msg($('#tuya-msg'), r.mensagem, 'erro');
  tuyaFluxo = r.fluxo;
  if (r.qr) {
    $('#tuya-qr').src = r.qr;
    tuyaPasso('qr');
    return tuyaVigiar();
  }
  if (r.aviso) msg($('#tuya-msg'), r.aviso, 'aviso');
  $('#tuya-codigo').value = '';
  tuyaPasso('codigo');
  $('#tuya-codigo').focus();
});
$('#tuya-enviar-codigo').addEventListener('click', async () => {
  const codigo = $('#tuya-codigo').value.trim();
  if (!codigo) return msg($('#tuya-msg'), 'Cole o código de usuário do app.', 'erro');
  msg($('#tuya-msg'), 'Pedindo o QR code à Tuya...');
  const r = await chamar('integracoes:tuya:codigo', tuyaFluxo, codigo);
  if (!r.ok) return msg($('#tuya-msg'), r.mensagem, 'erro');
  msg($('#tuya-msg'), '');
  $('#tuya-qr').src = r.qr;
  tuyaPasso('qr');
  tuyaVigiar();
});
$('#tuya-confirmar').addEventListener('click', () => tuyaConcluir());
let concluindo = false;
async function tuyaConcluir() {
  if (concluindo) return;
  concluindo = true;
  try {
    await tuyaConcluirAgora();
  } finally {
    concluindo = false;
  }
}
async function tuyaConcluirAgora() {
  clearInterval(tuyaVigia);
  $('#tuya-esperando').textContent = 'O app confirmou. Trazendo os aparelhos...';
  msg($('#tuya-msg'), 'Conferindo com a Tuya e trazendo os aparelhos (cerca de 30 segundos)...');
  const r = await chamar('integracoes:tuya:confirmar', tuyaFluxo);
  if (r.qr) $('#tuya-qr').src = r.qr;
  if (!r.ok) {
    if (r.qr) tuyaVigiar(); // QR code novo: volta a esperar o app
    return msg($('#tuya-msg'), r.mensagem, 'aviso');
  }
  tuyaFechar();
  await carregarIntegracoes();
  msg($('#integ-msg'), r.aviso || 'Tuya conectada! Os aparelhos aparecem em Casa e em Dispositivos (pode levar um minuto).', r.aviso ? 'aviso' : 'ok');
}
$('#tuya-cancelar').addEventListener('click', async () => {
  if (tuyaFluxo) await chamar('integracoes:cancelar', tuyaFluxo);
  tuyaFechar();
});

// ---------- Rotinas: blueprints do pacote, configurados pela tela ----------
// O formulário de cada rotina sai dos campos do blueprint (seções, aparelhos, horários, números...).
let rotinas = null;
const tipoCampo = (def) => Object.keys(def.selector || {})[0] || '';
const dominiosDo = (def) => {
  const f = def.selector?.entity?.filter;
  const lista = (Array.isArray(f) ? f : f ? [f] : []).flatMap((x) => [].concat(x.domain || []));
  return lista;
};
const textoRico = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function campoRotina(chave, def, valores) {
  if (def.input) {
    // Seção: agrupa campos (recolhida se o blueprint pede).
    return `<details class="grupo" ${def.collapsed ? '' : 'open'}><summary>${esc(def.name || chave)}</summary>
      ${def.description ? `<p class="sub">${textoRico(def.description)}</p>` : ''}
      ${Object.entries(def.input).map(([k, d]) => campoRotina(k, d, valores)).join('')}</details>`;
  }
  const v = valores && chave in valores ? valores[chave] : def.default;
  const tipo = tipoCampo(def);
  const ajuda = def.description ? `<small>${textoRico(def.description)}</small>` : '';
  const rotulo = `<b>${esc(def.name || chave)}</b>`;
  const attr = `data-campo="${esc(chave)}" data-tipo="${tipo}"`;
  if (tipo === 'entity') {
    const doms = dominiosDo(def);
    const ops = rotinas.opcoes.filter((o) => !doms.length || doms.includes(o.id.split('.')[0]));
    if (def.selector.entity.multiple) {
      const marcados = new Set([].concat(v || []));
      return `<div class="campo" ${attr} data-multiplo>${rotulo}${ajuda}<div class="checks aparelhos">${
        ops.map((o) => `<label><input type="checkbox" value="${esc(o.id)}" ${marcados.has(o.id) ? 'checked' : ''}>${esc(o.nome)}</label>`).join('') || '<span class="sub">Nenhum aparelho deste tipo na casa.</span>'
      }</div></div>`;
    }
    return `<div class="campo" ${attr}>${rotulo}${ajuda}<select><option value="">(nenhum)</option>${ops.map((o) => `<option value="${esc(o.id)}" ${o.id === v ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></div>`;
  }
  if (tipo === 'number') {
    const n = def.selector.number || {};
    return `<div class="campo" ${attr}>${rotulo}${ajuda}<input type="number" min="${n.min ?? ''}" max="${n.max ?? ''}" step="${n.step ?? 1}" value="${esc(v ?? '')}"> ${esc(n.unit_of_measurement || '')}</div>`;
  }
  if (tipo === 'time') return `<div class="campo" ${attr}>${rotulo}${ajuda}<input type="time" step="1" value="${esc(v || '')}"></div>`;
  if (tipo === 'boolean') return `<div class="campo checks" ${attr}><label><input type="checkbox" ${v ? 'checked' : ''}>${esc(def.name || chave)}</label>${ajuda}</div>`;
  if (tipo === 'duration') {
    const d = v || {};
    const min = (d.hours || 0) * 60 + (d.minutes || 0);
    return `<div class="campo" ${attr}>${rotulo}${ajuda}<input type="number" min="0" data-parte="min" value="${min}" style="width:90px"> min <input type="number" min="0" max="59" data-parte="seg" value="${d.seconds || 0}" style="width:90px"> s</div>`;
  }
  if (tipo === 'action') {
    // Simples: avisar os administradores pela assistente. Outra ação (feita em Avançado) fica como está.
    const lista = [].concat(v || []);
    const aviso = lista.length === 1 && lista[0]?.action === 'script.solar_avisar';
    if (lista.length && !aviso) return `<div class="campo" ${attr} data-manter='${esc(JSON.stringify(lista))}'>${rotulo}<small>Configurado na central (Avançado); fica como está.</small></div>`;
    return `<div class="campo" ${attr}>${rotulo}<div class="checks"><label><input type="checkbox" ${aviso ? 'checked' : ''}>Avisar os administradores pela assistente</label></div>
      <input type="text" data-parte="texto" placeholder="Mensagem" value="${esc(aviso ? lista[0].data?.texto || '' : '')}"></div>`;
  }
  if (tipo === 'text') return `<div class="campo" ${attr}>${rotulo}${ajuda}<input type="text" value="${esc(v ?? '')}"></div>`;
  return `<div class="campo" ${attr} data-manter='${esc(JSON.stringify(v ?? null))}'>${rotulo}<small>Campo ajustável só em Avançado.</small></div>`;
}
function valoresDoForm(form) {
  const valores = {};
  for (const c of form.querySelectorAll('.campo[data-campo]')) {
    const k = c.dataset.campo;
    if (c.dataset.manter !== undefined) {
      const m = JSON.parse(c.dataset.manter);
      if (m !== null) valores[k] = m;
      continue;
    }
    const tipo = c.dataset.tipo;
    if (tipo === 'entity') valores[k] = 'multiplo' in c.dataset ? [...c.querySelectorAll('input:checked')].map((i) => i.value) : c.querySelector('select').value;
    else if (tipo === 'number') { const n = c.querySelector('input').value; if (n !== '') valores[k] = Number(n); }
    else if (tipo === 'time') { const t = c.querySelector('input').value; if (t) valores[k] = t.length === 5 ? t + ':00' : t; }
    else if (tipo === 'boolean') valores[k] = c.querySelector('input').checked;
    else if (tipo === 'duration') {
      const min = Number(c.querySelector('[data-parte=min]').value || 0);
      valores[k] = { hours: Math.floor(min / 60), minutes: min % 60, seconds: Number(c.querySelector('[data-parte=seg]').value || 0) };
    } else if (tipo === 'action') {
      const texto = c.querySelector('[data-parte=texto]').value.trim();
      valores[k] = c.querySelector('input[type=checkbox]').checked && texto ? [{ action: 'script.solar_avisar', data: { texto, para: 'admins' } }] : [];
    } else if (tipo === 'text') valores[k] = c.querySelector('input').value;
  }
  return valores;
}
async function carregarRotinas() {
  msg($('#rotinas-msg'), 'Lendo as rotinas da central...');
  const r = await chamar('rotinas:ler');
  if (!r.ok) return msg($('#rotinas-msg'), r.mensagem, 'erro');
  msg($('#rotinas-msg'), '');
  rotinas = r;
  $('#rotinas-lista').innerHTML = r.rotinas.length
    ? r.rotinas.map((t) => {
        const estado = t.dominio === 'script' ? (t.configurada ? 'Pronta (em Casa)' : 'Não configurada') : !t.configurada ? 'Não configurada' : t.ligada ? 'Ligada' : 'Desligada';
        return `<section class="perfil-cartao" data-rotina="${esc(t.id)}">
          <div class="rotina-topo"><h3>${esc(t.nome)}</h3><span class="rotina-estado ${t.ligada ? 'ok' : ''}">${estado}</span>
            ${t.dominio === 'automation' && t.configurada ? `<button data-rotina-ligar="${t.ligada ? '0' : '1'}">${t.ligada ? 'Desligar' : 'Ligar'}</button>` : ''}</div>
          <div class="rotina-desc">${String(t.descricao).split(/\n\s*\n/).map((p) => `<p>${textoRico(p)}</p>`).join('')}</div>
          <details class="rotina-form" ${t.configurada ? '' : ''}><summary>${t.configurada ? 'Ajustar' : 'Configurar'}</summary>
            <form>${Object.entries(t.campos).map(([k, d]) => campoRotina(k, d, t.valores)).join('')}
              <p class="msg" data-rotina-msg></p>
              <div class="acoes esquerda"><button type="submit" class="primario">${t.dominio === 'script' ? 'Salvar' : 'Salvar e ligar'}</button></div>
            </form></details>
        </section>`;
      }).join('')
    : '<p class="vazio">Nenhuma rotina na central. A casa precisa de atualização?</p>';
}
$('#rotinas-lista').addEventListener('submit', async (e) => {
  e.preventDefault();
  const sec = e.target.closest('[data-rotina]');
  const t = rotinas.rotinas.find((x) => x.id === sec.dataset.rotina);
  const m = sec.querySelector('[data-rotina-msg]');
  msg(m, 'Salvando...');
  const r = await chamar('rotinas:salvar', { dominio: t.dominio, caminho: t.caminho, valores: valoresDoForm(e.target), ligada: true });
  msg(m, r.mensagem, r.ok ? 'ok' : 'erro');
  if (r.ok) setTimeout(carregarRotinas, 1200);
});
$('#rotinas-lista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rotina-ligar]');
  if (!b) return;
  const t = rotinas.rotinas.find((x) => x.id === b.closest('[data-rotina]').dataset.rotina);
  b.disabled = true;
  const r = await chamar('rotinas:ligar', t.entidade, b.dataset.rotinaLigar === '1');
  if (!r.ok) msg($('#rotinas-msg'), r.mensagem, 'erro');
  carregarRotinas();
});

// ---------- Perfis: o padrão de cada perfil ----------
async function carregarPerfis() {
  msg($('#perfis-msg'), '');
  const r = await chamar('dispositivos:ler');
  if (!r.ok || !r.admin) return msg($('#perfis-msg'), r.mensagem || 'Só um administrador mexe nos perfis.', 'aviso');
  guardarPermissoes(r);
  desenharPerfis();
}
function desenharPerfis() {
  $('#perfis-lista').innerHTML = disp.perfis
    .map((p) => {
      const meu = perm.perfis[p.id];
      const seguem = disp.moradores.filter((m) => m.perfil === p.id);
      const quem = seguem.map((m) => esc(m.nome) + (seguePerfil(m.id) ? '' : ' <small>(personalizado)</small>'));
      const excecoes = Object.keys(meu.regras).length;
      return `<section class="perfil-cartao" data-perfil="${esc(p.id)}">
        <h3>${esc(p.nome)}</h3>
        <p class="sub">${esc(p.descricao)}</p>
        <p><b>Conjuntos</b> <small>O nível mais alto entre os conjuntos vale.</small></p>
        <div class="checks">${perm.conjuntos.map((c) => `<label><input type="checkbox" data-perfil-conjunto="${esc(c.id)}" ${meu.conjuntos.includes(c.id) ? 'checked' : ''}>${esc(c.nome)}</label>`).join('') || '<span class="sub">Nenhum conjunto criado.</span>'}</div>
        <p class="sub">${excecoes ? `${excecoes} regra(s) aparelho por aparelho.` : 'Sem regras aparelho por aparelho.'} Moradores com este perfil: ${quem.length ? quem.join(', ') : 'nenhum'}.</p>
        <div class="acoes esquerda"><button data-perfil-ajustar="${esc(p.id)}">Ajustar aparelho por aparelho</button></div>
      </section>`;
    })
    .join('');
}
$('#perfis-lista').addEventListener('change', (e) => {
  const cb = e.target.closest('[data-perfil-conjunto]');
  if (!cb) return;
  const p = perm.perfis[cb.closest('[data-perfil]').dataset.perfil];
  const id = cb.dataset.perfilConjunto;
  p.conjuntos = cb.checked ? [...new Set([...p.conjuntos, id])] : p.conjuntos.filter((x) => x !== id);
});
$('#perfis-lista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-perfil-ajustar]');
  if (!b) return;
  // Guarda o que já foi marcado aqui antes de trocar de tela (Dispositivos recarrega do programa).
  const r = await chamar('permissoes:salvar', perm);
  if (!r.ok) return msg($('#perfis-msg'), r.mensagem, 'erro');
  alvo = `p:${b.dataset.perfilAjustar}`;
  abrirAba('dispositivos');
});
$('#perfis-salvar').addEventListener('click', async () => {
  msg($('#perfis-msg'), 'Salvando...');
  const r = await chamar('permissoes:salvar', perm);
  msg($('#perfis-msg'), r.ok ? 'Perfis salvos.' : r.mensagem, r.ok ? 'ok' : 'erro');
  if (r.ok) carregarPerfis();
});

// ---------- Entrar no Solar ----------
// Cada morador entra com o login dele. "casa:entrar" chega quando o acesso da casa caiu: aí só um
// administrador reconecta.
let precisaEntrar = false;
function mostrarLogin(texto = '', usuario = '') {
  precisaEntrar = true;
  chamar('vista:mostrar', null);
  $('#console').hidden = true;
  $('#login').hidden = false;
  $('#entrar-titulo').textContent = `Entrar · ${estado?.config?.casa || 'Solar'}`;
  msg($('#entrar-msg'), texto, texto ? 'aviso' : '');
  if (usuario && !$('#entrar-usuario').value) $('#entrar-usuario').value = usuario;
  ($('#entrar-usuario').value ? $('#entrar-senha') : $('#entrar-usuario')).focus();
}
window.solar.ouvir('casa:entrar', ({ usuario }) =>
  mostrarLogin('A casa precisa que um administrador entre de novo para reconectar.', usuario),
);
$('#entrar').addEventListener('submit', async (e) => {
  e.preventDefault();
  msg($('#entrar-msg'), 'Entrando...');
  const r = await chamar('sessao:entrar', { usuario: $('#entrar-usuario').value, senha: $('#entrar-senha').value });
  if (!r.ok) return msg($('#entrar-msg'), r.mensagem, 'erro');
  $('#entrar-senha').value = '';
  msg($('#entrar-msg'), '');
  precisaEntrar = false;
  iniciar();
});
$('#trocar-usuario').addEventListener('click', async () => {
  await chamar('sessao:sair');
  $('#entrar-usuario').value = '';
  iniciar();
});

async function posicionarVista() {
  if (abaAtual !== 'avancado' || precisaEntrar) return chamar('vista:mostrar', null);
  const r = $('#area-vista').getBoundingClientRect();
  return chamar('vista:mostrar', 'ha', { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
}
window.solar.ouvir('janela:redimensionou', () => posicionarVista());
window.addEventListener('resize', () => posicionarVista());

async function carregarStatus() {
  $('#servicos').innerHTML = '<tr><td colspan="3">Carregando...</td></tr>';
  const r = await chamar('pilha:status');
  if (r.erro) return ($('#servicos').innerHTML = `<tr><td colspan="3" class="erro">${esc(r.erro)}</td></tr>`);
  $('#servicos').innerHTML = r.servicos
    .map(
      (s) => `<tr>
        <td><b>${esc(s.nome)}</b><br><small>${esc(s.imagem)}</small></td>
        <td><span class="ponto ${s.estado === 'running' ? 'ok' : 'erro'}"></span>${esc(s.status)}</td>
        <td class="botoes">
          <button data-acao="logs" data-servico="${esc(s.nome)}">Registro</button>
          <button data-acao="reiniciar" data-servico="${esc(s.nome)}">Reiniciar</button>
          <button data-acao="${s.estado === 'running' ? 'parar' : 'subir'}" data-servico="${esc(s.nome)}">${s.estado === 'running' ? 'Parar' : 'Ligar'}</button>
        </td></tr>`,
    )
    .join('') || '<tr><td colspan="3">Nenhum serviço.</td></tr>';
}
$('#servicos').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-acao]');
  if (!b) return;
  b.disabled = true;
  const r = await chamar('pilha:acao', b.dataset.acao, b.dataset.servico);
  if (b.dataset.acao === 'logs') {
    $('#logs').hidden = false;
    $('#logs').textContent = r.saida;
    $('#logs').scrollTop = $('#logs').scrollHeight;
  }
  b.disabled = false;
  if (b.dataset.acao !== 'logs') carregarStatus();
});
$('#status-atualizar').addEventListener('click', carregarStatus);
$('#casa-atualizar').addEventListener('click', async () => {
  $('#logs').hidden = false;
  $('#logs').textContent = '';
  const r = await chamar('pilha:atualizar');
  $('#logs').textContent += r.ok ? '\nPronto.\n' : `\nErro: ${r.mensagem}\n`;
  carregarStatus();
});

$('#chaves-salvar').addEventListener('click', async () => {
  msg($('#chaves-msg'), 'Salvando...');
  const r = await chamar('env:salvar', { colado: $('#env-colado2').value, valores: lerCampos($('#env-campos')) });
  msg($('#chaves-msg'), r.mensagem, r.ok ? 'ok' : 'erro');
  if (r.ok) {
    $('#env-colado2').value = '';
    msg($('#env-colado2-msg'), '');
    desenharCampos($('#env-campos'), await chamar('env:campos'));
  }
});

// ---------- Moradores ----------
let camposMorador = [];
function cartaoMorador(m) {
  return `<details class="grupo morador" data-id="${esc(m.id || '')}" ${m.id ? '' : 'open'}>
    <summary>${esc(m.nome || 'Novo morador')} ${m.pessoa ? `<small>person.${esc(m.pessoa)}</small>` : ''}</summary>
    <div class="grade">
      ${camposMorador
        .map((c) => {
          const preenchido = (m.preenchidos || []).includes(c.chave);
          const ph = c.segredo && preenchido ? 'preenchido' : '';
          const bloqueado = c.chave === 'usuario_ha' && m.temLogin;
          if (c.chave === 'senha_ha' && m.temLogin) return '';
          // Segredo de outro morador: só ele preenche; aqui aparece só se está preenchido.
          if (c.segredo && !c.uso_unico && !m.eu) {
            const preenchido = (m.preenchidos || []).includes(c.chave);
            return `<label class="${c.multilinha ? 'largo' : ''}">${esc(c.rotulo)}<input disabled value="${preenchido ? 'Preenchido pelo morador' : ''}" placeholder="O morador preenche pelo link pessoal"><small>Só o próprio morador vê e muda.</small></label>`;
          }
          const campo = c.opcoes
            ? `<select data-campo="${c.chave}">${c.opcoes.map((o) => `<option value="${o.valor}" ${(m[c.chave] || 'morador') === o.valor ? 'selected' : ''} title="${esc(o.descricao)}">${esc(o.rotulo)}</option>`).join('')}</select>
               <small class="perfil-desc">${esc(c.opcoes.find((o) => o.valor === (m[c.chave] || 'morador'))?.descricao)}</small>`
            : bloqueado
            ? `<input data-campo="${c.chave}" value="${esc(m[c.chave])}" disabled title="Login já criado no Home Assistant">`
            : c.multilinha
            ? `<textarea data-campo="${c.chave}" rows="2" spellcheck="false" placeholder="${ph}">${esc(m[c.chave])}</textarea>`
            : `<input data-campo="${c.chave}" type="${c.segredo ? 'password' : 'text'}" value="${esc(m[c.chave])}" placeholder="${ph}" autocomplete="off" spellcheck="false">`;
          return `<label class="${c.multilinha ? 'largo' : ''}">${esc(c.rotulo)}${campo}${c.ajuda ? `<small>${esc(c.ajuda)}</small>` : ''}</label>`;
        })
        .join('')}
    </div>
    <div class="acoes esquerda"><button data-remover>Tirar da lista</button></div>
  </details>`;
}
function desenharMoradores(r) {
  camposMorador = r.campos;
  $('#moradores').innerHTML = r.moradores.map(cartaoMorador).join('');
}
const lerMoradoresDaTela = () =>
  $$('#moradores .morador').map((el) => ({
    id: el.dataset.id || undefined,
    ...Object.fromEntries([...el.querySelectorAll('[data-campo]')].map((i) => [i.dataset.campo, i.value])),
  }));
$('#morador-novo').addEventListener('click', () => {
  $('#moradores').insertAdjacentHTML('beforeend', cartaoMorador({}));
});
$('#moradores').addEventListener('change', (e) => {
  if (e.target.matches('select[data-campo=perfil]')) {
    const o = camposMorador.find((c) => c.chave === 'perfil').opcoes.find((x) => x.valor === e.target.value);
    e.target.parentElement.querySelector('.perfil-desc').textContent = o?.descricao || '';
  }
});
$('#moradores').addEventListener('click', (e) => {
  if (e.target.matches('[data-remover]')) e.target.closest('.morador').remove();
});
$('#moradores-salvar').addEventListener('click', async () => {
  msg($('#moradores-msg'), 'Salvando...');
  const r = await chamar('moradores:salvar', lerMoradoresDaTela());
  msg($('#moradores-msg'), r.mensagem, r.ok ? 'ok' : 'erro');
  if (r.ok) desenharMoradores(r);
});

async function desenharSobre() {
  estado = await chamar('estado');
  const c = estado.config || {};
  const l = c.licencaEstado || {};
  $('#sobre-info').innerHTML = `
    <p><b>Casa:</b> ${esc(c.casa)} · <b>Assistente:</b> ${esc(c.assistente)}</p>
    <p><b>Onde roda:</b> ${c.destino?.tipo === 'ssh' ? `${esc(c.destino.host)} (SSH)` : 'este computador'} · <b>HA:</b> ${esc(c.haUrl)}</p>
    <p><b>Licença:</b> ${esc(l.mensagem || 'ainda não conferida')} ${l.em ? `<small>(${new Date(l.em).toLocaleString('pt-BR')})</small>` : ''}</p>
    <p><b>Versão do Solar:</b> ${esc(estado.versao)}</p>`;
}
$('#licenca-conferir').addEventListener('click', async () => {
  await chamar('licenca:conferir');
  desenharSobre();
});
$('#casa-esquecer').addEventListener('click', async () => {
  if (await chamar('casa:esquecer')) location.reload();
});

function faixa(texto, tipo = '', botao) {
  const f = $('#faixa');
  f.hidden = !texto;
  f.className = `faixa ${tipo}`;
  f.innerHTML = esc(texto) + (botao ? ` <button id="faixa-botao">${esc(botao.rotulo)}</button>` : '');
  if (botao) $('#faixa-botao').addEventListener('click', botao.acao);
  posicionarVista();
}
window.solar.ouvir('licenca:estado', (l) => {
  if (l.estado === 'cortada' || l.estado === 'vencida') faixa(`${l.mensagem} A assistente parou; o Home Assistant segue funcionando.`, 'erro');
  else if (l.estado === 'sem_lista') faixa(l.mensagem, 'aviso');
  else faixa('');
});
window.solar.ouvir('atualizacao', (a) => {
  if (a.estado === 'pronta') faixa(`Versão ${a.versao} do Solar pronta.`, 'aviso', { rotulo: 'Reiniciar e atualizar', acao: () => chamar('atualizacao:instalar') });
});
window.solar.ouvir('casa:atualizando', (a) => faixa(a.texto || `Atualizando a casa para a versão ${a.para}...`, 'aviso'));
window.solar.ouvir('casa:ligando', () => faixa('Ligando a casa...', 'aviso'));
window.solar.ouvir('casa:ligada', (a) => {
  faixa(a.erro ? `A casa não ligou: ${a.erro}` : '', a.erro ? 'erro' : '');
  if (!a.erro && abaAtual === 'casa' && !precisaEntrar) carregarCasa();
});
window.solar.ouvir('casa:desligando', () => faixa('Desligando a casa...', 'aviso'));
window.solar.ouvir('casa:atualizada', (a) => faixa(a.erro ? `A atualização da casa falhou: ${a.erro}` : '', a.erro ? 'erro' : ''));

// ---------- Início ----------
async function iniciar() {
  estado = await chamar('estado');
  $('#local-dica').textContent = DICA_LOCAL[estado.plataforma] || '';
  const instalado = estado.config?.instalado;
  $('#instalador').hidden = instalado;
  $('#console').hidden = !instalado;
  if (!instalado) {
    if (estado.config?.casa) $('#casa-nome').value = estado.config.casa;
    if (estado.config?.assistente) $('#casa-assistente').value = estado.config.assistente;
    desenharCampos($('#env-campos-instalar'), await chamar('env:campos'));
    return irPara('licenca');
  }
  $('#login').hidden = true;
  const sessao = estado.config.sessao;
  if (!sessao) {
    $('#console').hidden = true;
    return mostrarLogin();
  }
  precisaEntrar = false;
  const admin = sessao.perfil === 'admin';
  $$('[data-admin]').forEach((b) => (b.hidden = !admin));
  $('#quem-sou').textContent = sessao.nome;
  $('#nome-casa').textContent = estado.config.casa || 'Solar';
  $('#rodape').textContent = `${estado.config.assistente || ''} · v${estado.versao}`;
  document.title = `Solar · ${estado.config.casa}`;
  await abrirAba('casa');
}
iniciar();
