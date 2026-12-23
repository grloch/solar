# Dicionário de humores do avatar

A base de todo avatar do Solar (regras em [PROJETO.md](PROJETO.md), seção O avatar). Cada avatar faz **todos** os
humores daqui, do jeito dele; o dicionário diz o que cada humor comunica, quando entra e sai, quem ganha quando dois
valem ao mesmo tempo e a animação de base, que cada avatar traduz para o próprio desenho. Os textos de animação abaixo
são os do primeiro avatar, os **Olhos**.

Humor novo: entra primeiro aqui (com todos os campos), depois é feito em todos os avatares, cada um com a prévia
aprovada (Avançado > Avatares). Avatar novo nasce fazendo todos. No código, o dicionário é o `src/renderer/avatar/humores.ts`,
e os tipos não deixam um avatar esquecer um humor ou um momento.

Versão de 2026-12-22, a partir do companion do mordomo, sem o que é da casa dele.

## Como as peças se juntam

- **Humor**: o estado que está na cara do avatar agora. Um só por vez, escolhido pela prioridade.
- **Fundo**: os humores que duram enquanto a situação dura (aviso aberto, madrugada, sem a casa).
- **Reação**: humor curto, disparado por um momento (um toque, alguém chegou); passa sozinho e volta ao fundo.
- **Momento**: o que acontece (toque, chegada, porta...). O avatar decide com que reação responde: é a personalidade
  dele (a tabela Momentos traz o padrão; um avatar pode trocar).
- **Mania**: uma cena curta que o avatar faz sozinho, de tempos em tempos, só quando está tranquilo (humor normal, sem
  aviso, ninguém tocando). Usa os humores daqui; não é humor.
- **Fantasia**: a roupa da data. Fica por cima de qualquer humor, salvo onde a tabela diz que some.

## A animação de base: as partes

Cada humor descreve estas partes. Ausente quer dizer "como no normal".

| Parte | O que é |
|---|---|
| Abertura | Quanto as pálpebras deixam ver: a de cima desce, a de baixo sobe (0% fechado, 100% normal, mais que isso arregalado) |
| Forma | O desenho do olho: normal, arco (o sorriso dos olhos), traço (fechado), assimétrico (um diferente do outro) |
| Tamanho | Escala dos olhos (1 = normal) |
| Cor | Base (a do dia a dia), âmbar (pede atenção), apagada (sem vida) |
| Brilho | O halo em volta: normal, forte, fraco, nenhum |
| Olhar | Para onde as íris apontam e como se movem |
| Cabeça | Inclinação e altura do conjunto (pulo, amassar na chegada) |
| Piscar | Ritmo das piscadas neste humor |
| Entrada e saída | Como chega e como vai embora (tempo e curva) |

Regras que valem para todos: movimento com aceleração natural (nada linear); olhar em salto rápido, passando um pouco
do ponto e assentando; piscar fecha rápido (cerca de 70 ms) e abre mais devagar (cerca de 110 ms); só transições curtas
disparadas por acontecimentos, nunca animação infinita (o celular fraco e o Android 5 têm de rodar liso).

## Prioridade

Do mais forte ao mais fraco. Vale o primeiro que estiver valendo.

1. desligado
2. pego
3. as reações (cócegas, feliz, surpreso, indignado, sem jeito, curioso, bocejo, pigarro): vale a mais recente
4. dúvida
5. atento
6. dormindo
7. cochilo
8. tédio
9. normal

## Os humores

### normal
- **Comunica**: está tudo bem; a casa está viva.
- **Entra**: quando nenhum outro vale.
- **Sai**: quando outro vale.
- **Prioridade**: 9 (o fundo de tudo).
- **Duração**: enquanto nada mais valer.
- **Animação**: abertura 100%, forma normal, tamanho 1, cor base, brilho normal. Olhar: olha em volta a cada 3 a 8 s (40% das vezes volta ao centro), em saltos curtos. Piscar: a cada 2,5 a 7 s, 20% das vezes duas seguidas. Com música do morador tocando, dança (ver Música); com um robô aspirador limpando, o olhar vai de um lado ao outro a cada 2,2 s, acompanhando.
- **Fantasia**: aparece.

### feliz
- **Comunica**: gostei (carinho, alguém chegou, respondeu a pergunta).
- **Entra**: momentos carinho, pulo, chegada, resposta.
- **Sai**: sozinho, no fim da duração.
- **Prioridade**: 3 (reação).
- **Duração**: 1,8 s (toque) a 4 s (chegada).
- **Animação**: forma arco (a pálpebra de baixo sobe e o olho vira um sorriso), abertura 60%, brilho forte, cabeça sobe num pulinho (14 px no carinho, 30 px na chegada) e amassa ao pousar. Sem piscar.
- **Fantasia**: aparece.

