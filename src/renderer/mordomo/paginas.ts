// As páginas do mordomo, trazidas do painel do celular na parede (o projeto de origem). Por enquanto são só a prévia:
// o título, o que cada uma vai mostrar e o lugar dela (Hoje, Agenda, Tempo, Lazer, Histórico, Impressora 3D e Robô aspirador já são de verdade: src/renderer/hoje, agenda, tempo, series, historico, impressora e robo). "pc": aparece no Solar do computador; as outras são só do
// painel na parede (o computador já tem o próprio jeito de fazer aquilo, ou não faz sentido numa tela de mesa).
// As do computador entram na lateral como sublinks de Casa, sempre à vista.
export interface PaginaDoMordomo {
  id: string;
  nome: string;
  resumo: string;
  mostra: string[];
  pc: boolean;
  porQue?: string; // por que fica só no painel
  soAdmin?: boolean; // só o administrador vê (o sublink e a página)
  precisa?: string; // o sublink só aparece se a pessoa vê algum aparelho desse domínio
}

export const PAGINAS: PaginaDoMordomo[] = [
  {
    id: 'hoje',
    nome: 'Hoje',
    resumo: 'O que fazer no dia e o que pede atenção, num lugar só.',
    mostra: ['Compromissos de hoje, com o tempo somado', 'Tarefas abertas (Todoist), que se concluem com um clique', 'O que pede atenção: portas, pilhas, areia, chuva, agendas com problema'],
    pc: true,
  },
  {
    id: 'agenda',
    nome: 'Agenda',
    resumo: 'Os próximos dias das agendas de quem está usando o Solar.',
    mostra: ['Compromissos, dias hora a hora e mês, com as agendas em cores', 'Recusados e cancelados riscados', 'Feriados nacionais'],
    pc: true,
  },
  {
    id: 'tempo',
    nome: 'Tempo',
    resumo: 'O tempo de agora e o que vem pela frente.',
    mostra: ['Agora: temperatura, umidade, vento, UV, nascer e pôr do sol', 'As próximas 24 horas num gráfico (temperatura, vento e chuva)', 'Os próximos dias e o calendário de 30 dias'],
    pc: true,
  },
  {
    id: 'compras',
    nome: 'Compras',
    resumo: 'A lista de compras da casa, igual para todos.',
    mostra: ['O que falta comprar', 'Marcar como comprado', 'Acrescentar pelo bot também'],
    pc: true,
    precisa: 'todo', // as listas da central que a pessoa vê
  },
  {
    id: 'series',
    nome: 'Lazer',
    resumo: 'Séries que cada um segue, cinemas e eventos perto de casa e os streamings.',
    mostra: ['Episódios novos das séries seguidas (com a chave do TMDB, em Meu perfil)', 'Sessões dos cinemas perto de casa, com o horário levando à compra', 'Eventos das próximas 2 semanas', 'Os streamings que cada um assina'],
    pc: true,
  },
  {
    id: 'historico',
    nome: 'Histórico',
    resumo: 'O que aconteceu na casa nos últimos 7 dias.',
    mostra: ['Quem chegou e saiu', 'Porta, alarmes e avisos', 'Pets: refeições e banheiro', 'Dia a dia, do mais novo para o mais antigo'],
    pc: true,
    soAdmin: true,
  },
  {
    id: 'impressora',
    nome: 'Impressora 3D',
    resumo: 'A impressão em andamento.',
    mostra: ['Progresso, camada e tempo que falta', 'Temperaturas do bico e da mesa', 'Câmera, luz e o AMS'],
    pc: true,
    precisa: 'impressora',
  },
  {
    id: 'robo',
    nome: 'Robô aspirador',
    resumo: 'Limpar a casa ou alguns cômodos, e o que o robô pede.',
    mostra: ['Estado e bateria', 'Limpar a casa toda ou cômodos', 'Modo, sucção, água e rota', 'Peças e tanques da base'],
    pc: true,
    precisa: 'vacuum',
  },
  {
    id: 'inicio',
    nome: 'Início do painel',
    resumo: 'Relógio grande, clima e agenda, para ver de longe.',
    mostra: ['Relógio e saudação', 'Clima de agora', 'Próximos compromissos'],
    pc: false,
    porQue: 'No computador, a tela Casa faz esse papel.',
  },
  {
    id: 'midia',
    nome: 'Spotify e mídia',
    resumo: 'O que está tocando (Spotify ou o que toca no computador), com os controles e o visualizador.',
    mostra: ['Música e capa', 'Tocar, pausar, avançar', 'Visualizador do som'],
    pc: false,
    porQue: 'No computador, o próprio tocador já está à mão.',
  },
  {
    id: 'computador',
    nome: 'Computador',
    resumo: 'O computador da casa visto do painel.',
    mostra: ['Processador, memória e disco', 'O que está aberto', 'Abrir um site ou controlar a mídia de longe'],
    pc: false,
    porQue: 'É o próprio computador: não faz sentido vê-lo de dentro dele.',
  },
  {
    id: 'bluetooth',
    nome: 'Bluetooth',
    resumo: 'Bateria dos fones e controles conectados.',
    mostra: ['Cada aparelho com a bateria', 'Carregando ou não', 'Esquecer um aparelho'],
    pc: false,
    porQue: 'No computador, o sistema já mostra.',
  },
  {
    id: 'protetor',
    nome: 'Protetor de tela',
    resumo: 'Depois de um tempo parado, o painel mostra o essencial para não marcar a tela.',
    mostra: ['Hora, o que falta hoje e a agenda, mudando de lugar'],
    pc: false,
    porQue: 'É do celular que fica sempre ligado na parede.',
  },
  {
    id: 'noturno',
    nome: 'Modo noturno',
    resumo: 'De madrugada, só o relógio, bem apagado.',
    mostra: ['Relógio', 'Um toque acorda o painel por um minuto'],
    pc: false,
    porQue: 'É do celular que fica sempre ligado na parede.',
  },
];

export const NO_PC = PAGINAS.filter((p) => p.pc);
