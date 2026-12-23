// Ponte entre as telas e o programa: só os canais abaixo, nada de Node nas telas.
const { contextBridge, ipcRenderer } = require('electron');

const CANAIS = [
  'estado', 'ambiente:detectar', 'ambiente:preparar',
  'env:campos', 'env:salvar', 'env:ler', 'instalar', 'rede:procurar', 'rede:conectar', 'pilha:status', 'pilha:acao',
  'pilha:atualizar', 'moradores:ler', 'moradores:salvar', 'moradores:remover', 'perfil:ler', 'perfil:salvar', 'perfil:senha', 'perfil:agendas', 'perfil:agendas-juntar', 'perfil:agendas-apagar', 'perfil:local-buscar', 'perfil:local-ponto', 'perfil:local', 'perfil:fundo', 'perfil:idioma', 'idioma:aparelho', 'painel:ler', 'painel:ligar', 'inicio:ler', 'inicio:mudar', 'janela:fechar-esconde', 'avisos:ler', 'avisos:responder', 'paineis:ler', 'paineis:codigo', 'paineis:tirar', 'hoje:tarefas', 'hoje:criar', 'hoje:editar', 'hoje:concluir', 'hoje:reabrir', 'series:ler',
  'cinema:ler', 'historico:ler', 'impressora:ler', 'spotify:ler', 'spotify:aparelhos', 'spotify:comando', 'spotify:letra', 'spotify:ligar', 'spotify:desligar', 'gmail:ler', 'gmail:ligar', 'gmail:ligar-senha', 'gmail:desligar', 'duolingo:ler', 'computador:ler', 'computador:midia', 'computador:acao', 'computador:bluetooth', 'computador:espectro', 'computador:encerrar', 'computador:casa', 'computador:reiniciar-servico', 'computador:esquecer-bluetooth', 'feriados:buscar', 'abrir:no-computador', 'impressora:foto', 'impressora:rotulos', 'compras:ler', 'compras:mudar', 'series:procurar', 'series:seguir', 'series:largar', 'agenda:eventos', 'vista:mostrar', 'docs:url', 'abrir:externo', 'atualizacao:instalar', 'atualizacao:procurar', 'casa:esquecer', 'casa:painel', 'casa:comando', 'casa:luz', 'casa:luzes', 'telegram:estado', 'telegram:convite', 'telegram:desligar', 'casa:pet', 'casa:pets', 'casa:pet-uso', 'casa:camera-abrir', 'casa:camera-candidato', 'casa:camera-fechar', 'casa:esconder', 'casa:tempo', 'tempo:30', 'sessao:entrar', 'sessao:sair', 'sessao:lembradas', 'sessao:voltar', 'sessao:esquecer-lembrada', 'dispositivos:ler', 'dispositivos:acesso', 'dispositivos:mudar-acesso', 'permissoes:salvar',
  'rotinas:ler', 'rotinas:salvar', 'rotinas:ligar', 'rotinas:salvar-minha', 'rotinas:apagar', 'integracoes:ler', 'integracoes:atualizar', 'integracoes:tuya:comecar', 'integracoes:tuya:codigo', 'integracoes:tuya:confirmar', 'integracoes:tuya:lido', 'integracoes:bambu:conectar', 'integracoes:bambu:procurar', 'integracoes:desconectar', 'integracoes:catalogo', 'integracoes:fluxo:comecar', 'integracoes:fluxo:ver', 'integracoes:fluxo:continuar', 'integracoes:xiaomi:comecar', 'integracoes:entrar', 'integracoes:volta-do-login', 'robo:ler', 'robo:comando', 'eventos:ler', 'perfil:preferencias', 'integracoes:cancelar',
];
const EVENTOS = ['instalar:log', 'instalar:etapa', 'atualizacao', 'casa:atualizando', 'casa:atualizada', 'casa:ligando', 'casa:ligada', 'casa:desligando', 'casa:entrar', 'vista:pronta', 'casa:item', 'casa:recarregar', 'casa:camera', 'janela:redimensionou', 'integracao:andamento', 'telegram:ligado', 'sessao:mudou', 'computador:espectro', 'resumo:abrir'];

contextBridge.exposeInMainWorld('solar', {
  plataforma: process.platform,
  chamar: (canal, ...args) => {
    if (!CANAIS.includes(canal)) throw new Error('Canal não liberado: ' + canal);
    return ipcRenderer.invoke(canal, ...args);
  },
  ouvir: (evento, fn) => {
    if (!EVENTOS.includes(evento)) throw new Error('Evento não liberado: ' + evento);
    const h = (_e, dados) => fn(dados);
    ipcRenderer.on(evento, h);
    return () => ipcRenderer.removeListener(evento, h);
  },
});