### cócegas
- **Comunica**: está fazendo cócegas.
- **Entra**: momento cócegas (esfregar rápido na tela).
- **Sai**: sozinho.
- **Prioridade**: 3 (reação).
- **Duração**: 2,2 s.
- **Animação**: forma arco bem fechado (abertura 40%), cabeça balança de um lado ao outro 6 vezes (±6°, 180 ms cada), brilho forte.
- **Fantasia**: aparece.

### surpreso
- **Comunica**: opa, aconteceu algo (porta abriu, aviso chegando, soltou do colo).
- **Entra**: momentos porta, aviso, solto.
- **Sai**: sozinho; se foi um aviso, passa para atento ou dúvida.
- **Prioridade**: 3 (reação).
- **Duração**: 0,9 s (solto) a 2,5 s (porta, aviso).
- **Animação**: arregala (abertura 120%, tamanho 1,1, forma mais redonda), entrada em 120 ms com um leve passar do ponto; no aviso, um pulo de 20 px. Sem piscar enquanto dura.
- **Fantasia**: aparece.

### pego
- **Comunica**: está no colo (o dedo segurando).
- **Entra**: momento colo (segurar o dedo no avatar por 0,6 s, só no celular: no computador não se segura nada).
- **Sai**: ao soltar (vira surpreso, o "ploft").
- **Prioridade**: 2.
- **Duração**: enquanto segura.
- **Animação**: o conjunto sobe 30 px; olhos um pouco arregalados (abertura 110%), olhar segue o dedo. Ao soltar, cai e amassa (altura 0,8 por 180 ms).
- **Fantasia**: aparece.

### sem jeito
- **Comunica**: vergonha, encabulado (usado nas manias e em elogio).
- **Entra**: por uma mania ou momento que peça.
- **Sai**: sozinho.
- **Prioridade**: 3 (reação).
- **Duração**: 1,5 a 2,5 s.
- **Animação**: olhar para baixo e para o lado, abertura 70%, forma levemente arco, tamanho 0,95; piscar rápido duas vezes no meio.
- **Fantasia**: aparece.

### indignado
- **Comunica**: desconfiança, "hum, sei" (mania olhar desconfiado).
- **Entra**: por uma mania.
- **Sai**: sozinho.
- **Prioridade**: 3 (reação).
- **Duração**: 2,4 s.
- **Animação**: pálpebra de cima desce reta até 55% (olhos apertados), olhar de lado devagar e de volta, sem piscar.
- **Fantasia**: aparece.

### curioso
- **Comunica**: algo chamou a atenção (o pet usando a caixa de areia, uma mania de caçar algo).
- **Entra**: novidade da casa que não pede nada (o banheiro do pet ocupado), ou uma mania.
- **Sai**: sozinho.
- **Prioridade**: 3 (reação).
- **Duração**: 1,8 a 5 s.
- **Animação**: forma assimétrica (um olho abre 110%, o outro 85%), cabeça inclina 6°, olhar fixo num ponto, piscar devagar uma vez.
- **Fantasia**: aparece.

### bocejo
- **Comunica**: sono chegando (mania).
- **Entra**: por uma mania, mais quando está perto do tédio.
- **Sai**: sozinho.
- **Prioridade**: 3 (reação).
- **Duração**: 1,6 s.
- **Animação**: os olhos se apertam até virar traço, ficam 0,8 s, e reabrem devagar até 85%; cabeça sobe um pouco e volta.
- **Fantasia**: aparece.

### pigarro
- **Comunica**: "ahem", chamando a atenção para algo que está esperando (uma pergunta sem resposta há tempo).
- **Entra**: por uma mania ou a cada tanto numa pergunta aberta.
- **Sai**: sozinho.
- **Prioridade**: 3 (reação).
- **Duração**: 1,2 s.
- **Animação**: dois tranquinhos rápidos da cabeça para a frente (amassa 0,95 e volta), olhos fecham a 60% em cada um, olhar para a frente.
- **Fantasia**: aparece.

### dúvida
- **Comunica**: a casa fez uma pergunta e espera a resposta (os botões estão embaixo).
- **Entra**: uma pergunta com botões aberta para quem usa (aviso:novo do tipo pergunta).
- **Sai**: a pergunta é respondida (aqui ou em outro lugar) ou vence.
- **Prioridade**: 4.
- **Duração**: enquanto a pergunta estiver aberta.
- **Animação**: forma assimétrica (um olho 100%, o outro 75%, alternando), cor âmbar, a cabeça inclina para um lado e para o outro (±7°) a cada 1,8 s, olhando para cima nesse lado; 30% das vezes uma piscada. Um "?" desenhado pode aparecer ao lado, no traço do avatar.
- **Fantasia**: aparece, mas sem o que cubra a pergunta embaixo.

