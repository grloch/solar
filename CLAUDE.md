# Solar: a casa num programa só

O Solar é um programa Electron (Windows, Mac, Linux) que instala e cuida da casa inteira: o
**Home Assistant** roda por baixo como "a central da casa" (contêineres neste computador, no WSL ou
num Raspberry por SSH), e a **assistente** (presença, bot do Telegram, avisos) roda ao lado. O
morador só vê as telas do Solar; a interface do HA fica escondida em "Avançado".

Leia antes de mexer: [docs/PROJETO.md](docs/PROJETO.md) (visão, arquitetura, decisões e o mordomo
como referência), [ROADMAP.md](ROADMAP.md) (o que falta) e [README.md](README.md) (para quem instala).

## De onde veio: o mordomo

O Solar é o **mordomo** (projeto pessoal de origem, uma casa só, com painel num celular na parede)
virando produto para qualquer casa. O mordomo é o **desenho inicial**: as regras de trabalho, as
armadilhas já aprendidas e cada recurso dele (avisos, presença, bot, painel, rotinas) são o ponto
de partida do Solar. Na máquina de desenvolvimento ele fica em `../mobile-dashboard` (privado; o
`CLAUDE.md` e o `docs/INFRA.md` de lá contam o porquê de muita coisa).

Ao trazer algo do mordomo: **tirar tudo o que é da casa dele** (IPs, MACs, nomes, entidades,
tokens) e tornar a peça genérica e opcional. Ver o mapa em [docs/PROJETO.md](docs/PROJETO.md).

## Peças

