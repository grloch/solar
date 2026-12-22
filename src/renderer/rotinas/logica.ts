import { t, LOCAL } from '../idioma';
// As regras da tela Rotinas, sem tela: horários, o que cada campo do blueprint oferece e o que fica gravado.
// O scripts/checar.mjs testa este arquivo direto.

export interface Opcao {
  id: string;
  nome: string;
  comodo: string;
  unidade?: string;
  fora?: boolean; // não entra nas listas: só aparece se a rotina já usa
  perfil?: boolean;
  banheiro?: boolean; // banheiro dos pets: só entra no campo dele
  pote?: boolean; // pote de ração: idem
  acoes: { id: string; nome: string }[];
  estados: { id: string; nome: string }[];
}
export interface Campo {
  name?: string;
  description?: string;
  default?: any;
  selector?: Record<string, any>;
  input?: Campos; // seção: agrupa campos
  collapsed?: boolean;
}
export type Campos = Record<string, Campo>;
export type Valores = Record<string, any>;

export interface Quem {
  id?: string;
  estado: 'casa' | 'fora';
}
export interface Quando {
  tipo: string;
  hora?: string;
  quem?: Quem[];
  espera?: number | string;
  id?: string;
  estado?: string;
  valor?: number | string;
}
export interface Faz {
  tipo: string;
  id?: string;
  acao?: string;
  brilho?: number | string;
  apagar?: string[];
  acender?: string[];
  texto?: string;
  para?: string[]; // quem recebe o aviso (moradores e perfis); sem ele, os administradores
  minutos?: number | string;
}
// O grupo do perfil Administrador: quem recebe um aviso novo, até a pessoa escolher outros.
export const GRUPO_ADMIN = 'group.solar_perfil_admin';
// Uma rotina montada na tela: quando, só se e o que fazer.
export interface Definicao {
  nome: string;
  quando: Quando[];
  se: { dias: string[]; quem: Quem[]; noite: boolean; de: string; ate: string };
  faz: Faz[];
}
export interface Rotina {
  id: string;
  dominio: string;
  caminho?: string;
  nome: string;
  descricao: string;
  campos: Campos;
  valores?: Valores | null;
  minha?: Definicao;
  configurada: boolean;
  faltam?: string[];
  entidade: string;
  ligada: boolean;
}
export interface Casa {
  rotinas: Rotina[];
  opcoes: Opcao[];
  todasAsLuzes: string;
  grupoTodos: string; // o grupo da central com todos os moradores e visitas
  esperaMinima: number;
  semPresenca?: string[]; // nomes de quem a casa não sabe se está em casa
  podeCadastrar?: boolean; // a tela Moradores existe neste computador
}

export const lista = (v: any): string[] => ([] as string[]).concat(v || []);

// ---------- Aparelhos para escolher ----------
export const ehPessoa = (o: Opcao) => o.id.startsWith('person.');
export const ehLuz = (id = '') => id.startsWith('light.');
export const opcaoDe = (casa: Casa, id?: string) => casa.opcoes.find((o) => o.id === id);
export const sumidos = (casa: Casa, ids: string[]) => ids.filter((id) => !opcaoDe(casa, id));
// Os desta casa e, dos que não entram nas listas, só os que a rotina já usa.
export const opcoesPara = (casa: Casa, usados: string[], serve: (o: Opcao) => boolean) => casa.opcoes.filter((o) => (!o.fora || usados.includes(o.id)) && serve(o));
// [[cômodo, aparelhos]], sem cômodo por último; se nenhum tem cômodo, um grupo só, sem título.
export function porComodo(ops: Opcao[]): [string, Opcao[]][] {
  const grupos = new Map<string, Opcao[]>();
  for (const o of ops) {
    const c = o.perfil ? t('Perfis') : ehPessoa(o) ? t('Moradores') : o.comodo;
    grupos.set(c, [...(grupos.get(c) || []), o]);
  }
  const todos = [...grupos].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, LOCAL));
  return todos.length > 1 ? todos.map(([c, l]) => [c || t('Sem cômodo'), l]) : todos;
}
export const ligaEDesliga = (o: Opcao) => o.acoes.some((a) => a.id === 'ligar') && o.acoes.some((a) => a.id === 'desligar');
// Só duas ações, ligar e desligar: vira uma chave em vez de uma lista.
export const soLigaDesliga = (acoes?: Opcao['acoes']) => acoes?.length === 2 && acoes[0].id === 'ligar' && acoes[1].id === 'desligar';
export const LUZ_LIGA = [{ id: 'ligar', nome: t('Acender') }, { id: 'desligar', nome: t('Apagar') }];

