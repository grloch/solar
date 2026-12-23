// Os aparelhos da casa, vivos: as telas Casa e Dispositivos mostram os mesmos dados (casa:painel) e recebem os
// mesmos avisos da central. Fica fora do React para os avisos e os comandos seguirem entre uma tela e outra.
import { useSyncExternalStore } from 'react';
import { SEM_MENSAGEM, chamar, limparErro, ouvir, type Mensagem, type Resposta } from '../solar';
import { LIGA_DESLIGA, PETS, ligado, type Comodo, type Item } from './aparelhos';
import { t } from '../idioma';

export interface Hora {
  quando: string;
  condicao: string;
  temperatura: number;
  chuva: number;
  vento?: number;
}
export interface Dia {
  quando: string;
  condicao: string;
  max: number;
  min: number;
  chuva: number;
  vento: number;
  nasce?: string | null; // o nascer e o pôr do sol do dia (ISO), calculados no main
  poe?: string | null;
}
export interface Previsao {
  condicao: string;
  temperatura: number;
  horas: Hora[];
  dias?: Dia[];
  umidade?: number | null;
  vento?: number | null;
  unidadeVento?: string;
  uv?: number | null;
  nasce?: string | null;
  poe?: string | null;
  noite?: boolean | null;
  em?: number | null;
  lugar?: string; // o local escolhido em Meu perfil (sem ele, o tempo é o da casa)
}
interface Painel extends Resposta {
  admin?: boolean;
  rede?: boolean;
  escondidos?: Item[];
  moradores: { id: string; nome: string; emCasa: boolean }[];
  comodos: Comodo[];
  listas?: number; // quantas listas de compras a pessoa vê
}

// Liga/desliga: o bloco muda na hora e espera a central confirmar até esse tempo (a nuvem das marcas demora).
export const ESPERA_MS = 20000;

class LojaCasa {
  itens = new Map<string, Item>();
  comodos: { id: string; nome: string; ids: string[] }[] = [];
  moradores: Painel['moradores'] = [];
  escondidos: Item[] = [];
  listas = 0;
  admin = false;
  rede = false; // a casa é cuidada por outro Solar
  carregada = false;
  msg: Mensagem = SEM_MENSAGEM;
  tempo: Previsao | null = null;
  esperando = new Set<string>(); // comando a caminho
  petOcupado = false;
  petServido = 0; // depois de servir, os botões esperam: dois cliques seguidos dariam ração dobrada
  ativa = false; // Casa ou Dispositivos na tela, com alguém dentro do Solar

  private versao = 0;
  private telas = new Set<() => void>();
  private esperado = new Map<string, { estado: string; ate: number }>();
  private semCartao = new Set<string>();
  private recarga: ReturnType<typeof setTimeout> | undefined;

  // Ainda sem a primeira resposta da casa (com erro, a mensagem aparece no lugar).
  get lendo() {
    return !this.carregada && !this.msg.texto;
  }

  assinar = (tela: () => void) => {
    this.telas.add(tela);
    return () => void this.telas.delete(tela);
  };
  foto = () => this.versao;
  mudou() {
    this.versao++;
    this.telas.forEach((item) => item());
  }
  avisar(texto = '', tipo = '') {
    this.msg = { texto, tipo };
    this.mudou();
  }

  // O que a tela mostra: o estado pedido, até a central confirmar.
  visto = (i: Item): Item => {
    const e = this.esperado.get(i.id);
    return e && e.ate > Date.now() ? { ...i, estado: e.estado } : i;
  };

