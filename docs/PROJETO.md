# O projeto Solar

Documento para quem desenvolve o Solar: o que estamos fazendo, como as peças se encaixam e por que
as decisões foram tomadas. As regras do dia a dia ficam no [CLAUDE.md](../CLAUDE.md); o que falta,
no [ROADMAP.md](../ROADMAP.md); o guia de quem instala, em [index.html](index.html).

## O que estamos fazendo

Uma casa inteligente que qualquer pessoa instala e usa sem saber o que é Docker ou Home Assistant.
O Solar é **um programa só**: instala a casa, liga e desliga junto com ela, mostra os aparelhos,
cadastra os moradores com o que cada um pode fazer, conecta as integrações (Tuya, ...) e se
atualiza sozinho. Por baixo, o Home Assistant faz o trabalho pesado (aparelhos, automações,
histórico), mas a interface dele é só o "modo avançado".

Origem: o **mordomo**, um projeto pessoal que cuida de uma casa só (painel num celular na parede,
bot do Telegram, câmeras, fechadura, presença, rotinas). Tudo o que funcionou lá é o desenho
inicial do Solar, agora genérico, opcional e sem nada da casa de origem.

### Princípios

1. **O morador só vê o Solar.** O HA é motor: tudo o que se faz por ele vira tela do Solar falando
   com a API. A interface do HA fica em Avançado, para o administrador.
2. **Nada fixo.** Nenhum aparelho, pessoa, IP ou cômodo no código. O Solar descobre (integrações,
   rede) ou pergunta (instalador, telas).
3. **Só usa o que está configurado.** Sem chave do Telegram, não há bot; sem Tuya, a aba fica vazia.
   Nada quebra por falta de integração.
4. **Cada um com o seu.** Moradores com perfil (Administrador, Morador, Criança, Visita) e permissões
   por aparelho, cômodo e tipo. Segredos pessoais (e-mail, agenda, bot próprio) só o dono vê.
5. **A casa existe com o Solar aberto.** Abrir liga os contêineres; sair (pelo ícone perto do relógio) para tudo, e fechar a janela só a esconde. Sem serviços
   escondidos rodando no computador.
6. **Sem chave de licença** (desde 2026-12-22): qualquer um instala e usa; nada é cortado.

## Como funciona

```
 Solar (Electron)                                  destino: este computador, WSL ou Raspberry (SSH)
 ┌──────────────────────────┐                      ┌──────────────────────────────────────────┐
 │ telas (React + TS)       │                      │ ~/solar (pacote/)                        │
 │   ▲  IPC por lista       │   executor.mjs       │  ├ solar-homeassistant  (a central, 8123)│
 │ main (src/main)  ────────┼──── docker compose ─►│  ├ solar-assistente     (presença, bot,  │
 │   central.mjs ───────────┼──── WebSocket/REST ─►│  │                       avisos :8126)   │
 │   config + segredos      │                      │  ├ .env (chaves da casa)                 │
 │   (safeStorage)          │                      │  └ moradores, permissões, segredos/<id>  │
 └──────────────────────────┘                      └──────────────────────────────────────────┘
```

- **Instalação** (`fluxo.mjs`): destino → nome da casa → chaves dos serviços →
  copia o `pacote/`, sobe os contêineres e configura o HA pela API (usuário, nome, fuso, idioma)
  sem abrir as telas dele.
- **Acesso à central** (`ha.mjs`, `central.mjs`): o Solar guarda o *refresh token* do HA cifrado e
  entra sozinho. A tela Casa vem de uma conexão WebSocket viva: estados chegam por evento, e um
  vigia confere tudo a cada 15 s e reconecta se a central reiniciar.
- **Moradores e permissões** (`moradores.mjs`, `permissoes.mjs`): cada morador tem login (o do HA,
  no grupo do perfil) e uma Pessoa no HA. Permissão = `oculto | ver | controlar`, por entidade >
  cômodo > tipo > casa, com conjuntos reutilizáveis e atribuídos aos perfis, de fábrica ou criados (tela Perfis). O Administrador tem sempre acesso total.
- **Integrações** (`integracoes.mjs`): o Solar instala o componente (ex.: Xtend Tuya), conduz o
  *config flow* do HA com telas próprias (código de usuário, QR code conferido a cada 5 s) e depois
  arruma os nomes dos aparelhos.
- **Pote de ração e caixa de areia** (`pets.mjs`, `tuya.mjs`): a central não traz esses aparelhos
  inteiros; o Solar lê e comanda pela nuvem da Tuya (Access ID e Secret) e junta ao painel da casa,
  com as mesmas permissões. A nuvem não avisa mudanças: com a tela aberta, o Solar pergunta a cada 1 min.