// Quem não tem celular cadastrado não conta como em casa: as rotinas de saída agem com a pessoa lá dentro.
export function avisoDePresenca(nomes: string[] = []): string {
  if (!nomes.length) return '';
  const quem = new Intl.ListFormat(LOCAL).format(nomes);
  return nomes.length === 1
    ? t('A casa não sabe quando {quem} está em casa, porque falta um celular válido no cadastro. Se os outros saírem, as rotinas podem apagar as luzes com {quem2} em casa.', { quem, quem2: quem })
    : t('A casa não sabe quando {quem} estão em casa, porque falta um celular válido no cadastro. Se os outros saírem, as rotinas podem apagar as luzes com eles em casa.', { quem });
}

// ---------- Horários ----------
export const DIA = 1440; // minutos
export const emMinutos = (h: string | undefined, padrao: number) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(h || '');
  return !m ? padrao : h!.startsWith('23:59:59') ? DIA : Number(m[1]) * 60 + Number(m[2]);
};
export const horaDe = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
// 24:00 não existe na central: o fim do dia é 23:59:59.
export const horaGravada = (min: number) => (min >= DIA ? '23:59:59' : `${horaDe(min)}:00`);
// A segunda ponta antes da primeira atravessa a meia-noite (22:00 até 06:00).
export const textoJanela = (de: number, ate: number) => (de === 0 && ate === DIA ? t('O dia todo') : ate < de ? t('Das {de} até {ate} do dia seguinte', { de: horaDe(de), ate: horaDe(ate) }) : t('Das {de} até {ate}', { de: horaDe(de), ate: horaDe(ate) }));
export const MENOR_JANELA = 30; // as duas pontas nunca ficam no mesmo horário
export function moverPonta(ponta: 'de' | 'ate', v: number, outra: number) {
  const max = ponta === 'de' ? DIA - 5 : DIA;
  v = Math.min(v, max);
  if (Math.abs(v - outra) >= MENOR_JANELA) return v;
  v = outra + (v >= outra ? MENOR_JANELA : -MENOR_JANELA);
  return v < 0 ? outra + MENOR_JANELA : v > max ? outra - MENOR_JANELA : v;
}
export const pegaMadrugada = (de: number, ate: number) => (de <= ate ? de <= 180 && ate > 180 : de <= 180 || ate > 180); // 3 da manhã

// ---------- Campos dos blueprints do pacote ----------
// Só os campos dos banheiros e dos potes pedem sensores que o próprio Solar cria (o do pote é um horário).
const doPet = (d: Campo): '' | 'banheiro' | 'pote' => {
  const f: any = [].concat(d.selector?.entity?.filter || []).find((x: any) => x.integration === 'template');
  return !f ? '' : f.device_class === 'timestamp' ? 'pote' : 'banheiro';
};
export const tipoCampo = (d: Campo) => Object.keys(d.selector || {})[0] || '';
export const dominiosDo = (d: Campo): string[] => [].concat(d.selector?.entity?.filter || []).flatMap((f: any) => lista(f.domain));
export const aceitaPessoas = (d: Campo) => dominiosDo(d).includes('person');
export const serveNoCampo = (casa: Casa, d: Campo) => {
  const doms = dominiosDo(d);
  const pet = doPet(d);
  if (pet) return (o: Opcao) => Boolean(o[pet]);
  return (o: Opcao) => !o.banheiro && !o.pote && o.id !== casa.grupoTodos && (!doms.length || doms.includes(o.id.split('.')[0]) || Boolean(o.perfil && doms.includes('person')));
};

