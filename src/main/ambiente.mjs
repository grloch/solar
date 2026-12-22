// Confere se o destino consegue rodar a casa (Docker + Compose) e ajuda a instalar o que falta.
// Windows: tudo roda no Ubuntu do WSL (o Docker Desktop não é usado). Mac: Docker Desktop ou
// Colima. Linux e Raspberry: Docker nativo.
import { spawn, spawnSync } from 'node:child_process';
import { rodar } from './executor.mjs';
import { t } from './traduzir.mjs';

const INSTALAR_DOCKER_LINUX =
  'curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker "$USER" && echo && echo "Pronto. Feche este terminal e clique em Conferir de novo no Solar."';

export async function detectar(destino) {
  const r = { plataforma: process.platform, destino: destino?.tipo || 'local' };

  if (r.destino === 'local' && process.platform === 'win32') {
    const wsl = await rodar(destino, 'echo ok', { tempo: 60000 });
    r.wsl = wsl.codigo === 0 && wsl.saida.includes('ok');
    if (!r.wsl) {
      r.falta = 'wsl';
      r.explicacao = t('O Windows precisa do WSL (o Linux dentro do Windows) com o Ubuntu. Instala uma vez e pede para reiniciar o computador.');
      return r;
    }
  }

  const d = await rodar(
    destino,
    'command -v docker >/dev/null || { echo SEM_DOCKER; exit 0; }; docker version --format "{{.Server.Version}}" 2>/dev/null || echo SEM_SERVIDOR; docker compose version --short 2>/dev/null || echo SEM_COMPOSE; uname -m',
    { tempo: 60000 },
  );
  if (d.codigo !== 0 && destino?.tipo === 'ssh') {
    r.falta = 'ssh';
    r.explicacao = t('Não consegui entrar por SSH ({erro}). Libere a chave SSH deste computador no aparelho (ssh-copy-id) e confira o endereço.', { erro: d.erro || t('sem resposta') });
    return r;
  }
  const linhas = d.saida.split('\n').map((l) => l.trim());
  if (linhas.includes('SEM_DOCKER')) {
    r.falta = 'docker';
    r.explicacao =
      process.platform === 'darwin' && r.destino === 'local'
        ? t('Falta o Docker. No Mac, instale o Docker Desktop (docker.com) ou o Colima (brew install colima docker docker-compose && colima start).')
        : t('Falta o Docker. O Solar abre um terminal com o instalador oficial (pede a sua senha do sistema).');
    return r;
  }
  if (linhas.includes('SEM_SERVIDOR')) {
    r.falta = 'docker_parado';
    r.explicacao = t('O Docker está instalado, mas parado (ou o seu usuário ainda não está no grupo docker: saia e entre de novo no sistema).');
    return r;
  }
  if (linhas.includes('SEM_COMPOSE')) {
    r.falta = 'compose';
    r.explicacao = t('Falta o Docker Compose (plugin "docker compose").');
    return r;
  }
  r.docker = linhas[0];
  r.compose = linhas[1];
  r.arquitetura = linhas[2];
  // Porta do HA ocupada por outro programa (que não seja o HA do próprio Solar).
  const porta = Number(destino?.portaHa) || 8123;
  const ocupada = await rodar(
    destino,
    `docker ps --filter name=solar-homeassistant --format x | grep -q x && exit 0; (ss -ltn 2>/dev/null || netstat -ltn 2>/dev/null) | grep -qE '[:.]${porta}[[:space:]]' && echo OCUPADA`,
    { tempo: 20000 },
  );
  if (ocupada.saida.includes('OCUPADA')) {
    r.portaOcupada = porta;
    r.explicacao = t('A porta {porta} já está em uso neste aparelho (outro Home Assistant?). Escolha outra porta para o HA do Solar em "Avançado" (ex.: {outra}).', { porta, outra: porta + 1 });
    return r;
  }
  r.pronto = true;
  return r;
}

// Abre um terminal no computador com o comando que instala o que falta. A pessoa acompanha e
// digita a senha do sistema quando pedir; depois clica em "Conferir de novo".
export function preparar(destino, falta) {
  if (falta === 'wsl') {
    // Pede administrador (UAC). Depois do reinício, o Ubuntu termina de instalar sozinho.
    abrir('powershell', ['-NoProfile', '-Command', 'Start-Process wsl -ArgumentList "--install","-d","Ubuntu" -Verb RunAs']);
    return t('Abri a instalação do WSL (aceite o pedido de administrador). Ao terminar, reinicie o computador, abra o Ubuntu uma vez para criar o usuário e volte aqui.');
  }
  if (falta === 'docker' || falta === 'compose') {
    if (destino?.tipo === 'ssh') {
      return t('Rode no aparelho (por SSH): {INSTALAR_DOCKER_LINUX}', { INSTALAR_DOCKER_LINUX });
    }
    if (process.platform === 'darwin') {
      abrir('open', ['https://www.docker.com/products/docker-desktop/']);
      return t('Abri a página do Docker Desktop. Instale, abra uma vez e volte aqui.');
    }
    terminal(INSTALAR_DOCKER_LINUX);
    return t('Abri um terminal com o instalador oficial do Docker. Siga por lá (pede a sua senha).');
  }
  if (falta === 'docker_parado') {
    if (process.platform === 'darwin') {
      abrir('open', ['-a', 'Docker']);
      return t('Abri o Docker Desktop. Espere ele ficar pronto e confira de novo.');
    }
    terminal('sudo service docker start || sudo systemctl start docker; echo; echo "Pronto. Volte ao Solar."');
    return t('Abri um terminal para ligar o Docker.');
  }
  return t('Nada a instalar.');
}

function abrir(cmd, args) {
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false });
  p.on('error', () => {});
  p.unref();
}

// Terminal visível com um comando de bash (no Windows, dentro do WSL).
function terminal(script) {
  const segurar = `${script}; echo; read -p "Enter para fechar"`;
  if (process.platform === 'win32') {
    abrir('cmd', ['/c', 'start', 'Solar', 'wsl', '-e', 'bash', '-lc', segurar]);
  } else if (process.platform === 'darwin') {
    abrir('osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(segurar)}`]);
  } else {
    // Tenta os terminais mais comuns do Linux.
    for (const [texto, ...a] of [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xterm', '-e']]) {
      if (spawnSync('sh', ['-c', `command -v ${texto}`]).status === 0) {
        abrir(texto, [...a, 'bash', '-lc', segurar]);
        return;
      }
    }
  }
}