| Pasta | O que é |
|---|---|
| `src/main/` | Processo principal. `main.mjs` (janela, bandeja, IPC, ciclo da casa), `central.mjs` (conexão viva com o HA pela API WebSocket: tela Casa, estados, comandos, vigia da conexão), `fluxo.mjs` (instalar, moradores), `pilha.mjs` (contêineres), `executor.mjs` (local, WSL ou SSH), `ambiente.mjs` (Docker), `ha.mjs` (configuração inicial e acesso ao HA), `luzes.mjs` (o que mandar a cada luz num ajuste, sem mudar o resto), `integracoes.mjs` (Tuya etc. pelos config flows), `fluxos.mjs` (as outras integrações: o catálogo e cada passo do config flow da central na tela, com os textos dela), `tuya.mjs` (nuvem da Tuya) e `pets.mjs` (pote de ração e caixa de areia por ela), `banheiro.mjs` (sensores do banheiro dos pets na central), `rotinas.mjs` (blueprints do pacote viram rotinas pela API de configuração), `minhas-rotinas.mjs` (rotinas montadas na tela), `permissoes.mjs`, `moradores.mjs` (perfis), `rede.mjs` (a casa se anuncia na rede; outro Solar acha e conecta, sem instalar), `agenda.mjs` (lê os .ics de cada morador, com repetições e feriados), `feriados.mjs` (os estaduais e municipais das cidades de cada morador, pela base pública feriados-brasil e a lista do IBGE; juntos aos nacionais numa agenda só), `previsao.mjs` (30 dias de previsão pelo Open-Meteo), `todoist.mjs` (tarefas de cada morador, para a página Hoje), `lembretes.mjs` (lembretes das tarefas, que a assistente manda pelo Telegram), `series.mjs` (séries que cada morador acompanha e filmes em cartaz, pelo TMDB), `cinema.mjs` (sessões dos cinemas perto, pelo Ingresso.com), `eventos.mjs` (eventos até 50 km de quem usa, pelo Sympla cidade a cidade, com as cidades em volta pelo OpenStreetMap; lidos por trás), `duolingo.mjs` (o lembrete da lição de cada morador, pelo perfil público; vai pela assistente), `gmail.mjs` (o Gmail de cada morador, só leitura: pela senha de app, no IMAP, com o passo a passo em `gmail/SenhaDeApp.tsx`; ou, sem ela, pelo login do Google com o app dele, em `gmail/AssistenteGmail.tsx`), `compras.mjs` (as listas de compras da central, iguais para todos), `historico.mjs` (o logbook da central em frases, para a página Histórico, só de administrador), `impressora.mjs` (as Bambu Lab da central, achadas pelo registro; cada impressora é um aparelho só, o sensor de status), `bambu-rede.mjs` (acha as Bambu na rede com o número de série, para conectar), `robo.mjs` (robôs aspiradores da central: o vacuum e, na Xiaomi, os extras pelo unique_id; cada pedido da tela conferido contra o que o robô tem), `spotify.mjs` (o Spotify de cada morador direto na Web API: login PKCE com a volta em `127.0.0.1:8135`, cada morador com o próprio app pelo passo a passo de Meu perfil (`midia/AssistenteSpotify.tsx`; o Client ID fica com a conta, nos segredos dele, e o da casa, nas chaves, é opcional); a letra pelo lrclib), `computador.mjs` (o computador da casa para o celular: métricas, processos, a mídia do Windows e a bateria do Bluetooth, pelo PowerShell, só enquanto alguém olha; e o espectro do som para os gráficos do Spotify no celular, o `espectro.cs` compilado pelo PowerShell a partir de uma cópia na pasta temporária, porque ele não lê de dentro do asar), `presenca.mjs` (no Mac, a varredura dos celulares é do Solar, e não da assistente), `painel.mjs` (o painel no celular: serve as telas na rede de casa, com o login de cada morador, ou o código do painel da casa, que não é de ninguém, e os mesmos canais), `avisos.mjs` (os avisos e as perguntas da casa nos celulares: quem vê cada um; vale a primeira resposta, que a assistente decide, inclusive pelo Telegram), `telegram.mjs` (link de uso único que liga o Telegram de cada morador, e quem o bot deixou entrar), `regras.mjs` (as regras das permissões, sem ler nem gravar; a assistente tem uma cópia), `env.mjs` (chaves da casa), `config.mjs` (configuração e segredos com `safeStorage`; a chave dos segredos da casa, `chaveDaCasa`), `cofre.mjs` (o `.env` e os segredos de cada morador cifrados na casa; a assistente tem uma cópia), `limite.mjs` (quem erra a senha demais espera), `certificado.mjs` (o certificado do HTTPS do painel, montado pelo próprio Solar) |
| `src/renderer/` | Telas em **React + TypeScript** (Vite gera em `src/renderer/dist`, fora do git): instalação passo a passo e o console (Casa com as páginas do mordomo como sublinks, `mordomo/paginas.ts`, a Hoje em `hoje/`, o Lazer em `series/` (séries, cinema, os eventos e os streamings, logos em `series/streamings/`), o Histórico em `historico/`, as Compras em `compras/`, a Impressora 3D em `impressora/`, o Robô aspirador em `robo/`, as telas só do celular em `midia/` (Spotify, Computador, Bluetooth e a `Parede.tsx`, o protetor de tela e o modo noturno do painel; entram no menu de lá por `celular: true` no `mordomo/paginas.ts`), a Agenda em `agenda/` e o Tempo em `tempo/`; Dispositivos, Moradores, Perfis, Integrações, Status, Avançado, Meu perfil). `preload.cjs` libera canais e eventos por lista (`CANAIS`, `EVENTOS`); no celular, `celular.ts` faz o papel dele por HTTP |
| `android/` | O app do Android (Java, sem dependências, do Android 5 em diante): a conexão ao Solar da casa e o painel do celular num WebView, em dois modos (painel da casa: tela cheia, sempre acesa, abre ao ligar; meu celular: como um app comum), as opções do aparelho no menu da página (`midia/MenuDoApp.tsx`; o botão do canto só antes de entrar ou sem conexão) e a voz do aparelho (ponte `SolarApp`). No celular pessoal, o `Vigia.java` (serviço em primeiro plano) ouve os avisos do Solar com o app fechado, mostra as notificações com os botões das perguntas (`Responder.java`) e, com a presença ligada, abre a conexão com `?presenca=1`: quem conta o morador em casa é o Solar, a cada minuto, enquanto ela está aberta (`conexaoDoApp`, em `main.mjs`), porque o relógio do app para quando o Android dorme. Com o Solar, o app fala HTTPS (`Seguro.java`: guarda a marca do certificado na primeira conexão e só aceita esse; o endereço guardado segue com `http://`, por onde o app acha o Solar e confere o app novo). As telas abertas no celular recarregam sozinhas quando o Solar tem telas novas (`celular.ts`). Gerado por `npm run android` (`scripts/android.mjs`, só as ferramentas do SDK, sem Gradle); a Action também gera, com a chave nos segredos do repositório, e anexa ao release, e o Solar baixa e serve em `/app.apk` (o código QR em Meu perfil), com a versão em `/app.json`: o app confere ao abrir e ao voltar (a cada meia hora, no máximo), oferece atualizar quando a do Solar é mais nova, baixa dele e abre a instalação (`Pacote.java` entrega o APK ao instalador do Android 7 em diante; antes, vai como arquivo). As telas são geradas para o Chrome 87 por causa dele (`vite.config.mjs`, `src/renderer/antigos.ts`): CSS ou JavaScript mais novo que isso precisa de alternativa |
| `pacote/` | O que vai para `~/solar` no destino: `docker-compose.yml`, configuração do HA (`homeassistant/`, blueprints, `solar/casa.yaml`), a assistente (`assistente/`, Node 22 sem dependências). `solar.json` diz o que é preservado e o que é da assistente (`mordomo`, reiniciada ao mudar os moradores) |
| `build/` | Ícones e o instalador do Windows (`instalador.nsh` + `solar-escolha.ps1`, a janela de Reparar/Do zero/Desinstalar) |
| `scripts/` | `dev.mjs` (modo dev), `checar.mjs` (CI), `captura.mjs` (telas), `teste-instalar.mjs` (ponta a ponta), `android.mjs` (o APK) |
| `docs/` | Documentação do usuário (GitHub Pages e a aba do programa) e `PROJETO.md` |
| `../solar-chaves` | Repositório **privado** das licenças de antes (o Solar não pede mais chave desde 2026-12-22). A chave privada fica só em `segredo/` |