// Os campos de aparelhos viram o quadro de três colunas. Grava sempre a lista, nunca "apagar todas": aparelho
// novo na casa começa em Manter como está. Rotina antiga com "apagar todas" abre com as luzes em Apagar (menos
// as de "nunca apagar") e vira lista ao salvar. Cada blueprint usa um nome por lugar; sem "apagar" (pacote
// antigo na casa), os campos aparecem um a um.
const LUGARES = { apagar: ['apagar'], acender: ['luzes_noite', 'luzes'], desligar: ['aparelhos_desligar', 'aparelhos'], ligar: ['aparelhos_noite', 'aparelhos_ligar'], brilho: ['brilho_noite', 'brilho'] };
export type Lugares = { apagar: string; acender: string; desligar?: string; ligar?: string; brilho?: string };
export function lugaresDo(campos: Campos): Lugares | null {
  const l = Object.fromEntries(Object.entries(LUGARES).map(([k, nomes]) => [k, nomes.find((n) => n in campos)]));
  return l.apagar && l.acender ? (l as Lugares) : null;
}
export const NO_QUADRO = ['apagar_todas', 'excecoes'];
// Pacote da casa que já aceita TV, tomada... além das luzes.
export const comOutros = (l: Lugares) => Boolean(l.desligar && l.ligar);
export const serveNoQuadro = (l: Lugares) => (o: Opcao) => (ehLuz(o.id) ? o.acoes.length > 0 : comOutros(l) && ligaEDesliga(o));
export const usadosNoQuadro = (l: Lugares, v: Valores) => [l.apagar, l.acender, l.desligar, l.ligar].flatMap((k) => (k ? lista(v[k]) : []));

export type Coluna = 'manter' | 'apagar' | 'acender';
export const colunaNoPacote = (l: Lugares, v: Valores, id: string): Coluna =>
  [l.acender, l.ligar].some((k) => k && lista(v[k]).includes(id)) ? 'acender' : [l.apagar, l.desligar].some((k) => k && lista(v[k]).includes(id)) ? 'apagar' : 'manter';
export function moverNoPacote(l: Lugares, v: Valores, id: string, para: Coluna): Valores {
  const novo = { ...v };
  for (const k of [l.apagar, l.acender, l.desligar, l.ligar]) if (k) novo[k] = lista(v[k]).filter((x) => x !== id);
  const k = para === 'manter' ? '' : ehLuz(id) ? l[para] : para === 'apagar' ? l.desligar : l.ligar;
  if (k) novo[k] = [...novo[k], id];
  return novo;
}

// O fim da janela de horário tem dois nomes nos blueprints.
export const fimDaJanela = (campos: Campos) => ('inicio' in campos ? ['fim', 'limite'].find((k) => k in campos) : undefined);
export const minutosDe = (d: any) => Math.ceil((d?.hours || 0) * 60 + (d?.minutes || 0) + (d?.seconds || 0) / 60);
export const duracao = (min: number) => ({ hours: Math.floor(min / 60), minutes: min % 60, seconds: 0 });
export const ehAviso = (v: any) => lista(v).length === 1 && v[0]?.action === 'script.solar_avisar';

// O que a tela mostra ao abrir, campo por campo: é exatamente o que será gravado na primeira mudança. O que
// saiu da casa fica de fora.
export function aoAbrir(casa: Casa, campos: Campos, gravados?: Valores | null): Valores {
  const v: Valores = {};
  const lido = (k: string) => (gravados && k in gravados ? gravados[k] : campos[k].default);
  const existe = (id: string) => Boolean(opcaoDe(casa, id));
  const l = lugaresDo(campos);
  const fim = fimDaJanela(campos);
  for (const [k, d] of Object.entries(campos)) {
    if (d.input) {
      Object.assign(v, aoAbrir(casa, d.input, gravados));
      continue;
    }
    const x = lido(k);
    const tipo = tipoCampo(d);
    if (tipo === 'entity') {
      if (!d.selector!.entity?.multiple) v[k] = x && existe(x) ? x : '';
      else if (aceitaPessoas(d) && casa.grupoTodos && lista(x).includes(casa.grupoTodos)) v[k] = [casa.grupoTodos];
      else if (doPet(d) && !gravados) v[k] = casa.opcoes.filter(serveNoCampo(casa, d)).map((o) => o.id); // começa com todos
      else v[k] = lista(x).filter((id) => existe(id) && serveNoCampo(casa, d)(opcaoDe(casa, id)!));
    } else if (tipo === 'number') v[k] = x ?? (d.selector!.number?.unit_of_measurement === '%' ? (d.selector!.number?.max ?? 100) : undefined);
    else if (tipo === 'time') v[k] = k === fim ? horaGravada(emMinutos(x, DIA)) : horaGravada(Math.min(emMinutos(x, 0), DIA - 5));
    else if (tipo === 'boolean') v[k] = Boolean(x);
    else if (tipo === 'duration') v[k] = duracao(Math.max(k === 'espera' ? casa.esperaMinima : 0, minutosDe(x)));
    else if (tipo === 'action') v[k] = x ? [].concat(x) : [];
    else if (tipo === 'text') v[k] = x ?? '';
    else v[k] = x;
    if (v[k] === undefined || v[k] === null) delete v[k]; // sem valor: a central usa o padrão ou diz o que falta
  }
  if (l) {
    const serve = serveNoQuadro(l);
    const daCasa = (k?: string) => (k ? lista(lido(k)).filter((id) => existe(id) && serve(opcaoDe(casa, id)!)) : []);
    const acender = daCasa(l.acender);
    const ligar = daCasa(l.ligar);
    const todas = Boolean(gravados) && 'apagar_todas' in campos && gravados!.apagar_todas !== false;
    const nunca = 'excecoes' in campos ? lista(lido('excecoes')) : [];
    const apagar = todas ? [...new Set([...daCasa(l.apagar), ...opcoesPara(casa, [], (o) => ehLuz(o.id) && serve(o)).map((o) => o.id).filter((id) => !nunca.includes(id))])] : daCasa(l.apagar);
    v[l.apagar] = apagar.filter((id) => !acender.includes(id));
    v[l.acender] = acender;
    if (l.desligar) v[l.desligar] = daCasa(l.desligar).filter((id) => !ligar.includes(id));
    if (l.ligar) v[l.ligar] = ligar;
    if ('apagar_todas' in campos) v.apagar_todas = false;
    if ('excecoes' in campos) v.excecoes = [];
  }
  return v;
}