### atento
- **Comunica**: a casa tem um aviso para você.
- **Entra**: um aviso aberto para quem usa (aviso:novo sem botões), depois do surpreso da chegada dele.
- **Sai**: o aviso é dispensado ou vence.
- **Prioridade**: 5.
- **Duração**: enquanto o aviso estiver aberto.
- **Animação**: abertura 105%, cor âmbar, brilho forte, olhar para a frente (para quem olha), piscar mais espaçado (a cada 5 a 9 s). O avatar encolhe um pouco para dar lugar ao texto do aviso.
- **Fantasia**: aparece.

### dormindo
- **Comunica**: é madrugada; a casa está quieta.
- **Entra**: no horário da noite do aparelho (o mesmo do modo noturno do celular, em Protetor e noite; sem ele, das 23h às 7h).
- **Sai**: no fim da noite; um toque acorda por 1 minuto (passa por surpreso e volta ao normal).
- **Prioridade**: 6.
- **Duração**: a noite toda.
- **Animação**: forma traço (fechados), cor base escurecida, brilho fraco, olhos um pouco mais baixos. A cada 6 a 10 s, uma respiração: o conjunto sobe 3 px devagar e desce (transição disparada, não animação sem fim). Sem piscar.
- **Fantasia**: aparece (o gorro de dormir de uma fantasia, se houver, vale aqui).

### cochilo
- **Comunica**: ninguém deu atenção faz tempo; está cochilando de dia.
- **Entra**: 15 minutos depois de entrar em tédio, sem música nem robô limpando.
- **Sai**: qualquer toque ou novidade da casa (passa por surpreso).
- **Prioridade**: 7.
- **Duração**: até a próxima atenção.
- **Animação**: abertura 20% (quase fechados), brilho fraco; a cabeça cai devagar até inclinar 5° e, de tempos em tempos (8 a 14 s), dá um tranco para cima e cai de novo.
- **Fantasia**: aparece.

### tédio
- **Comunica**: nada acontece há um tempo.
- **Entra**: 10 minutos sem toque nem novidade da casa, sem música nem robô limpando.
- **Sai**: qualquer atenção (volta ao normal) ou, depois de 15 minutos, cochilo.
- **Prioridade**: 8.
- **Duração**: até 15 minutos.
- **Animação**: abertura 70% (pálpebra de cima pesada), olhar devagar e largo, para cima e para os cantos; piscar lento (fecha em 120 ms, abre em 200 ms). Manias de bocejo ficam mais frequentes.
- **Fantasia**: aparece.

### desligado
- **Comunica**: sem conexão com a casa (o Solar fechado ou o celular fora do Wi-Fi de casa).
- **Entra**: a conexão com o Solar cai.
- **Sai**: a conexão volta (passa por surpreso e depois feliz, rápido: "voltei").
- **Prioridade**: 1.
- **Duração**: enquanto estiver sem conexão.
- **Animação**: cor apagada, brilho nenhum, abertura 100% mas sem olhar nem piscar: parado, como uma tela desligada. Entrada devagar (600 ms, apagando).
- **Fantasia**: some (o avatar está sem vida).

## Momentos

O que acontece e a reação padrão. Um avatar pode trocar a reação (a personalidade dele), nunca o momento.

| Momento | O que é | Reação padrão |
|---|---|---|
| carinho | Um toque rápido | feliz, pulinho de 14 px, 1,8 s |
| pulo | Dois toques rápidos (em até 350 ms) | feliz, pulo de 34 px, 1,8 s |
| cócegas | Esfregar rápido (mais que 1,2 largura de tela em 1,2 s) | cócegas, 2,2 s |
| colo | Segurar o dedo 0,6 s (só no celular) | pego |
| solto | Soltar do colo | surpreso, 0,9 s |
| arrastar | Mover o dedo sem soltar | o olhar segue o dedo |
| chegada | O dono do avatar chega em casa | feliz, pulo de 30 px, 4 s |
| porta | Uma porta da casa abre (sensor de porta que a casa tiver) | surpreso, 2,5 s |
| aviso | Um aviso ou pergunta chega para quem usa | surpreso, pulo de 20 px, 2,5 s; depois atento ou dúvida |
| resposta | Quem usa respondeu uma pergunta | feliz, pulinho de 14 px, 1,8 s |
| pet | O banheiro do pet ficou ocupado (se a casa tiver) | curioso, 5 s |
| voltou | A conexão com a casa voltou | surpreso 0,5 s, depois feliz 1,5 s |