- **Uso do banheiro dos pets** (`banheiro.mjs`, `pacote/assistente/pets.mjs`): a assistente lê a caixa a cada 30 s e manda
  o evento `solar_pet`; a central guarda estado, alarme e as somas de visitas e limpezas (para sempre, por hora). Daí saem
  o gráfico da página da caixa e a rotina `banheiro_sem_uso`, que só aparece na casa que tem uma caixa.
- **Pote de ração** (mesmo caminho, evento `solar_pote`): a assistente lê a última refeição (`feed_record`) e a programação
  do app (`meal_plan2`); horário ligado que passa 20 min sem refeição depois dele é problema na entrega (a regra do
  mordomo: a Tuya não tem campo de falha). A central guarda a última refeição (com a próxima programada) e as somas de
  refeições, porções e problemas, contando só o que é mais novo que o último contado. Rotinas `pote_sem_servir` e
  `pote_problema`, só na casa que tem pote.
- **Câmera do pote** (`Camera.tsx`, `casa:camera-*`): WebRTC da central (`camera/webrtc/offer`); o programa só repassa a
  conversa e confere a permissão, o vídeo (H.265) vai direto para a tela. A câmera da Tuya só manda vídeo se a oferta pedir áudio também.
- **Assistente** (`pacote/assistente`): presença (ARP + ping → evento `solar_presenca`), bot do
  Telegram (`/status`, `/luzes`, `/cenas` com botões (a porta fica fora do bot), `/casa`, `/help`; quem não é da casa recebe um código
  e os administradores são avisados) e avisos (`script.solar_avisar` → porta 8126). Os comandos (`comandos.mjs`) leem a
  casa pela API REST (o cômodo de cada aparelho por um modelo, `/api/template`) e as permissões do `permissoes.json`
  com `regras.mjs`, cópia de `src/main/regras.mjs`; o botão guarda a ação na memória (o Telegram só leva 64 bytes),
  vale só no chat que recebeu e confere a permissão de novo ao agir.
- **Telegram de cada morador** (`src/main/telegram.mjs`, `LigarTelegram.tsx`): o Solar gera um código de uso único
  (10 min), guarda só o resumo (sha256) em `telegram-convites.json` na casa e mostra o link `t.me/<bot>?start=<código>`
  com QR. A assistente recebe o `/start <código>`, confere, responde e manda o evento `solar_telegram` (resumo e chat);
  o Solar que cuida da casa confere de novo e grava `telegram_chat` em `moradores.json` (`ligarTelegram`). A tela de
  Moradores não muda o chat. O menu do "/" é por chat (`setMyCommands` com `scope`), só com o que o morador pode.
- **Quem não é da casa no bot** (`pacote/assistente/telegram.mjs`, `moradorPeloBot` no `main.mjs`): a mensagem de um
  chat privado desconhecido vira um pedido aos administradores com botões de dado fixo (`p:`, `i:`, `f:<perfil>`, que
  sobrevivem a reinício e só valem para admin). Ignorar guarda o chat por 30 dias; permitir pede o perfil (nunca
  admin). Fora da Visita, o bot pede login e senha e apaga a mensagem da senha (`deleteMessage`). O pedido vai ao
  Solar em `assistente-dados/novos/<id>.json` (volume `/dados` da assistente, só do dono) e o evento
  `solar_morador_novo` leva só o id: a central guarda os eventos, a senha não pode passar por ela. O Solar lê, apaga,
  cria pelo `salvarMoradoresCasa` e liga o chat; se recusar, deixa `<id>.erro`. A assistente confere a cada 15 s
  (morador criado, `.erro` ou 5 min sem resposta) e avisa a pessoa e os administradores.
- **Páginas do mordomo** (`src/renderer/mordomo/`): `paginas.ts` lista as páginas do painel do mordomo, cada uma com
  `pc` (aparece no Solar, como sublink de Casa na lateral) ou só para o painel na parede (com o porquê). Por enquanto
  todas são prévia (`Previa.tsx`: o lugar e o que vão mostrar); cada uma vira tela de verdade quando for trabalhada.
- **Meu perfil** (`MeuPerfil.tsx`, `perfil:*` no `main.mjs`, `salvarMeuPerfil` no `fluxo.mjs`): qualquer sessão lê
  e muda só o próprio morador: nome e `CAMPOS_PESSOAIS` (os segredos passam pelo `mesclar` com o login da própria
  pessoa como "eu"). A senha troca com `trocarSenha` (`ha.mjs`): entra com a atual (confere quem é), chama
  `config/auth_provider/homeassistant/change_password` e desfaz esse acesso. Conectado pela rede, só a senha muda.
  O "Salvar" de Moradores não tira ninguém (a tela pode estar velha): só `moradores:remover` tira.
