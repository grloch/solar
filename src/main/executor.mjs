// Onde a casa roda: "local" (este computador; no Windows, dentro do WSL) ou "ssh" (ex.: um
// Raspberry Pi na rede). Tudo vira um comando de bash no destino, para o resto do programa não
// precisar saber qual é.
import { spawn } from 'node:child_process';
import { t } from './traduzir.mjs';

// Aspas simples seguras para o bash.
export const aspas = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

function comando(destino, script) {
  if (destino?.tipo === 'ssh') {
    const alvo = destino.usuario ? `${destino.usuario}@${destino.host}` : destino.host;
    const extra = destino.porta ? ['-p', String(destino.porta)] : [];
    // BatchMode: sem perguntar senha (a chave SSH precisa estar liberada; ver a documentação).
    return ['ssh', [...extra, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', alvo, `bash -lc ${aspas(script)}`]];
  }
  if (process.platform === 'win32') {
    const distro = destino?.distro ? ['-d', destino.distro] : [];
    return ['wsl', [...distro, '-e', 'bash', '-lc', script]];
  }
  return ['bash', ['-lc', script]];
}

// Roda um script no destino. aoSair(linha) recebe a saída aos poucos (para o registro da instalação).
export function rodar(destino, script, { entrada, aoSair, tempo = 0 } = {}) {
  // Casa de outro aparelho da rede (rede.mjs): este Solar só a usa, nunca mexe nos contêineres nem nos arquivos.
  if (destino?.tipo === 'rede') return Promise.resolve({ codigo: -1, saida: '', erro: t('A casa roda em outro aparelho. Isso se faz no Solar que cuida dela.') });
  const [cmd, args] = comando(destino, script);
  return new Promise((resolve) => {
    let saida = '';
    let erro = '';
    let proc;
    try {
      proc = spawn(cmd, args, { windowsHide: true });
    } catch (e) {
      return resolve({ codigo: -1, saida: '', erro: String(e.message || e) });
    }
    const timer = tempo ? setTimeout(() => proc.kill(), tempo) : null;
    // O wsl.exe escreve em UTF-16 quando ele mesmo dá erro; o bash do outro lado, em UTF-8.
    const texto = (b) => (b.length > 1 && b[1] === 0 ? b.toString('utf16le') : b.toString('utf8'));
    proc.stdout.on('data', (b) => { const item = texto(b); saida += item; aoSair?.(item); });
    proc.stderr.on('data', (b) => { const item = texto(b); erro += item; aoSair?.(item); });
    proc.on('error', (e) => { erro += String(e.message || e); });
    proc.on('close', (codigo) => {
      if (timer) clearTimeout(timer);
      resolve({ codigo: codigo ?? -1, saida: saida.trim(), erro: erro.trim() });
    });
    if (entrada != null) proc.stdin.end(entrada);
    else proc.stdin.end();
  });
}

// Grava um arquivo no destino (caminho relativo à pasta da casa, ~/solar).
export async function escrever(destino, caminho, conteudo, { privado = false } = {}) {
  const p = `$HOME/solar/${caminho}`;
  const script = `set -e; mkdir -p "$(dirname ${p.replace(/'/g, '')})"; cat > "${p}"${privado ? `; chmod 600 "${p}"` : ''}`;
  const r = await rodar(destino, script, { entrada: conteudo });
  if (r.codigo !== 0) throw new Error(t('Não consegui gravar {caminho}: {v}', { caminho, v: r.erro || r.saida }));
}

export async function ler(destino, caminho) {
  const r = await rodar(destino, `cat "$HOME/solar/${caminho}" 2>/dev/null`);
  return r.codigo === 0 ? r.saida : null;
}