// A rotina que a pessoa aciona (script) não roda sozinha: ligada quer dizer que aparece em Dispositivos.
export const estadoRotina = (item?: Rotina) =>
  item?.faltam?.length ? t('Revisar: aparelho saiu da casa')
  : !item?.configurada ? t('Não configurada')
  : item.dominio === 'script' ? (item.ligada ? t('Em Dispositivos') : t('Fora de Dispositivos'))
  : item.ligada ? t('Ligada') : t('Desligada');

// ---------- Rotinas montadas na tela ----------
export const rotinaVazia = (): Definicao => ({ nome: '', quando: [{ tipo: '' }], se: { dias: [], quem: [], noite: false, de: '', ate: '' }, faz: [{ tipo: 'aparelho' }] });
export const usadosNaMinha = (r: Definicao) => [...r.quando.map((q) => q.id), ...r.quando.flatMap((q) => q.quem || []).map((q) => q.id), ...r.se.quem.map((q) => q.id), ...r.faz.flatMap((f) => [f.id, ...(f.apagar || []), ...(f.acender || [])])].filter(Boolean) as string[];

// Muda um campo pelo caminho dele na rotina ("faz.0.id"). Trocar o tipo ou o aparelho limpa o que não serve mais.
export function mudarCampo(casa: Casa, r: Definicao, caminho: string, valor: any): Definicao {
  const novo = structuredClone(r);
  const partes = caminho.split('.');
  const campo = partes.pop()!;
  const alvo = partes.reduce<any>((o, k) => o[k], novo);
  alvo[campo] = valor;
  if (campo === 'tipo') {
    for (const k of Object.keys(alvo)) if (k !== 'tipo') delete alvo[k];
    if (valor === 'horario') alvo.hora = '07:00:00';
    if (valor === 'quadro') Object.assign(alvo, { apagar: [], acender: [], brilho: 100 });
    if (valor === 'presenca') alvo.quem = [{ estado: 'fora' }];
  }
  if (campo === 'id' && alvo.tipo) for (const k of ['estado', 'valor', 'acao', 'brilho']) delete alvo[k];
  // A chave já mostra um estado: o que se vê é o que fica gravado.
  if (campo === 'id' && alvo.tipo === 'aparelho' && partes[0] === 'faz' && soLigaDesliga(valor === casa.todasAsLuzes ? LUZ_LIGA : opcaoDe(casa, valor)?.acoes)) alvo.acao = 'ligar';
  if (ehLuz(alvo.id) && alvo.acao === 'ligar') alvo.brilho ??= 100;
  return novo;
}
export function porNaLista(r: Definicao, onde: string, item: object): Definicao {
  const novo = structuredClone(r);
  onde.split('.').reduce<any>((o, k) => o[k], novo).push(item);
  return novo;
}
export function tirarDaLista(r: Definicao, caminho: string): Definicao {
  const novo = structuredClone(r);
  const partes = caminho.split('.');
  const n = Number(partes.pop());
  partes.reduce<any>((o, k) => o[k], novo).splice(n, 1);
  return novo;
}