- **Remover morador** (`moradores:remover`, `salvarMoradoresCasa`): quem some da lista sai por inteiro: `person/delete` e
  `config/auth/delete` (nunca o dono; ninguém remove a si mesmo), segredos, regras próprias em `permissoes.json` e o
  chat em `telegram-removidos.json`, que a assistente lê: apaga o menu (`deleteMyCommands`) e não responde nem abre
  pedido. O link do Telegram (Meu perfil) ainda liga, se a pessoa for cadastrada de novo.
- **Visitas pelo bot** (`pacote/assistente/visitas.mjs`): `/visita` e `/hospede` (admin e Morador) guardam o
  convidado em `/dados/visitas.json` com prazo e um código; o link `t.me/<bot>?start=v<código>` liga um Telegram só.
  O convidado vira um "morador" de perfil Visita para as permissões (`comoMorador`), sem `/status` nem `/casa`;
  mensagem livre vira recado para quem cadastrou. A central recebe o evento `solar_visita` (nomes e prazo, sem código
  nem chat) e o `solar/casa.yaml` faz dele o `binary_sensor.visita_em_casa` (template por evento, que guarda o
  estado ao reiniciar); os blueprints de casa vazia o contam junto do `group.solar_visitas`. A cada 30 s, quem venceu
  sai, com aviso à pessoa e a quem cadastrou, e o menu do chat é apagado.
- **Identidade da casa**: o `casaId` da configuração, sorteado na instalação (nas casas antigas, o da licença que
  existia até 2026-12-22); o código público do anúncio na rede sai dele.
- **Atualização**: tag `v*` → Action gera os instaladores → o Solar baixa sozinho, e ao abrir uma
  versão nova atualiza a casa (pacote e contêineres), preservando o que é da casa (`solar.json`).

## Decisões e porquês

| Decisão | Por quê |
|---|---|
| Electron, telas em JS puro | Um programa para os três sistemas, sem etapa de build nas telas; o modo dev recarrega na hora |
| HA em contêiner com `network_mode: host` | Descoberta de aparelhos (mDNS) e presença por ARP precisam da rede da casa |
| Sem `restart` nos contêineres | A casa é do Solar: fechar o programa desliga tudo, sem nada escondido rodando |
| Segredos cifrados pelo sistema (`safeStorage`) | O token da central não fica legível no disco |
| Segredos da casa cifrados com a chave do Solar (`cofre.mjs`, 2026-12-23) | O `.env` e os segredos dos moradores não ficam legíveis na pasta da casa nem nas cópias dela; a chave só no Solar que cuida da casa (reinstalar do zero perde os segredos, que cada um preenche de novo) |
| Painel do celular em HTTPS com certificado próprio (2026-12-23) | A senha e o login não passam abertos no Wi-Fi; sem autoridade nenhuma, o app guarda a marca na primeira conexão (o navegador avisa uma vez) |
| Permissões barradas no processo principal | A tela pode ser alterada; o `main` não |
| Integrações pelo config flow da API | O morador não vê o HA, e o Solar reaproveita todas as integrações dele |
| Instaladores só pela Action | Build local trava no Windows; a Action gera os três sistemas iguais |
| Nomes pelo aparelho, não pela conta | A Tuya cria identificadores com o e-mail da conta quando o aparelho chega sem nome |

## O avatar

O companion do mordomo, refeito (regras combinadas em 2026-12-22). Do mordomo vêm a ideia e o comportamento; o traço,
não: o desenho tem que ser profissional, e isso vale para cada parte do avatar e para qualquer desenho do Solar.

- **Só os olhos**, sem corpo nem boca: as emoções saem da forma, da cor e do movimento deles. É o primeiro avatar; outros
  podem vir depois.
- **Cada morador escolhe** o dele numa aba própria de Meu perfil (Avatar). É outra visão do app do celular: a página
  Avatar, no menu, nos dois modos (Meu celular e Painel da casa). O computador fica sem avatar por enquanto.
- **Fantasias entram** (datas como o Natal), como no mordomo, para todos os avatares.
- **Dicionário de humores** ([HUMORES.md](HUMORES.md)): um catálogo único dos humores (o que cada um comunica, quando entra, por quanto tempo, a
  prioridade entre eles e a animação de base: pálpebras, tamanho, cor, olhar, pulo). Ele é a base de todo avatar: cada
  avatar faz todos os humores do dicionário, do jeito dele. Humor novo entra primeiro no dicionário e depois é feito em
  todos os avatares existentes; avatar novo nasce fazendo todos. Os tipos conferem: o dicionário fica em
  `src/renderer/avatar/humores.ts`, e cada avatar declara `Record<Humor, ...>` e `Record<Momento, ...>` (faltou um, a
  checagem não passa).