## Comandos

```sh
npm install
npm run dev        # Solar do código, recarrega sozinho ao salvar (ver abaixo)
npm start          # Solar do código, sem recarregar
npm run telas      # gera as telas (o start, o dev e a Action já fazem)
npm run check      # tipos, sintaxe e testes sem Electron (o CI roda antes de gerar os instaladores)
npm run android    # o app do Android em dist-android/ (SDK do Android com build-tools 35+, e o Java; chave de assinatura em ~/.solar, fora do git)
npx electron scripts/captura.mjs <pasta>                              # capturas das telas
npx electron scripts/teste-instalar.mjs                               # instalação de ponta a ponta (HA na 8124)

# Docker da casa: SEMPRE pelo WSL no Windows (o docker do Windows aponta para o Docker Desktop, que não é usado)
wsl docker ps                                  # solar-homeassistant e solar-assistente
wsl docker logs --since 10m solar-homeassistant
```

**Modo dev (`npm run dev`)**: salvar algo em `src/renderer` gera as telas e recarrega a janela; em `src/main`, o
Solar fecha e abre em ~2 s. Usa dados próprios (`%APPDATA%/Solar-dev`, copiados do Solar instalado
na primeira vez), então roda junto com o instalado. O título ganha "(dev)" e o ícone vira um
eclipse. **Nunca desliga a casa** ao sair (o instalado desliga). `SOLAR_COPIA_IMPRESSORA=1 npm run dev` mostra uma cópia
de cada impressora 3D, só para ver (testar a navegação entre várias com uma só; nada vai à central). Mudou o `pacote/`? Ele só chega à
casa quando a versão do `package.json` passa da instalada (o Solar atualiza a casa ao abrir).

**Versão nova**: subir `version` no `package.json`, commit, `git tag vX.Y.Z`, `git push` e
`git push origin vX.Y.Z`. A Action gera os instaladores do Windows e do Linux (o Mac saiu em 2026-12-22: a fila das máquinas dele segurava o release) e o APK, e publica nos Releases;
o Solar instalado se atualiza sozinho. Não gerar instaladores na máquina (ver Armadilhas).

## Regras

- **Tudo em português**: código, comentários, nomes, docs internas e commits. Commits curtos no formato
  `Área: o que mudou` (ex.: `Casa: ...`, `Integrações: ...`, `Instalador: ...`).
