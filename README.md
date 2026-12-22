# Solar

A casa num programa só. O Solar instala e cuida do **Home Assistant** e da **assistente da casa**
(contêineres neste computador ou num Raspberry Pi), mostra a casa numa janela própria, guarda as
chaves dos serviços, cadastra os moradores (cada um com o seu mordomo e o seu perfil) e se atualiza
sozinho.

Windows, Mac e Linux, em inglês, português e espanhol. Documentação: [em português](docs/pt.html),
[in English](docs/index.html) e [en español](docs/es.html) (também em Avançado › Documentação, no programa, no
idioma de quem usa). Instaladores nos [Releases](https://github.com/grloch/solar/releases).

## Desenvolvimento

Regras, o que não fazer e armadilhas: [CLAUDE.md](CLAUDE.md). Visão, arquitetura e o mordomo como
referência: [docs/PROJETO.md](docs/PROJETO.md).

```sh
npm install
npm run dev               # abre o Solar do código e recarrega sozinho ao salvar (dados em Solar-dev, ícone de eclipse)
npm start                 # abre o Solar
npm run telas             # gera as telas (React) em src/renderer/dist; o start e o dev já fazem
npm run check             # tipos, sintaxe e testes sem Electron (o CI roda antes de gerar os instaladores)
npx electron scripts/captura.mjs <pasta>     # capturas das telas
npx electron scripts/teste-instalar.mjs   # instalação de ponta a ponta (HA na 8124)
```

O Electron 37 é o mais novo que ainda instala com o Node 20; ele traz o Node 22 por dentro (com
`WebSocket`, usado na configuração do HA). Com o Node 22 na máquina, dá para subir para o atual.

## Peças

| Pasta | O que é |
|---|---|
| `src/main/` | Processo principal: `main.mjs` (janela, bandeja, IPC), `fluxo.mjs` (instalar, moradores), `pilha.mjs` (contêineres), `executor.mjs` (local, WSL ou SSH), `ambiente.mjs` (Docker), `ha.mjs` (configuração inicial do HA), `moradores.mjs` (perfis), `env.mjs`, `config.mjs` (segredos com `safeStorage`) |
| `src/renderer/` | Telas (React + TypeScript): instalação passo a passo e o console (Casa, Dispositivos, Moradores, Perfis, Status e Avançado: central, Chaves, Versão, Documentação) |
| `pacote/` | O que vai para `~/solar` no destino: `docker-compose.yml`, configuração do HA, os blueprints e a assistente (`assistente/`: presença, bot do Telegram e avisos). `solar.json` diz o que é da casa (preservado) e o que é da assistente |
| `docs/` | Documentação (GitHub Pages e a aba do programa) |

## Regras

- Tudo em português (código, telas, docs, commits `Área: o que mudou`).
- **Nada da casa de ninguém aqui**: sem IPs, MACs, nomes ou entidades fixas. Tudo vem do instalador.
- **Só usa o que está configurado**: integração sem chave fica de fora, sem erro. Nos blueprints, todo
  aparelho é um campo e toda integração é opcional.
- **Sem chave de licença**: qualquer um instala e usa.
- Segredos fora do git.

