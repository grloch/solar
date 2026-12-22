// As páginas do mordomo, trazidas do painel do celular na parede (o projeto de origem). Por enquanto são só a prévia:
// o título, o que cada uma vai mostrar e o lugar dela (Hoje, Agenda, Tempo, Lazer, Histórico, Impressora 3D e Robô aspirador já são de verdade: src/renderer/hoje, agenda, tempo, series, historico, impressora e robo). "pc": aparece no Solar do computador; as outras são só do
// painel na parede (o computador já tem o próprio jeito de fazer aquilo, ou não faz sentido numa tela de mesa).
// As do computador entram na lateral como sublinks de Casa, sempre à vista.
import { NO_CELULAR } from '../solar';
import { t } from '../idioma';

export interface PaginaDoMordomo {
  id: string;
  nome: string;
  resumo: string;
  mostra: string[];
  pc: boolean;
  celular?: boolean; // página de verdade só no celular (no computador não faz sentido): entra no menu de lá
  porQue?: string; // por que fica só no painel
  soAdmin?: boolean; // só o administrador vê (o sublink e a página)
  precisa?: string; // o sublink só aparece se a pessoa vê algum aparelho desse domínio
  deMorador?: boolean; // é de uma pessoa (as tarefas, as séries, o Spotify): fica fora do painel da casa, que não é de ninguém
}

export const PAGINAS: PaginaDoMordomo[] = [
  {
    id: 'hoje',
    nome: t('Hoje'),
    resumo: t('O que fazer no dia e o que pede atenção, num lugar só.'),
    mostra: [t('Compromissos de hoje, com o tempo somado'), t('Tarefas abertas (Todoist), que se concluem com um clique'), t('O que pede atenção: portas, pilhas, areia, chuva, agendas com problema')],
    pc: true,
    deMorador: true,
  },
  {
    id: 'agenda',
    nome: t('Agenda'),
    resumo: t('Os próximos dias das agendas de quem está usando o Solar.'),
    mostra: [t('Compromissos, dias hora a hora e mês, com as agendas em cores'), t('Recusados e cancelados riscados'), t('Feriados nacionais e, em Meu perfil, os estaduais e municipais das suas cidades')],
    pc: true,
  },
  {
    id: 'tempo',
    nome: t('Tempo'),
    resumo: t('O tempo de agora e o que vem pela frente.'),
    mostra: [t('Agora: temperatura, umidade, vento, UV, nascer e pôr do sol'), t('As próximas 24 horas num gráfico (temperatura, vento e chuva)'), t('Os próximos dias e o calendário de 30 dias')],
    pc: true,
  },
  {
    id: 'compras',
    nome: t('Compras'),
    resumo: t('A lista de compras da casa, igual para todos.'),
    mostra: [t('O que falta comprar'), t('Marcar como comprado'), t('Acrescentar pelo bot também')],
    pc: true,
    precisa: 'todo', // as listas da central que a pessoa vê
  },
  {
    id: 'series',
    nome: t('Lazer'),
    resumo: t('Séries que cada um segue, cinemas e eventos perto de casa e os streamings.'),
    mostra: [t('Episódios novos das séries seguidas (com a chave do TMDB, em Meu perfil)'), t('Sessões dos cinemas perto de casa, com o horário levando à compra'), t('Eventos das próximas 2 semanas'), t('Os streamings que cada um assina')],
    pc: true,
    deMorador: true,
  },
  {
    id: 'historico',
    nome: t('Histórico'),
    resumo: t('O que aconteceu na casa nos últimos 7 dias.'),
    mostra: [t('Quem chegou e saiu'), t('Porta, alarmes e avisos'), t('Pets: refeições e banheiro'), t('Dia a dia, do mais novo para o mais antigo')],
    pc: true,
    soAdmin: true,
  },
  {
    id: 'impressora',
    nome: t('Impressora 3D'),
    resumo: t('A impressão em andamento.'),
    mostra: [t('Progresso, camada e tempo que falta'), t('Temperaturas do bico e da mesa'), t('Câmera, luz e o AMS')],
    pc: true,
    precisa: 'impressora',
  },
  {
    id: 'robo',
    nome: t('Robô aspirador'),
    resumo: t('Limpar a casa ou alguns cômodos, e o que o robô pede.'),
    mostra: [t('Estado e bateria'), t('Limpar a casa toda ou cômodos'), t('Modo, sucção, água e rota'), t('Peças e tanques da base')],
    pc: true,
    precisa: 'vacuum',
  },
  {
    id: 'inicio',
    nome: t('Início do painel'),
    resumo: t('Relógio grande, clima e agenda, para ver de longe.'),
    mostra: [t('Relógio e saudação'), t('Clima de agora'), t('Próximos compromissos')],
    pc: false,
    porQue: t('No computador, a tela Casa faz esse papel.'),
  },
  {
    id: 'spotify',
    nome: t('Spotify'),
    resumo: t('O que toca no Spotify de quem está usando, com os controles, os aparelhos e a letra.'),
    mostra: [t('Música, capa e andamento'), t('Tocar, pausar, avançar, aleatório e repetir'), t('Onde tocar e o volume'), t('A letra, acompanhando a música')],
    pc: false,
    celular: true,
    porQue: t('No computador, o próprio Spotify já está à mão.'),
    deMorador: true,
  },
  {
    id: 'computador',
    nome: t('Computador'),
    resumo: t('O computador da casa visto do celular.'),
    mostra: [t('Processador, memória, disco e bateria'), t('Os programas que mais gastam'), t('O que toca no computador, com os botões de mídia')],
    pc: false,
    celular: true,
    soAdmin: true,
    porQue: t('É o próprio computador: não faz sentido vê-lo de dentro dele.'),
  },
  {
    id: 'bluetooth',
    nome: t('Bluetooth'),
    resumo: t('Bateria dos fones, teclados e controles ligados ao computador.'),
    mostra: [t('Cada aparelho com a bateria'), t('Carregando ou não')],
    pc: false,
    celular: true,
    porQue: t('No computador, o sistema já mostra.'),
  },
  {
    id: 'avatar',
    nome: t('Avatar'),
    resumo: t('Os olhos da casa: reagem aos avisos, à música e ao toque.'),
    mostra: [t('Atento com um aviso, em dúvida com uma pergunta'), t('Canta com o Spotify tocando'), t('Dorme de madrugada e cochila sem atenção'), t('Carinho, pulo, cócegas e colo pelo toque')],
    pc: false,
    celular: true,
    porQue: t('É do app do celular (o computador fica sem avatar por enquanto).'),
  },
  {
    id: 'protetor',
    nome: t('Protetor de tela'),
    resumo: t('Depois de um tempo parado, o painel mostra o essencial para não marcar a tela.'),
    mostra: [t('Hora, o que falta hoje e a agenda, mudando de lugar')],
    pc: false,
    porQue: t('É do celular que fica sempre ligado na parede.'),
  },
  {
    id: 'noturno',
    nome: t('Modo noturno'),
    resumo: t('De madrugada, só o relógio, bem apagado.'),
    mostra: [t('Relógio'), t('Um toque acorda o painel por um minuto')],
    pc: false,
    porQue: t('É do celular que fica sempre ligado na parede.'),
  },
];

export const NO_PC = PAGINAS.filter((p) => p.pc);
// As que entram no menu desta tela: no celular, também as que só fazem sentido nele.
export const DESTA_TELA = PAGINAS.filter((p) => p.pc || (NO_CELULAR && p.celular));