  // Ouve a central; devolve como parar.
  ligar() {
    const fins = [
      // A conexão com a central caiu e voltou: relê a casa inteira.
      ouvir('casa:recarregar', () => this.ativa && this.recarregarEm(500)),
      ouvir('casa:item', (i: Item) => this.receber(i)),
    ];
    // O pote e a caixa vêm da nuvem da Tuya, que não avisa quando algo muda: pergunta com a tela aberta.
    const pets = setInterval(() => this.ativa && [...this.itens.values()].some((i) => PETS.includes(i.dominio)) && chamar('casa:pets'), 60e3);
    return () => {
      fins.forEach((f) => f());
      clearInterval(pets);
      clearTimeout(this.recarga);
      this.ativa = false;
    };
  }
  private recarregarEm(ms: number) {
    clearTimeout(this.recarga);
    this.recarga = setTimeout(() => this.ativa && this.carregar(), ms);
  }
  private receber(i: Item) {
    if (i.dominio === 'person') {
      this.moradores = this.moradores.map((m) => (m.id === i.id ? { ...m, emCasa: i.estado === 'home' } : m));
      return this.mudou();
    }
    const antes = this.itens.get(i.id);
    if (!antes) {
      // Aparelho que não está na tela mudou: a central acabou de ligar e ainda carregava os aparelhos, ou um
      // aparelho foi adicionado. Relê a casa, uma vez por aparelho: o que a tela não mostra, como os internos
      // da central, não relê de novo.
      if (!this.ativa || this.semCartao.has(i.id)) return;
      this.semCartao.add(i.id);
      return this.recarregarEm(1500);
    }
    this.itens.set(i.id, { ...i, nome: antes.nome }); // o nome vem do cadastro, não do evento
    if (this.esperado.get(i.id)?.estado === i.estado) this.esperado.delete(i.id);
    this.mudou();
  }

  async carregar() {
    const r = await chamar<Painel>('casa:painel').catch((e) => ({ ok: false, mensagem: limparErro(e) }) as Painel);
    this.carregada = r.ok;
    this.itens = new Map(r.ok ? r.comodos.flatMap((c) => c.itens.map((i) => [i.id, i] as const)) : []);
    if (!r.ok) {
      Object.assign(this, { comodos: [], escondidos: [], admin: false, tempo: null, listas: 0 });
      return this.avisar(this.ativa ? t('{mensagem} Se a casa acabou de ligar, espere um pouco.', { mensagem: r.mensagem }) : '', 'aviso');
    }
    this.escondidos = r.escondidos || [];
    this.listas = r.listas || 0;
    this.admin = Boolean(r.admin);
    this.rede = Boolean(r.rede);
    this.moradores = r.moradores;
    this.comodos = r.comodos.map((c) => ({ id: c.id, nome: c.nome, ids: c.itens.map((i) => i.id) }));
    this.avisar();
    this.carregarTempo();
  }
  // Só aparece quando a central tem a previsão do tempo.
  async carregarTempo() {
    const r = await chamar<Resposta & { tempo?: Previsao | null }>('casa:tempo');
    this.tempo = (r.ok && r.tempo) || null;
    this.mudou();
  }

  async comandar(id: string, quer?: boolean) {
    const i = this.itens.get(id);
    if (!i) return;
    const direto = LIGA_DESLIGA.includes(i.dominio);
    // Comando explícito (ligar ou desligar), pelo que a tela mostra: "inverter" com a central ainda no estado
    // antigo repetiria o comando anterior.
    if (direto) {
      quer ??= !ligado(this.visto(i));
      this.esperado.set(id, { estado: quer ? 'on' : 'off', ate: Date.now() + ESPERA_MS });
      setTimeout(() => this.mudou(), ESPERA_MS + 100);
    }
    this.esperando.add(id);
    this.avisar();
    const r = await chamar('casa:comando', id, direto ? quer : undefined);
    this.esperando.delete(id);
    if (r.ok) return this.mudou();
    this.esperado.delete(id);
    this.avisar(`${i.nome}: ${r.mensagem}`, 'erro');
  }

  async esconder(id: string, sim: boolean) {
    const r = await chamar('casa:esconder', id, sim).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) return this.avisar(sim ? t('Não deu para esconder: {mensagem}', { mensagem: r.mensagem }) : t('Não deu para mostrar: {mensagem}', { mensagem: r.mensagem }), 'erro');
    await this.carregar();
  }

  async mandarPet(id: string, acao: string, valor: number | boolean | null) {
    this.petOcupado = true;
    this.mudou();
    const r = await chamar('casa:pet', id, acao, valor).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    this.petOcupado = false;
    if (r.ok && acao === 'alimentar') {
      this.petServido = Date.now() + 30000;
      setTimeout(() => this.mudou(), 30100);
    }
    this.mudou();
    return r;
  }
}

export const casa = new LojaCasa();
// A tela redesenha quando a casa muda.
export function useCasa() {
  useSyncExternalStore(casa.assinar, casa.foto);
  return casa;
}