- **Idiomas (inglês, português e espanhol; o padrão é inglês)**: o texto se escreve em português no código e passa por
  `t()` (`tb()` com `<b>`/`<i>`, `nt()` para listas montadas ao carregar no main, traduzidas na saída ou na tela). O
  dicionário é um só, `src/main/idiomas/textos.json` (a frase em português é a chave), usado pelas telas, pelo main, pela
  assistente (o Solar copia no pacote) e pelo app do Android (`T.java`, dos assets). `node scripts/idiomas.mjs` mostra o
  que falta (`--faltando`) e o que sobra (`--sobrando`), e o `npm run check` falha com frase sem inglês ou espanhol.
  Cada um vê no idioma dele (Meu perfil, Idioma; senão o do aparelho): a tela pelo `localStorage`, o main pelo pedido
  (`noIdioma`, o celular manda o dele) e a assistente pelo chat. O que vai igual a todas as telas (os itens da casa) não
  sai traduzido do main: vai como número ou palavra do dicionário, e a tela traduz (`traduzirDados` pula os campos de
  identificador, como `dominio` e `estado`). Horas sempre em 24 h (`LOCAL`). O `pacote/assistente/idiomas.mjs` é cópia
  do `src/main/idiomas.mjs` (o checar confere). Logs (`console.log`) ficam em português.
- **Nada da casa de ninguém neste repositório** (ele é público): sem IPs, MACs, nomes de pessoas,
  e-mails, entidades fixas, tokens. Tudo vem do instalador, das chaves da casa ou do que o Solar
  descobre sozinho. Exemplos e testes usam dados inventados.
- **Segredos nunca no git nem em saídas**: `.env` da casa, `segredos.bin`, segredos dos moradores,
  chave privada das licenças. Não imprimir valores (nem o primeiro caractere) em logs ou respostas.
- **Só usa o que está configurado**: integração sem chave fica de fora, sem erro e sem aviso
  assustador. Nos blueprints, todo aparelho é um campo e toda integração é opcional (mesmas
  diretrizes do `homeassistant/CLAUDE.md` do mordomo).
- **Segredos são de cada morador**: o administrador não vê nem muda senha ou token de outro; só sabe
  se está preenchido.
- **O HA é motor, não tela**: o morador não deve precisar abrir a interface do HA. O que ele faz
  pelo HA vira tela do Solar, falando com o HA por API (REST, WebSocket, config flows).
- **A tela Casa parte do painel do mordomo, sem copiar**: relógio, saudação, tempo e o que pede atenção, para
  tela grande, mouse e teclado. O desenho é provisório e terá cara própria: não igualar ao mordomo. Os aparelhos **não** ficam na Casa: têm a
  tela Dispositivos, em blocos com ícone, e a pessoa troca de tela pela lateral. Ao
  trazer algo do painel para cá, trazer a ideia e adaptar a interação, não copiar o gesto do celular.
- **Nada de clicar e segurar no computador** (a navegação fica confusa): o que no mordomo abre segurando o
  bloco vira um botão próprio, sempre à vista (ex.: brilho e cor da luz). Também não esconder ação em clique
  duplo, botão direito, arrastar ou só ao passar o mouse. Tudo funciona pelo teclado.
  Exceção pedida: o quadro das rotinas (manter, apagar, acender) arrasta, com os botões em cada cartão; o Menu do celular (Meu perfil) também, com as setas em cada bloco. Outra: o botão
  direito numa tarefa da Hoje abre a edição, com o botão Editar sempre à vista na linha.
- **Permissões no processo principal**: a tela só esconde; quem barra é o `main` (`soAdmin`,
  `nivel()` em `casa:comando`). Canal novo entra no `CANAIS`/`EVENTOS` do `preload.cjs` e, se fizer sentido no
  celular, no `CANAIS_DO_CELULAR`/`EVENTOS_DO_CELULAR` do `painel.mjs`. Quem está usando vem de `sessaoAtual()` (no
  pedido de um celular, a sessão dele), nunca de `lerConfig().sessao` direto.
- **Uma casa por rede**: a instalação procura um Solar na rede e, se achar, só conecta (`destino.tipo` `rede`),
  com o login do morador. O Solar conectado nunca mexe em contêiner nem em arquivo da casa (o `executor.mjs` recusa);
  canal de administrador só funciona de longe se estiver em `DE_LONGE` (`main.mjs`). O anúncio
  (`/local/solar.json`) é público: nele só entram o nome da casa e um código.
