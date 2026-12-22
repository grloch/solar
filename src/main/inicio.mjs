// Abrir o Solar quando o computador liga (Meu perfil, Este computador). No Windows e no Mac, o item de login do
// sistema; no Linux, um .desktop em ~/.config/autostart. Aberto assim, o Solar começa minimizado (--ao-ligar) e liga a
// casa como sempre. Só no Solar instalado: o do código (npm run dev) apontaria para o Electron, e não para o Solar.
import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const AO_LIGAR = '--ao-ligar';
const WIN = process.platform === 'win32';
const LINUX = process.platform === 'linux';
const desktop = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'solar.desktop');

export const podeIniciarComSistema = () => app.isPackaged;

export function iniciaComSistema() {
  if (!app.isPackaged) return false;
  if (LINUX) return fs.existsSync(desktop());
  const s = app.getLoginItemSettings(WIN ? { args: [AO_LIGAR] } : undefined);
  // No Windows, desligado no Gerenciador de Tarefas (Aplicativos de inicialização) conta como desligado.
  return WIN ? Boolean(s.executableWillLaunchAtLogin) : Boolean(s.openAtLogin);
}

export function iniciarComSistema(sim) {
  if (!app.isPackaged) throw new Error('Só no Solar instalado.');
  if (LINUX) {
    const arq = desktop();
    if (!sim) return fs.rmSync(arq, { force: true });
    // O AppImage diz onde está por APPIMAGE; o process.execPath dele é de uma pasta temporária.
    const exe = process.env.APPIMAGE || process.execPath;
    fs.mkdirSync(path.dirname(arq), { recursive: true });
    fs.writeFileSync(arq, `[Desktop Entry]\nType=Application\nName=Solar\nExec="${exe}" ${AO_LIGAR}\nX-GNOME-Autostart-enabled=true\n`);
    return;
  }
  app.setLoginItemSettings({ openAtLogin: Boolean(sim), ...(WIN ? { args: [AO_LIGAR], enabled: Boolean(sim) } : {}) });
}

// O Solar abriu porque o computador ligou (e não porque alguém clicou).
export const abriuAoLigar = () => process.argv.includes(AO_LIGAR) || (process.platform === 'darwin' && Boolean(app.getLoginItemSettings().wasOpenedAtLogin));