- **Ver antes de fazer**: cada animação (um humor, uma fantasia, um avatar) é mostrada ao dono numa prévia, antes de
  ir para o celular. As prévias ficam no Solar, em Avançado > Avatares, uma por avatar, com o mesmo código que vai
  para o celular (`src/renderer/avatar/`).
- **Desenho em pixel art** (pedido em 2026-12-22): uma grade fixa (64 × 36 nos Olhos), ampliada em escala inteira, sem
  suavizar (`image-rendering: pixelated`); paleta curta feita à mão, com quatro tons por cor (realce, claro, base,
  sombra) e dois para o brilho, em anéis sólidos em volta, sem pontilhado; luz só na borda (um pixel claro em cima, um
  de sombra embaixo) e o reflexo fixo; formas por superelipse (ovais cheios, sem degraus de octógono) e tamanhos pares;
  tudo em pixels inteiros (inclinar a cabeça é um olho um pixel acima do outro: girar estragaria os pixels). Uma cor no
  dia a dia (ciano), âmbar (a cor do Solar) só para "pede atenção"; expressões pelas pálpebras, sem esmagar o olho;
  sóbrio, sem emoji. Os Olhos: `src/renderer/avatar/olhos.ts`.
- **Movimento**: piscar como gente (fecha rápido, abre mais devagar, às vezes duas vezes); olhar com salto rápido que
  passa um pouco do ponto e assenta; aceleração natural em tudo; só transições curtas disparadas por acontecimentos, sem
  animação infinita (roda liso no Android 5).
- **Humores de partida** (os do mordomo): normal, feliz, surpreso, atento (aviso), dúvida (pergunta), curioso, tédio,
  cochilo e dormindo (de madrugada) e desligado (sem a casa); reage a quem chega, à porta, aos avisos, à música (dança),
  ao robô limpando e à impressora 3D imprimindo. No celular, toque é carinho, dois toques um pulo e esfregar dá cócegas.

## O mordomo como referência

O que existe no mordomo e onde isso está no Solar. Ao trazer uma peça, seguir os princípios acima.

| No mordomo | No Solar | Observação |
|---|---|---|
| Home Assistant como hub, Docker no WSL | Feito | A central da casa, instalada e ligada pelo Solar |
| Presença por ARP + ping, "fora" só depois de alguns minutos | Feito (assistente) | Celular de cada morador cadastrado nas telas, não no código |
| Avisos (`script.mordomo_avisar`: painel em casa, Telegram fora) | Parcial | `script.solar_avisar`; falta o painel |
| Bot do Telegram com fila de envio | Parcial | `/status`, `/luzes`, `/cenas`, `/casa`, `/help`; faltam visitas, tarefas, `/historico`, `/semana` |
| Painel num celular na parede (React) | Feito | As mesmas telas, servidas pelo Solar da casa na rede (`painel.mjs`); o celular entra com o login do morador |
| Blueprints (luzes, presença) | Feito | No pacote; todo aparelho é campo, toda integração opcional |
| Tuya (luzes, fechadura, câmeras, pote de ração) | Parcial | Conexão pelo Solar, pote de ração e caixa de areia feitos; câmeras a fazer |
| Fechadura: estado, bateria, histórico, senha temporária para visitas | Parcial | Cartão com bateria; histórico e senha a fazer |
| Visitas e hóspedes (bot limitado, Wi-Fi de visita) | Parcial | Perfil Visita feito; bot e Wi-Fi a fazer |
| Câmera H.265 → MJPEG | A fazer | |
| Bambu Lab (impressora, timelapse) | A fazer | Só com as chaves |
| Xiaomi (aspirador, luminária) | A fazer | Login na janela da Xiaomi |
| Agente no Windows (CPU, mídia, Bluetooth) | A fazer | Avaliar o que é útil para outras casas |
| Agenda (.ics de cada morador, na Casa e na página Agenda) | Feito | `src/main/agenda.mjs`; o link nunca sai do processo principal |
| Tempo (gráfico de 24 h, próximos dias e 30 dias pelo Open-Meteo, na Casa e na página Tempo) | Feito | `src/main/previsao.mjs` e `central.tempo()`; sem chave, coordenadas da central arredondadas |
| Extras (séries, cinema, eventos, Duolingo, Todoist) | Séries, cinema (sessões do Ingresso.com) e Todoist feitos (2026-12-21); eventos e o lembrete do Duolingo (2026-12-23) também | Por morador, com os segredos dele (link pessoal) |

## Aprendizados herdados

As armadilhas do mordomo que continuam valendo estão no [CLAUDE.md](../CLAUDE.md#armadilhas-conhecidas).
As principais: Docker sempre pelo WSL, presença por ARP mente, lâmpada Tuya desligada no
interruptor não é defeito, comandos de rotina sem checar o estado da nuvem, e fechaduras que não
abrem à distância.