- **Sem chave de licença** (desde 2026-12-22): a instalação não pede chave e nada é cortado. A identidade da casa é o
  `casaId` da configuração (sorteado na instalação; nas casas antigas, o da licença), e o código do anúncio sai dele.
- **Telas sóbrias, estilo Spotify**: fundo escuro por padrão (cada morador pode trocar por preto ou branco em Meu perfil:
  cor nova vai em variável do `:root`, e cor fixa que só serve no escuro ganha a sua no bloco do tema claro, no fim do
  `estilo.css`), sem emoji (só ícones desenhados ou texto). O
  Telegram pode ter emoji.
- **Instalação para quem não é técnico**: sem console, sem termos de Docker/HA na frente; detalhes
  técnicos escondidos (etapas com barra de progresso, "Detalhes" recolhido).
- **Comandos sem checar o estado da nuvem**: rotina que apaga ou acende manda o comando para todos
  os aparelhos-alvo (`continue_on_error`), sem filtrar pelo estado que a nuvem diz.
- **Datas absolutas** nas docs (`2026-12-20`), nunca "ontem".
- **Roadmap em dois lugares**: `ROADMAP.md` e a seção Roadmap de `docs/pt.html`, iguais. Ao
  concluir, marcar `[x]` com a data e passar para "Feito".
- **Documentação em três**: `docs/index.html` (inglês, a do GitHub Pages), `docs/pt.html` e `docs/es.html`. Mudou uma,
  mudar as três (o Roadmap completo só na portuguesa; as outras apontam para ela).
- Arquivos `.sh`, `Dockerfile` e o `solar-escolha.ps1` com **LF**.

## O que não fazer

- Não colocar nada da casa do desenvolvedor no código, nos testes ou nas docs (ver Regras).
- Não parar processos ou contêineres que você não abriu; não desligar a casa do usuário para testar.
  Para testar, use o modo dev ou uma cópia dos dados (com o `Local State`, senão os segredos não abrem).
