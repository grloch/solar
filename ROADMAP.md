# Roadmap do Solar

Também na documentação: https://grloch.github.io/solar/#roadmap (manter os dois iguais).

## Feito (0.1, 2026-12-19)

- [x] Programa em Electron (Windows, Mac, Linux) com bandeja, janela da casa e atualização pelos Releases
- [x] Instalação passo a passo: chave, destino (este computador/WSL ou SSH), casa, serviços, instalar
- [x] Configuração inicial do HA sem as telas dele (usuário, nome, fuso, idioma) e entrada automática na janela
- [x] Porta do HA configurável (outro HA no mesmo aparelho)
- [x] Moradores com perfis (Administrador, Morador, Criança, Visita), login no HA no grupo do perfil e Pessoa
- [x] Chaves da casa (`.env`), com colar o `.env` de outra instalação (o pessoal vai para o morador)
- [x] Licença por casa (chave assinada + lista pública assinada, corte só da assistente)
- [x] Lista de licenças renovada sozinha todo dia (Action do `solar-chaves`, 2026-12-19)
- [x] Blueprints de luzes e presença no pacote; sensor "Casa vazia"
- [x] Segredos por morador (`segredos/<id>.json`, 600): só o próprio morador grava; o administrador vê só se estão preenchidos
- [x] Sem a barra do sistema (como o Spotify): a tela vai até o topo e os botões de janela ficam por cima, na cor do fundo; no Mac, as bolinhas sobre a lateral (2026-12-19)
- [x] Casa sob o Solar: abrir liga os contêineres, fechar (ou Sair) para todos; sem "restart" no Docker (2026-12-19)
- [x] Instalador do Windows: Solar aberto = Repetir, Fechar e avançar (pede e, em 30 s, força) ou Cancelar (janela própria, build/solar-escolha.ps1); já instalado = Reparar, Instalar do zero, Desinstalar tudo ou Cancelar; desinstalar pelo Windows pergunta se apaga a casa; já instalado, reparar (mantém tudo) ou instalar do zero (apaga a casa) (2026-12-19)
- [x] Instalação em etapas com barra de progresso (o download com MB de verdade), detalhes técnicos escondidos (2026-12-19)
- [x] A tela de login do HA nunca aparece: o Solar entra sozinho com o acesso guardado (cifrado, preso ao client_id da instalação); se ele for revogado, o Solar pede a senha da instalação na tela dele e entra por baixo dos panos (2026-12-19)
- [x] Tela Casa própria (a central pela API WebSocket, `central.mjs`): moradores em casa/fora, cômodos com cartões que ligam e desligam ao vivo; a interface do HA foi para "Avançado" (2026-12-19)
- [x] Login no Solar por morador (o da central, conferido pela API) e permissões por aparelho/cômodo/tipo/casa (Controla, Só vê, Não vê) com conjuntos; o main barra canais de admin e comandos sem permissão (`permissoes.mjs`) (2026-12-19)
- [x] Tela Perfis: o padrão de cada perfil (conjuntos e regras); morador segue o perfil até ser personalizado em Dispositivos; perfil Visita (só rede de casa, conta como alguém em casa) (2026-12-19)
- [x] Avançado reúne o que é técnico: a central (HA), Chaves, Licença e versão e Documentação, num submenu na lateral (2026-12-19)
- [x] Tela Casa acompanha a central sozinha: reconecta quando a conexão cai e confere os estados a cada 15 s (2026-12-20)
- [x] Fechadura que não abre à distância é descoberta na primeira tentativa e vira só informação: nome do aparelho, bateria e outros sensores (2026-12-20)
- [x] Aba Rotinas: formulário gerado dos blueprints do pacote (seções, aparelhos, horários, números, aviso pela assistente), salva e liga pela API da central; sinal "Varredura da rede" na presença (2026-12-20)
- [x] Visitas nas rotinas pelo perfil: grupo `group.solar_visitas` gerado dos moradores de perfil Visita (`homeassistant/solar/pessoas.yaml`) escolhido na lista de moradores como qualquer outro perfil, no lugar do sensor de visita (2026-12-20)
- [x] Perfis criados pelo administrador, com conjuntos de permissões atribuídos, tudo na tela Perfis (Dispositivos virou só a lista); o Administrador tem sempre acesso total (2026-12-20)
- [x] Tela Casa como o painel do mordomo, no computador: relógio, saudação, tempo (se a central tiver previsão), "Agora na casa"; os aparelhos em blocos com ícone na tela Dispositivos; brilho e cor das luzes num botão à vista, sem clicar e segurar (2026-12-20)
- [x] Criar, editar e apagar rotinas com os aparelhos da casa (`minhas-rotinas.mjs`: quando, só se, o que fazer); presença por perfil (um grupo na central para cada um), por morador ou os dois juntos; aparelhos por cômodo com uma chave em cada um, brilho, horários e tempos em barras (tempo fora com mínimo de 2 minutos), cada mudança salva sozinha, quadro de três colunas (manter, apagar, acender) para arrastar, também em todas as rotinas do pacote, chave Todos para moradores e perfis e "Revisar" quando um aparelho usado saiu da casa (2026-12-20)
- [x] Pote de ração e caixa de areia da Tuya em Dispositivos (`pets.mjs`, pela nuvem da Tuya, só com Access ID e Secret): alimentar, última refeição, limpar, pesar e alarmes; "Esconder itens" na mesma tela (2026-12-20)
- [x] Banheiro dos pets: gráfico de uso (7 dias a 2 anos), estado, alarmes e aviso quando fica tempo demais sem uso, que só aparece na casa que tem um (2026-12-20)
- [x] Todas as luzes de uma vez em Dispositivos (acender, apagar, brilho, tom e cor nas acesas) e tons de branco (quente, neutro, frio); mudar a cor mantém o brilho e mudar o brilho mantém a cor ou o tom (`luzes.mjs`) (2026-12-20)
- [x] Pote de ração no formato da caixa de areia: cartões de estado (última e próxima refeição, refeições e porções de hoje, problemas na entrega), gráfico de refeições (7 dias a 2 anos), avisos "pote sem servir" e "problema ao entregar a comida" com quem recebe, só na casa que tem pote; histórico do mordomo copiado (2026-12-20)
- [x] Instalação procura um Solar na rede: se a casa já existe, o computador só conecta nela, sem chave e sem instalar de novo, e cada um entra com o login de morador (2026-12-20)
- [x] Página de cada aparelho, com quem tem acesso a ele; o menu mostra a subpágina aberta; fundo em movimento atrás do menu e transições entre telas (2026-12-20)
- [x] Telas em React e TypeScript (Vite), com tipos conferidos no `npm run check`; mesmas telas e mesmo visual (2026-12-20)
- [x] Modo de desenvolvimento (`npm run dev`): recarrega ao salvar, dados próprios, ícone de eclipse, nunca desliga a casa (2026-12-20)
- [x] Documentação do projeto para quem desenvolve: `CLAUDE.md` e `docs/PROJETO.md`, com o mordomo como referência (2026-12-20)
- [x] Telegram de cada morador ligado por link de uso único (10 min) gerado no Solar ("Meu Telegram" ou, pelo administrador, em Moradores), com código QR; o chat não se digita mais; menu do bot por morador, só com o que ele pode (`src/main/telegram.mjs`, evento `solar_telegram`) (2026-12-20)
- [x] Quem não é da casa e escreve para o bot vira um pedido aos administradores (Permitir com um perfil ou Ignorar por 30 dias); fora da Visita, o bot pede login e senha à pessoa, apaga a mensagem da senha e o Solar cria o morador (`assistente-dados/novos`, evento `solar_morador_novo`) (2026-12-20)
- [x] Visitas e hóspedes pelo bot (`/visita`, `/hospede`, `/visitas`, `pacote/assistente/visitas.mjs`): link para a pessoa usar o bot até o fim do prazo (perfil Visita, Wi-Fi das visitas, recado a quem cadastrou); `binary_sensor.visita_em_casa` (evento `solar_visita`) conta nas rotinas de casa vazia (2026-12-20)
- [x] Prévia das páginas do mordomo (sublinks de Casa na lateral, sempre à vista, `src/renderer/mordomo/paginas.ts`): Hoje, Agenda, Tempo, Compras, Séries e filmes, Histórico e Impressora 3D no computador, ainda só com o lugar e o que vão mostrar; Início do painel, Mídia, Computador, Bluetooth, Protetor de tela e Modo noturno ficam só para o painel na parede (2026-12-20)
- [x] Hoje (do mordomo): os compromissos que faltam no dia (com o tempo somado), as tarefas abertas do Todoist com o token de cada um (criar com dia, prazo e lembrete; editar tudo pelo botão Editar ou pelo direito; clicar conclui, com 3 s para desfazer; lembretes pelo Telegram, mandados pela assistente) e o que pede atenção (portas, pilhas, areia, chuva das próximas horas, agendas com problema) (`src/main/todoist.mjs`, `hoje:tarefas`) (2026-12-21)
- [x] Séries e filmes (do mordomo): as séries que cada um acompanha pelo TMDB (situação da temporada, episódio de hoje com a hora do TVmaze, onde assistir, novidades de estreia e renovação), com busca para acompanhar e botão para parar; o Cinema, com as sessões a até 25 km pelo Ingresso.com (clicar no filme mostra os horários de cada cinema; clicar no horário abre a compra), ou os filmes em cartaz no Brasil quando não há sessão por perto; os episódios do dia também na Hoje (`src/main/series.mjs`, `src/main/cinema.mjs`, `src/renderer/series/`) (2026-12-21)
- [x] Histórico (do mordomo), só para administradores (quem não é nem vê o sublink, e o canal recusa): os últimos 7 dias do logbook da central em frases (quem chegou e saiu, portas e alarmes, luzes e cenas, pets, rotinas, aparelhos), dia a dia, com filtro (`src/main/historico.mjs`, `src/renderer/historico/`) (2026-12-21)
- [x] Compras pelo bot: `/compras` mostra a lista (um botão para cada item comprado, e as outras listas) e `/compras leite, pão` anota; mesmas permissões das telas (`pacote/assistente/comandos.mjs`) (2026-12-21)
- [x] Compras (do mordomo): as listas `todo.*` da central (a Lista de compras do HA, o Bring ou outra), iguais para todos; acrescentar, marcar como comprado com 3 s para desfazer, editar, apagar, voltar e limpar os comprados; tipo Listas de compras nas permissões (`src/main/compras.mjs`, `src/renderer/compras/`) (2026-12-21)
- [x] Integrações: impressoras Bambu Lab pela rede local (ha-bambulab instalada pelo Solar; o Solar acha as impressoras na rede pelo anúncio SSDP e pelo certificado da porta 8883, com IP e número de série; falta só o código de acesso do visor). Várias impressoras; cada uma é um aparelho em Dispositivos (tipo Impressoras 3D), e a página, a câmera, a luz e os botões seguem a permissão dele (`integracoes.mjs`, `bambu-rede.mjs`) (2026-12-21)
- [x] Xiaomi (do mordomo): a Xiaomi Home (v0.5.0) instalada pelo Solar, com o assistente dela na tela: região de partida Singapura (a mesma do app; Brasil não está na lista), português, e o login no navegador (se a volta `homeassistant.local:8123` não chega à central, a pessoa cola o endereço da página que não abriu) ou numa janela do Solar que troca esse começo pelo endereço da central (sem mexer no arquivo hosts); depois, os identificadores da nuvem (`*_us_<número>_*`) viram o nome do aparelho, e Dispositivos mostra um bloco por aparelho, sem as centenas de ajustes que a Xiaomi cria (`integracoes.mjs`, `fluxos.mjs`) (2026-12-21)
- [x] Lazer (era Séries e filmes; o sublink mudou de nome), o que ficou do mordomo: Eventos (as próximas 2 semanas até 50 km do local de quem usa, sem pesquisa, pelo Sympla sem chave: a cidade do local e as maiores em volta, achadas no OpenStreetMap e guardadas por 30 dias, porque o Sympla não busca por raio; por dia e com filtro de categoria; o Solar relê sozinho a cada hora, para a cidade da casa e a do local de cada morador, uma de cada vez, e a tela abre com a última leitura guardada, `eventos.mjs`) e Streamings (os logos abrem o site; no computador todos, primeiro os que a pessoa assina e depois os outros, em ordem alfabética, com transição ao marcar; no celular, só os dela; ficam em destaque no onde assistir das séries e no `moradores.json`, como o local) (2026-12-21)
- [x] Robô aspirador (do mordomo): página em Casa e resumo na página do aparelho (`robo.mjs`, `src/renderer/robo/`): estado e bateria, o que ele pede (peças pela vida em %, tanques da base, falhas conhecidas em português), limpar a casa em cada modo ou cômodos do mapa (`notify` com os ids entre aspas), pausar, voltar à base, onde está, e os ajustes da próxima limpeza (modo, sucção, água, passadas, rota); tudo pelo unique_id da Xiaomi, sem nome fixo, e cada pedido conferido no `main` (2026-12-21)
- [x] Outras integrações (Integrações): qualquer uma da central com assistente de configuração, pelo Solar: busca no catálogo (mais de 700), cada passo como formulário com os textos da central em português (texto, senha, número, escolha, sim/não, grupos), menus, login no site da marca (abre no navegador e o Solar espera) e espera; as que a central achou na rede aparecem para configurar; as conexões feitas, com Desconectar (`src/main/fluxos.mjs`, `src/renderer/integracoes/Assistente.tsx`) (2026-12-21)
- [x] Assistente no pacote completa: presença, bot da casa e o próprio de cada morador, avisos e o painel no celular. No Mac, onde o Docker não enxerga a rede de casa, a presença é do próprio Solar: cutuca a rede, lê a tabela ARP do sistema, confirma com ping e manda o mesmo `solar_presenca` (`src/main/presenca.mjs`, `docker-compose.mac.yml`; ainda não testado num Mac) (2026-12-21)
- [x] Painel no celular (do mordomo): o Solar da casa serve as próprias telas na rede de casa (ligado por um administrador em Meu perfil, com o endereço e o código QR); o celular entra com o login de um morador e vê e faz o que o perfil deixa, com as mesmas regras do computador (os mesmos canais, barrados no main); o menu lateral abre por cima; sem o Solar, uma cortina trava o celular até ele voltar. Ficam no computador: moradores, perfis, integrações, status, avançado e as câmeras ao vivo (`src/main/painel.mjs`, `src/renderer/celular.ts`) (2026-12-21)
- [x] Perfis aplicados no painel: o celular passa pelo mesmo `nivel()` e `soAdmin` das telas do computador (2026-12-21)
- [x] Fundo de tela de cada morador (Meu perfil): animado, preto ou branco (o tema claro, pelas variáveis do `estilo.css`), um para o computador e outro para o celular; a barra da janela segue a cor (`perfil:fundo`, guardado na configuração do Solar) (2026-12-21)
- [x] Bot próprio de cada morador: com o token de um bot só dele (Meu perfil), a assistente ouve esse bot também; ele atende só o dono, com o nome do mordomo dele, e os avisos do morador saem por ele depois da primeira conversa (antes, ou se o bot falhar, pelo bot da casa). Token repetido ou já usado por outro programa fica de fora, sem derrubar o bot da casa (`pacote/assistente/telegram.mjs`) (2026-12-21)
- [x] Impressora 3D (do mordomo): as Bambu Lab da central achadas sozinhas (plataforma `bambu_lab`, pelo fim do unique_id, sem nome fixo), com a câmera (foto a cada 2 s por caminho assinado), o andamento (peça, %, término, camada, fase), bico, mesa, ventoinha, velocidade e o AMS; luz, pausar, continuar e parar (com confirmação) para quem controla (`src/main/impressora.mjs`, `src/renderer/impressora/`) (2026-12-21)
- [x] Tempo (do mordomo): na Casa, o resumo abre a página; nela, agora (umidade, vento, UV, nascer e pôr do sol), as próximas 24 horas num gráfico de temperatura, vento e chuva (camadas que ligam e desligam), os próximos dias (clicar leva o gráfico até o dia) e o calendário de 30 dias pelo Open-Meteo (16 de previsão e o resto de tendência; coordenadas da central arredondadas a ~1 km); em Meu perfil, cada um pode escolher outra cidade (procura pelo nome) e vê o tempo de lá pelo Open-Meteo (`src/main/previsao.mjs`, `tempo:30`, `perfil:local`) (2026-12-20)
- [x] Agenda (links .ics de cada morador, em Meu perfil, Minhas agendas: cada uma com nome e site, nunca o link, apagada sozinha; várias novas de uma vez, conferidas antes, sem tirar as que já estão): na Casa, os próximos 3 dias (o que está acontecendo, o que começa em até 1 hora, convites sem resposta) e a página Agenda com as visões numa coluna à esquerda (em cima, em tela pequena): Compromissos, Dias hora a hora (a rolagem de lado do mouse passa ao intervalo seguinte) e Mês (como no mordomo: os meses um embaixo do outro na tela toda, mais dois a cada rolagem até o fim, hoje com contorno e os próximos dias em destaque); feriados nacionais junto; o ajuste (2 a 7 dias, fins de semana, recusadas e canceladas, quais agendas) abre num botão à vista, de cada pessoa (`src/main/agenda.mjs`, `agenda:eventos`) (2026-12-20)
- [x] Meu perfil (último item da lateral, para todos): nome, senha do login (confere a atual na central), Telegram, as chaves pessoais (agendas, Todoist, Gmail, TMDB...) e o que as permissões deixam; perfil e login seguem com o administrador (`perfil:ler`, `perfil:salvar`, `perfil:senha`) (2026-12-20)
- [x] Remover morador na hora (com confirmação): login e Pessoa saem da central, segredos e regras próprias somem, e o bot apaga o menu e para de responder àquele Telegram (`telegram-removidos.json`) (2026-12-20)
- [x] Dispositivos só com aparelhos de verdade; a Casa sem a linha de luzes acesas (2026-12-20)
- [x] Bot da casa com `/status`, `/luzes` e `/cenas` em botões; cada morador vê e comanda só o que as permissões dele deixam (a porta fica fora do bot) (2026-12-20)
- [x] Documentação no GitHub Pages (https://grloch.github.io/solar/)
- [x] Teste de instalação de ponta a ponta (`scripts/teste-instalar.mjs`), 23 conferências passando

## Próximo (em ordem)

1. [ ] **App do Android** (pedido em 2026-12-21; tem que funcionar no Android 5, Lollipop): o painel do celular num app, como o
   celular na parede do mordomo, em três partes
   - [ ] O app (`android/`, Java sem dependências, gerado pelo `scripts/android.mjs` só com as ferramentas do SDK): conexão
     (o endereço do Solar, digitado ou achado na rede pelo `/api/casa` do painel), dois modos (painel da casa: tela cheia,
     sempre acesa e abrindo ao ligar; meu celular: como um app comum, para o celular pessoal, escolhidos na conexão e
     trocáveis no menu), um botão que some sozinho e volta ao tocar (menu: recarregar, tela inicial do aparelho, trocar de casa), e voz do
     Android para a página. As telas passam a ser geradas para o Chrome 87 (o WebView do Android 5 para
     por volta do 95), com o que falta em `antigos.ts`. O painel passa a vir ligado e o Solar pede ao Windows, uma vez, a regra do firewall
     (só a porta, só a rede de casa): quem usa não precisa mexer no Windows. Falta: testar a conexão num aparelho, o APK
     na Action e o Solar servindo o APK (um código QR em Meu perfil para instalar)
   - [ ] Login de painel da casa (o aparelho não é de um morador: um código que o administrador gera, com o perfil
     escolhido) e os avisos e as perguntas com botões nos dois lugares (o painel e o Telegram), como no mordomo: o aviso
     aparece e é falado no painel da casa (no celular pessoal, só aparece), e responder num fecha a pergunta no outro. No celular pessoal, em casa,
     os avisos chegam também como notificação do Android, com os botões das perguntas, mesmo com o app fechado: um serviço
     do app fica ligado ao Solar pela rede de casa (sem Google nem Firebase; o Android pede uma notificação fixa de
     "conectado à casa"); fora de casa, segue o Telegram. A mesma conexão serve de presença: o celular do morador ligado ao Solar
     pela rede de casa diz que ele chegou (mais firme que o ARP, que mente), e a queda dela por alguns minutos, que saiu; vai
     pelo mesmo `solar_presenca` da varredura e soma com ela
   - [ ] O avatar (o companion do mordomo, sem o que é da casa dele) e o botão do app trocando entre ele e a tela do Solar
2. [ ] **Integrações pelo Solar** (aba Integrações, `integracoes.mjs`). Feito: Tuya (Xtend Tuya instalada pelo Solar, código de usuário + QR code do app, chaves da casa) e Bambu Lab (IP e número de série achados na rede, mais o código de acesso do visor). Feito também: Xiaomi e as outras da central pelo assistente genérico. Falta: cadastro próprio do Solar na Tuya (hoje o app mostra "Home Assistant" ao autorizar), as que entram pela conta da marca e pedem uma credencial de aplicativo na central (Spotify, Google...)
3. [ ] **HA sem as telas dele** (a tela Casa já é do Solar; falta o resto): telas do Solar para cômodos, aparelhos, automações por blueprint, histórico e
   backup; a interface do HA fica em "Avançado". Refazer as telas do painel junto (o Solar como lugar para
   testar tudo)
4. [ ] **Link pessoal do morador**: a assistente manda (bot) um link de uso único onde o morador preenche os
   segredos dele (e-mail, Todoist, agendas, bot próprio) sem passar pelo administrador; cifrar os arquivos de
   segredos em repouso
5. [ ] **Acabamento**
   - [ ] Impressora 3D, o que ficou do mordomo: o vídeo acelerado (timelapse) pelo Telegram durante a impressão
   - [ ] Robô aspirador, o que ficou do mordomo: o aviso quando ele pede uma peça ou um tanque, e os lembretes de limpar o robô (15 dias) e os tanques (7 dias) com "Feito"
   - [ ] Permissões também na central: hoje quem abre a central direto (login do HA) escapa das regras do Solar; ou login do Solar separado do HA para quem não é admin, ou políticas por entidade no HA
   - [ ] Fixar a versão do HA no pacote e só atualizar depois de testar
   - [ ] Capturas das telas na documentação (`scripts/captura.mjs`)
   - [ ] Solar no próprio Raspberry (Linux arm64, abrindo sozinho com a tela ou sem tela): hoje, por SSH, fechar
     o Solar no computador desliga a casa do Raspberry
   - [ ] Mac com processador Intel (hoje só Apple Silicon)
   - [ ] Assinatura dos instaladores (Apple e Microsoft) para atualizar sem aviso
   - [ ] Electron atual (precisa do Node 22 na máquina de desenvolvimento)
   - [ ] Reparar, do zero e desinstalar tudo no Mac e no Linux

## Para estudar (sem data)

- [ ] **Promoções** (pedido em 2026-12-21, para ver outra hora): avisos de oferta pelo bot, só do que cada morador
  quer. Caminhos levantados: canais temáticos públicos do Telegram (página `t.me/s/<canal>`, sem login; ou o bot da
  casa como administrador dos canais próprios), lista de desejos com preço-alvo pela API do Mercado Livre (aplicativo
  cadastrado, token), Amazon pela Creators API (só com conta de afiliado com vendas; a PA-API 5 saiu em 2026-04-30),
  Lomadee (rede de afiliados, com cadastro). Pelando e Promobit não têm API pública. Começar pelos canais públicos,
  que não dependem de cadastro.
