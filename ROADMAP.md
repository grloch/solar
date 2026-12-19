# Roadmap do Solar

## Feito (0.1, 2026-12-19)

- [x] Programa em Electron (Windows, Mac, Linux) com bandeja, janela da casa e atualização pelos Releases
- [x] Instalação passo a passo: chave, destino (este computador/WSL ou SSH), casa, serviços, instalar
- [x] Configuração inicial do HA sem as telas dele (usuário, nome, fuso, idioma) e entrada automática na janela
- [x] Porta do HA configurável (outro HA no mesmo aparelho)
- [x] Moradores com perfis (Administrador, Morador, Criança), login no HA no grupo do perfil e Pessoa
- [x] Chaves da casa (`.env`), com colar o `.env` de outra instalação (o pessoal vai para o morador)
- [x] Licença por casa (chave assinada + lista pública assinada, corte só da assistente)
- [x] Blueprints de luzes e presença no pacote; sensor "Casa vazia"
- [x] Segredos por morador (`segredos/<id>.json`, 600): só o próprio morador grava; o administrador vê só se estão preenchidos
- [x] Teste de instalação de ponta a ponta (`scripts/teste-instalar.mjs`), 23 conferências passando

## Próximo

- [ ] **Link pessoal do morador**: a assistente manda (bot) um link de uso único onde o morador preenche os
  segredos dele (e-mail, Todoist, agendas, bot próprio) sem passar pelo administrador; cifrar os arquivos de
  segredos em repouso
- [ ] **Assistente no pacote**: o relay, o bot, a presença e o painel do mordomo, genéricos (sem nada de
  uma casa), lendo `moradores.json` e o `.env`; serviços listados em `solar.json > mordomo`
- [ ] **Perfis aplicados na assistente**: o bot e o painel consultam `PERFIS[...].pode` antes de atender;
  avisos da criança (chegou/saiu) para os administradores
- [ ] **HA sem as telas dele**: telas do Solar para cômodos, aparelhos, integrações (formulário genérico dos
  config flows, com a janela do fabricante só no login de conta), automações por blueprint, histórico e
  backup; a interface do HA fica em "Avançado"
- [ ] Refazer as telas do painel junto (o Solar como lugar para testar tudo)
- [ ] Documentação com as capturas (`scripts/captura.mjs`) e GitHub Pages
- [ ] Fixar a versão do HA no pacote e só atualizar depois de testar
- [ ] Assinatura dos instaladores (Apple e Microsoft) para atualizar sem aviso no Mac
- [ ] Electron atual (precisa do Node 22 na máquina de desenvolvimento)
- [ ] Desinstalar (parar e apagar a casa, com confirmação dupla)