- **Não gravar estados falsos no HA** (`POST /api/states/<entidade>`) de entidade de integração:
  se a central reinicia nesse meio tempo, a integração recusa o aparelho ("unique ID already
  exists"). Se precisar, apagar com `DELETE /api/states/<entidade>` e recarregar a integração.
- Não mandar comando a aparelho físico do usuário (porta, portão) sem ele autorizar na hora.
- Não capturar a tela inteira nem copiar pixels da tela: só a janela-alvo (`capturePage` do
  Electron ou `PrintWindow`). Se a imagem vier com outra coisa, apagar sem descrever.
- Não pôr "restart" nos contêineres: a casa existe com o Solar aberto (abrir liga, sair para).
- Não chamar o bot do Telegram de dois lugares com o mesmo token (o long-poll de um derruba o outro).
- Não emitir licenças nem mexer na chave privada sem o dono pedir; ela nunca vai ao GitHub.
- Não fazer commit ou push sem pedido (versões e releases fazem parte do pedido de "publicar").

## Armadilhas conhecidas

- **Grupos no HA**: `group.reload` só existe se algum grupo foi carregado na partida da central. Por
  isso o `homeassistant/solar/pessoas.yaml` (um grupo por perfil, gerado ao salvar moradores) existe
  desde a instalação ou a atualização, mesmo vazio.

- **Docker no Windows**: sempre `wsl docker ...`. A casa fica em `~/solar` no WSL; a porta do HA é
  a 8123 (configurável). O HA do mordomo também usa a 8123: não ligar os dois juntos.
- **Login no HA enquanto ele liga**: rede fora ou 5xx não é "acesso recusado" (`renovarCasa` lança
  `foraDoAr`); só 4xx manda para a tela de senha. Sem isso, o Solar pedia senha a cada boot.
- **Conexão com a central cai** quando o HA reinicia (atualização da casa, integração nova). O
  `central.mjs` reconecta sozinho e confere todos os estados a cada 15 s; a tela recarrega no
  evento `casa:recarregar`.
- **Versão no dev**: sem `app.setVersion` do `package.json`, o Solar do código achava que era a
  versão do Electron (37.x) e "atualizava" a casa para ela.
- **electron-builder local** falha com EBUSY em `default_app.asar` (o Windows trava o arquivo):
  instaladores só pela Action; para testar, baixar do Release (`gh release download`).
- **Instalador (NSIS)**: a janela do PowerShell roda por `nsExec` (sem console) e precisa de
  `ShowWindow` no evento `Shown`, senão nasce escondida.
- **Tuya (Xtend Tuya)**:
  - Lâmpada desligada no interruptor fica "Sem resposta" só quando a nuvem desiste dela (minutos).
    Não é defeito; não investigar.
  - O aparelho só ganha nome quando está ligado; fechadura e câmeras só no segundo carregamento da
    integração. Por isso o Solar recarrega a integração e renomeia os identificadores pelo nome do
    aparelho (`renomearPeloAparelho`), nunca pelo e-mail da conta.
  - O QR code é conferido direto na API da Tuya, sem tocar no fluxo: enviar o passo antes de o app
    confirmar faz a central gerar outro QR.
  - Pote e caixa de areia só obedecem pela nuvem (API "shadow"), e não pela integração. Testar com a
    nuvem de mentira do `checar.mjs`: servir ração ou limpar de verdade, só com o dono autorizando.
  - Uso do banheiro: a assistente lê a nuvem a cada 30 s (`pacote/assistente/pets.mjs`) e manda o evento `solar_pet`; os
    sensores vêm do `solar/pets.yaml`, gerado quando o Solar reconhece uma caixa. `pacote/assistente/tuya.mjs` é cópia de
    `src/main/tuya.mjs`, e `pacote/assistente/regras.mjs` de `src/main/regras.mjs` (as permissões do bot); o `checar.mjs` confere. Estatística pedida por semana ou mês traz zerado o primeiro período:
    pedir por dia e juntar na tela.
  - Câmera do pote ao vivo (WebRTC pela central): a oferta precisa pedir áudio também, senão o vídeo não vem.
  - Pote: a nuvem não diz quando falha a entrega. A assistente compara a programação (`meal_plan2`: dias, hora e minuto
    lidos como texto, porções e ligado) com a última refeição (`feed_record`, só a mais recente) e manda o evento
    `solar_pote`. A central só conta refeição ou problema mais novo que o último contado, e a primeira notícia só marca o
    ponto de partida: repetir o evento nunca conta duas vezes.
  - O app da Tuya mostra "Home Assistant" ao autorizar (é o cadastro do cliente; falta um do Solar).
  - Algumas fechaduras não abrem à distância (só quando alguém pede na própria porta): o Solar
    descobre na primeira tentativa (o estado não muda em 20 s) e o cartão vira só informação.
- **Presença por ARP mente** (o roteador responde pelo celular que saiu): confirmar com ping e só
  dar "fora" depois de alguns minutos. Automações de "saiu de casa" não rodam de madrugada.
- **Presença sem `device_tracker.see`** (sai da central na 2027.5): a assistente manda o evento `solar_presenca` e os
  rastreadores vêm do `solar/presenca.yaml`, gerado com os moradores (`pacoteDaPresenca`). Casa antiga passa para eles
  na atualização (`prepararPresenca`, em `pilha.mjs`), que tira os nossos do `known_devices.yaml`; sem isso, nasce um
  `device_tracker.<pessoa>_2` e ninguém chega nem sai.
- **Presença no Mac**: o Docker roda numa máquina virtual e o `arp-scan` da assistente só vê a rede dela. Lá, o
  `docker-compose.mac.yml` desliga a presença da assistente (`PRESENCA_NO_SOLAR`) e o Solar varre (`presenca.mjs`: UDP
  para encher a tabela ARP, `arp -an`, ping). O `arp` do Mac escreve o MAC sem os zeros (`a:b:c:...`).
- **Painel e firewall**: com a rede do Windows como "Pública" (e sem regra para o Solar), o celular não chega no painel,
  embora ele responda no próprio computador. O painel vem ligado (só um administrador desliga, `painel.ligado === false`) e,
  na primeira vez que liga, o Solar pede a regra `Solar-painel-<porta>` (só a porta, só `localsubnet`, com a confirmação
  de administrador, porque o instalador roda sem ele; `liberarNoFirewall` em `painel.mjs`). Recusada, não pergunta de novo
  sozinho (`painel.firewallRecusado`): Meu perfil mostra o botão. O instalado usa a 8133 e o
  dev a 8134, cada um com a sua regra; o app procura nas duas e marca o dev como "(desenvolvimento)". O navegador guarda o cookie pelo endereço sem olhar a porta: por isso o login do celular
  tem a porta no nome (`cookieDaPorta`), senão entrar num apagava o login do outro.
- **Bambu na rede**: com a rede do Windows como "Pública", o firewall descarta os anúncios SSDP das impressoras; por isso
  o `bambu-rede.mjs` também abre conexão na porta 8883 (o certificado traz o número de série). O código de acesso não
  aparece em lugar nenhum da rede: só no visor.
- **Bot próprio do morador** (`telegram_token`): a assistente ouve cada um num laço próprio, e a mensagem é tratada
  "dentro" do bot por onde chegou (`noBot`). Token já ouvido por outro programa dá 409 no `getUpdates`: o bot próprio
  espera 10 min e os avisos seguem pelo bot da casa; nunca repetir o token da casa num morador.
- **Xiaomi só pela nuvem**; **Alexa** não é usada. A Xiaomi Home só aceita devolver o login para
  `http://homeassistant.local:8123`. O login abre no navegador; se esse nome não chega à central deste computador
  (`voltaChegaNaCentral`), a pessoa cola o endereço da página que não abriu (`integracoes:volta-do-login`). A outra opção é
  uma janela do Solar (`integracoes:entrar`), que troca esse começo pelo endereço da central. A Xiaomi cria uma entidade
  por função (um robô aspirador passa de 250, nenhuma marcada como configuração): em Dispositivos fica só o aparelho em si
  (`quaisMostrarDaXiaomi`, com o nome do aparelho e a bateria do robô). A conexão dela com a nuvem cai sozinha a cada
  poucos minutos ("mips disconnect, 7" no registro) e volta em ~10 s, e nesse meio tempo todos os aparelhos dela ficam
  `unavailable`: a tela segue com o último estado por 60 s (`guardar`/`visto`, em `central.mjs`) antes de "Sem resposta". Região: a mesma do app (Brasil não está na lista: Singapura ou EUA).
- **`useEffect` sem chaves**: `useEffect(() => el.scrollIntoView())` devolve o que a chamada devolve, e nos Chrome novos
  (o WebView do celular) `scrollIntoView`/`scrollTo` devolvem uma Promise: o React a chama como limpeza ao desmontar e
  as telas caem ("X is not a function", tela vazia). Efeito que não devolve limpeza vai com chaves ou `void`. Se uma tela
  quebrar, o `Protecao.tsx` mostra o aviso e recarrega; no app, com a depuração USB ligada, `chrome://inspect` vê a página.
- **Imagem de fora não aparece** (ícone de imagem quebrada): a política do `src/renderer/index.html` (`img-src`) só deixa
  os domínios da lista. Imagem de um serviço novo (capa, pôster, logo) precisa do domínio dela lá.
- **Segredos cifrados na casa** (`cofre.mjs`): a chave fica só nos segredos do Solar (`chaveDaCasa`) e vai à assistente
  pela entrada de todo `docker compose` (`SOLAR_CHAVE`, em `pilha.mjs`): um `up` sem ela recriaria a assistente sem a
  chave. O Solar do código nunca cria a chave: usa a do instalado (a casa é a mesma) e, sem ela, grava legível e não
  regrava o que já está cifrado. Só cifra numa casa cujo compose já tem a `SOLAR_CHAVE` (`chaveParaGravar`).
- **Painel em HTTPS e HTTP na mesma porta**: a primeira letra da conexão escolhe (22, o começo do TLS). Pelo HTTP, só
  `/api/casa`, `/app.json` e `/app.apk` (o app de antes acha o Solar e se atualiza); o resto vai para o HTTPS. Testar com
  o Node: o `curl` do Windows (schannel) às vezes não mostra a resposta.
- **Segredos do dev**: `segredos.bin` é cifrado pelo `safeStorage` com a chave do `Local State` da
  mesma pasta de dados; copiar um sem o outro dá "Sem acesso à central".