## Música

Com a música do morador tocando (o Spotify dele) e o avatar em normal: dança, uma batida a cada 0,6 s, numa
coreografia de 16 batidas. Em toda batida a cabeça balança (6 px) e inclina (±4°); a cada 2, o olhar vai de um lado
ao outro; na 8ª, um pulinho de 16 px; da 13ª à 16ª, olhos de feliz com o balanço maior (10 px, ±7°). Para quando a
música para ou outro humor entra, e volta ao centro.

## Impressora 3D

Com uma impressora 3D imprimindo (das que o morador vê) e o avatar em normal, sem música: a cada 4 a 6 minutos (a
primeira uns 3 s depois que ela começa), uma cena de uns 5 s. Olha para baixo, concentrado (pálpebras a 28%), e uma
torrezinha de 6 × 6 pixels sobe entre os olhos, camada por camada, com o bico (um "T" de 3 pixels, no realce) indo de
um lado ao outro, cada camada num sentido; os olhos acompanham o bico. Pronta, olha para ela um instante, depois para
quem está ali com olhos de feliz e um pulinho, pisca e, com o olho fechado, a peça some. Outro humor no meio da cena: a
peça some na hora.

## Manias

Cenas curtas, cada uma com o próprio relógio sorteado entre o mínimo e o máximo. Só com o avatar tranquilo.

| Mania | A cada | O que faz |
|---|---|---|
| piscadela | 3 a 8 min | Um olho pisca sozinho |
| três piscadas | 2 a 6 min | Três piscadas seguidas e rápidas |
| olhar desconfiado | 5 a 12 min | indignado, olhando de lado |
| revira os olhos | 6 a 14 min | O olhar dá a volta por cima |
| vesgo | 10 a 25 min | As íris vão para o meio, por um instante, e voltam |
| persegue algo invisível | 4 a 10 min | O olhar corre atrás de algo que passa pela tela |
| caça uma mosca | 8 a 18 min | curioso, segue devagar; no bote, surpreso e uma piscada |
| boceja | 8 a 20 min | bocejo |

Os tempos máximos acima são de partida e podem ser ajustados nas prévias.

## Fantasias

- Datas: Natal, Ano Novo, Páscoa e Carnaval (as móveis calculadas pelo ano). Aparece na semana da data (dos 6 dias
  antes até o dia).
- Cada morador escolhe em Meu perfil, na aba Avatar: automática (pela data), nenhuma ou uma fixa.
- A fantasia é um desenho por cima do avatar, no mesmo traço profissional, e segue o movimento dele: pula junto,
  acompanha um pouco o olhar e escorrega no cochilo e no sono. Cada avatar tem todas as fantasias.
- Nos Olhos: gorro de Papai Noel (Natal), chapéu de festa (Ano Novo), tiara com orelhas de coelho (Páscoa) e máscara
  de colombina com plumas (Carnaval). Com chapéu, os olhos descem 3 pixels para caber; a pergunta da Dúvida vai um
  pouco mais para o lado, para não encostar nela.
- Onde some ou muda, diz o campo Fantasia de cada humor.

## Onde o avatar aparece

- No app do celular, como outra visão: a página Avatar, no menu, a tela inteira com o avatar (`avatar/PaginaAvatar.tsx`).
  Vale nos dois modos: no Meu celular, com o avatar do morador; no Painel da casa, com o padrão. No painel, a página fica
  (não volta sozinha à Casa) e o protetor de tela não entra por cima: de madrugada, o avatar dorme.
- "Usar como avatar", nas opções do app (Configurações, no menu): o aparelho fica no avatar. O app abre nele, sem a
  barra de cima e sem o voltar; três toques no canto de baixo, à direita, em 3 s, mostram a barra por 6 s (o quarto toque é no menu, se quiser). O avatar é a home: voltar leva a ele. O avatar é a tela de
  descanso (nos dois modos): as páginas voltam para ele com as regras do painel (a Casa em 30 s sem toque), e o protetor
  e a noite da parede não entram. Fica guardado no aparelho.
- A ideia é um celular a mais, ao lado do painel da casa, só para o avatar: por isso, usado como avatar, ele não fala os
  avisos nem mostra as faixas e as perguntas (o painel e os celulares de cada um fazem isso); o avatar reage pelo humor.
- No computador, ainda não (Para estudar, no roadmap; decidido em 2026-12-22).
- O fundo na página: pergunta aberta (Dúvida), aviso (Atento), madrugada da meia-noite às 6 h (Dormindo), 3 min sem toque
  (Tédio), 12 min (Cochilo), senão Normal; o Spotify tocando faz cantar; um aviso novo é o momento Aviso ou Pergunta.
