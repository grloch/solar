// O computador da casa visto do celular (as páginas Computador e Bluetooth, só do painel): CPU, memória, disco,
// bateria, os processos que mais gastam, o que toca no Windows (com os botões de mídia) e a bateria dos aparelhos
// Bluetooth. É o próprio Solar que lê (no mordomo era um agente à parte), e só enquanto alguém olha: cada leitura
// vale alguns segundos e o PowerShell do Bluetooth fecha sozinho quando ninguém pergunta mais.
// Fora do Windows: CPU, memória, disco e processos pelo sistema; mídia e Bluetooth não.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { t, nt } from './traduzir.mjs';

const NO_WINDOWS = process.platform === 'win32';
const METRICAS_MS = 2500;
const MIDIA_MS = 2000;
const TOPO = 30;
const BLUETOOTH_MS = 10e3; // o PowerShell relê a cada 10 s
const BLUETOOTH_PARA_MS = 2 * 60e3; // ninguém perguntou em 2 min: fecha
const ESPECTRO_PARA_MS = 6e3; // o celular pede a cada 2 s enquanto mostra os gráficos; sem pedido, fecha
const ESPECTRO_VOLTA_MS = 3e3; // caiu (o som do Windows mudou de aparelho): sobe de novo
const CONECTADO_MS = 3 * 60e3; // aparelho que pisca (teclado e mouse que trocam de computador) segue conectado por 3 min

function rodar(prog, args, timeout = 20e3) {
  return new Promise((ok) => execFile(prog, args, { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, out) => ok(err ? '' : String(out))));
}
// O PowerShell escreve na página de código do console (acentos e símbolos viravam lixo, como no "tocando agora"):
// todo script começa pedindo UTF-8, que é como o Node lê.
const UTF8 = '[Console]::OutputEncoding=[Text.Encoding]::UTF8;$OutputEncoding=[Text.Encoding]::UTF8;';
// Um texto entre aspas simples no PowerShell. Ele também fecha a aspa com as curvas (‘ ’ ‚ ‛): todas viram duas, senão
// o nome de um aparelho Bluetooth (que vem de fora) escaparia das aspas e rodaria como comando.
export const aspas = (texto) => `'${String(texto).replace(/['\u2018\u2019\u201a\u201b]/g, (a) => a + a)}'`;
const ps = (script, timeout) => rodar('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', UTF8 + script], timeout);

const SCRIPT_METRICAS = `
$ErrorActionPreference='SilentlyContinue'
$os=Get-CimInstance Win32_OperatingSystem
$cpu=(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
$nucleos=[Environment]::ProcessorCount
$d=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'"
$b=Get-CimInstance Win32_Battery | Select-Object -First 1
$p=Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -notin '_Total','Idle' } |
  ForEach-Object { [pscustomobject]@{ nome=($_.Name -replace '#\\d+$',''); pid=[int]$_.IDProcess; cpu=[math]::Round($_.PercentProcessorTime / $nucleos); memMB=[math]::Round($_.WorkingSetPrivate / 1MB) } }
[pscustomobject]@{
  cpu=[int]$cpu
  memoria=@{ totalMB=[math]::Round($os.TotalVisibleMemorySize/1KB); usadaMB=[math]::Round(($os.TotalVisibleMemorySize-$os.FreePhysicalMemory)/1KB) }
  disco=@{ totalGB=[math]::Round($d.Size/1GB); livreGB=[math]::Round($d.FreeSpace/1GB) }
  bateria=$(if ($b) { @{ pct=[int]$b.EstimatedChargeRemaining; carregando=($b.BatteryStatus -eq 2) } } else { $null })
  processos=@($p)
} | ConvertTo-Json -Depth 4 -Compress
`;

// Os processos de mesmo nome viram uma linha (como o Gerenciador de Tarefas agrupa os do navegador), com as somas.
export function juntarProcessos(lista, topo = TOPO) {
  const por = new Map();
  for (const p of Array.isArray(lista) ? lista : []) {
    if (!p || typeof p.nome !== 'string') continue;
    const cpu = Number(p.cpu) || 0;
    const mem = Number(p.memMB) || 0;
    const j = por.get(p.nome) || { nome: p.nome, cpu: 0, memMB: 0, quantos: 0 };
    j.cpu += cpu;
    j.memMB += mem;
    j.quantos += 1;
    por.set(p.nome, j);
  }
  return [...por.values()].sort((a, b) => b.cpu - a.cpu || b.memMB - a.memMB).slice(0, topo);
}

async function metricasWindows() {
  const d = JSON.parse((await ps(SCRIPT_METRICAS, 25e3)) || 'null');
  if (!d) throw new Error(t('Não deu para ler o computador.'));
  return { cpu: Number(d.cpu) || 0, memoria: d.memoria, disco: d.disco, bateria: d.bateria || null, processos: juntarProcessos(d.processos) };
}

// Fora do Windows: a CPU pela diferença entre duas leituras do os.cpus(), os processos pelo ps.
let cpuAntes = null;
function cpuAgora() {
  const item = os.cpus().reduce((s, c) => { const v = Object.values(c.times); return { ocioso: s.ocioso + c.times.idle, total: s.total + v.reduce((a, b) => a + b, 0) }; }, { ocioso: 0, total: 0 });
  const antes = cpuAntes;
  cpuAntes = item;
  if (!antes || item.total === antes.total) return 0;
  return Math.round(100 * (1 - (item.ocioso - antes.ocioso) / (item.total - antes.total)));
}
async function metricasDoSistema() {
  const disco = await fs.statfs(os.homedir()).then((s) => ({ totalGB: Math.round((s.blocks * s.bsize) / 2 ** 30), livreGB: Math.round((s.bavail * s.bsize) / 2 ** 30) })).catch(() => null);
  const saida = await rodar('ps', ['-axo', 'pcpu=,rss=,comm=']);
  const nucleos = os.cpus().length || 1;
  const processos = saida.split('\n').map((l) => /^\s*([\d.]+)\s+(\d+)\s+(.+)$/.exec(l)).filter(Boolean)
    .map((m) => ({ nome: m[3].split('/').pop(), cpu: Math.round(Number(m[1]) / nucleos), memMB: Math.round(Number(m[2]) / 1024) }));
  return {
    cpu: cpuAgora(),
    memoria: { totalMB: Math.round(os.totalmem() / 2 ** 20), usadaMB: Math.round((os.totalmem() - os.freemem()) / 2 ** 20) },
    disco,
    bateria: null,
    processos: juntarProcessos(processos),
  };
}

// --- Encerrar um programa (todos os processos de mesmo nome, como a linha da lista) ---
// O que segura o sistema, a casa (o WSL e o Docker, onde a central roda) e o próprio Solar não se encerram por aqui.
const PROTEGIDOS = [
  'system', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'svchost', 'fontdrvhost', 'dwm',
  'explorer', 'sihost', 'ctfmon', 'audiodg', 'spoolsv', 'memory compression', 'secure system', 'msmpeng', 'searchindexer', 'wmiprvse', 'runtimebroker', 'taskhostw', 'startmenuexperiencehost', 'shellexperiencehost', 'searchhost', 'textinputhost', 'idle',
  'vmmem', 'vmmemwsl', 'vmcompute', 'wsl', 'wslservice', 'wslhost', 'wslrelay', 'docker', 'dockerd', 'com.docker.backend', 'docker desktop',
  'solar', 'electron', 'node', 'powershell', 'pwsh', 'conhost',
  'launchd', 'kernel_task', 'windowserver', 'loginwindow', 'systemd', 'init', 'xorg', 'gnome-shell', 'kwin_x11', 'kwin_wayland',
];
export const podeEncerrar = (nome) => {
  const n = String(nome || '').trim().toLowerCase().replace(/\.exe$/, '');
  return Boolean(n) && n.length <= 80 && !/[\\/'"`$;|&<>]/.test(n) && !PROTEGIDOS.includes(n) && !n.startsWith('com.docker');
};

// --- Mídia do Windows (a mesma do painel de volume: Spotify, navegador, qualquer app que avisa o sistema) ---
const MIDIA_PRE = `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Esperar($op, [Type]$tipo) { $t=$asTask.MakeGenericMethod($tipo).Invoke($null, @($op)); $t.Wait(5000) | Out-Null; $t.Result }
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$mgr=Esperar ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$atual=$mgr.GetCurrentSession()
`;
const SCRIPT_MIDIA = `${MIDIA_PRE}
$lista=@()
foreach ($s in $mgr.GetSessions()) {
  $p=Esperar ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $lista+=[pscustomobject]@{ app=$s.SourceAppUserModelId; titulo=$p.Title; artista=$p.Artist;
    estado=[string]$s.GetPlaybackInfo().PlaybackStatus; atual=($atual -and $s.SourceAppUserModelId -eq $atual.SourceAppUserModelId) }
}
ConvertTo-Json @($lista) -Compress
`;
// Os botões: os de faixa vão à sessão atual do Windows (sem sessão, à tecla de mídia); o volume é a tecla (o som todo).
const TECLA = { alternar: 179, proxima: 176, anterior: 177, volmais: 175, volmenos: 174, mudo: 173 };
const DA_SESSAO = { alternar: 'TryTogglePlayPauseAsync', proxima: 'TrySkipNextAsync', anterior: 'TrySkipPreviousAsync' };
export const ACOES_DE_MIDIA = Object.keys(TECLA);
function scriptDaAcao(acao) {
  const tecla = `$w=New-Object -ComObject WScript.Shell; 1..${acao.startsWith('vol') ? 2 : 1} | ForEach-Object { $w.SendKeys([string][char]${TECLA[acao]}) }`;
  const metodo = DA_SESSAO[acao];
  return metodo ? `${MIDIA_PRE}\nif ($atual) { [void](Esperar ($atual.${metodo}()) ([bool])) } else { ${tecla} }` : tecla;
}

// O nome do app pelo id do Windows: "Spotify.exe" -> "Spotify", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic" -> "ZuneMusic".
export function nomeDoApp(id) {
  const s = String(id || '');
  const conhecidos = { spotify: 'Spotify', chrome: 'Chrome', msedge: 'Edge', firefox: 'Firefox', vlc: 'VLC', zunemusic: t('Música'), zunevideo: t('Filmes e TV') };
  const base = s.split('!').pop().split('\\').pop().replace(/\.exe$/i, '').split('.').pop() || s;
  return conhecidos[base.toLowerCase()] || base;
}
export function limparMidia(lista) {
  return (Array.isArray(lista) ? lista : [lista]).filter((m) => m && (m.titulo || m.app)).map((m) => ({
    app: nomeDoApp(m.app),
    titulo: String(m.titulo || ''),
    artista: String(m.artista || ''),
    tocando: m.estado === 'Playing',
    atual: Boolean(m.atual),
  })).sort((a, b) => Number(b.atual) - Number(a.atual) || Number(b.tocando) - Number(a.tocando));
}

// --- Bluetooth: um PowerShell aberto relê a cada 10 s (abrir o PowerShell é o que custa) ---
const SCRIPT_BLUETOOTH = `
$ErrorActionPreference='SilentlyContinue'
$bat='{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$con='{83DA6326-97A6-4088-9453-A1923F573B29} 15'
while ($true) {
$devs=@(Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match '^BTH(LE|ENUM|HFENUM|LEDEVICE)' })
$props=if ($devs) { Get-PnpDeviceProperty -InstanceId $devs.InstanceId -KeyName $bat,$con } else { @() }
$saida=foreach ($d in $devs) {
  $p=$props | Where-Object { $_.InstanceId -eq $d.InstanceId }
  $b=($p | Where-Object { $_.KeyName -eq $bat }).Data
  if ($b -ne $null) { [pscustomobject]@{ nome=$d.FriendlyName; bateria=[int]$b; conectado=[bool](($p | Where-Object { $_.KeyName -eq $con }).Data) } }
}
[Console]::Out.WriteLine((ConvertTo-Json @($saida) -Compress))
[Console]::Out.Flush()
Start-Sleep -Milliseconds ${BLUETOOTH_MS}
}
`;

// Junta as leituras: um aparelho aparece uma vez por serviço (fica o conectado); "conectado" é visto conectado nos
// últimos 3 min; "carregando" é a bateria subindo entre leituras (o Windows não diz).
// Esquecer um aparelho (desparear, como em Configurações do Windows): pelo endereço de cada aparelho com esse nome, com
// o Pairing.UnpairAsync do Windows (serve para o Bluetooth LE, como mouses e teclados novos, e para o clássico; o
// BluetoothRemoveDevice antigo não despareia os LE). Devolve quantos saíram. Para voltar, parear de novo no aparelho.
export const scriptEsquecer = (nome) => `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Esperar($op, [Type]$tipo) { $t=$asTask.MakeGenericMethod($tipo).Invoke($null, @($op)); [void]$t.Wait(20000); $t.Result }
[void][Windows.Devices.Bluetooth.BluetoothLEDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
[void][Windows.Devices.Bluetooth.BluetoothDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
[void][Windows.Devices.Enumeration.DeviceUnpairingResult,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
$end='{2BD67D8B-8BEB-48D5-87E0-6CDA3428040A} 1'
$alvo=${aspas(nome)}
$saiu=0
$vistos=@{}
foreach ($d in @(Get-PnpDevice | Where-Object { $_.FriendlyName -eq $alvo -and $_.InstanceId -match '^BTH(LE|ENUM)\\\\DEV_' })) {
  $a="$((Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName $end -ErrorAction SilentlyContinue).Data)"
  if (-not $a -or $vistos.ContainsKey($a)) { continue }
  $vistos[$a]=1
  $n=[Convert]::ToUInt64($a, 16)
  $dev=Esperar ([Windows.Devices.Bluetooth.BluetoothLEDevice]::FromBluetoothAddressAsync($n)) ([Windows.Devices.Bluetooth.BluetoothLEDevice])
  if (-not $dev) { $dev=Esperar ([Windows.Devices.Bluetooth.BluetoothDevice]::FromBluetoothAddressAsync($n)) ([Windows.Devices.Bluetooth.BluetoothDevice]) }
  if (-not $dev) { continue }
  $r=Esperar ($dev.DeviceInformation.Pairing.UnpairAsync()) ([Windows.Devices.Enumeration.DeviceUnpairingResult])
  if ("$($r.Status)" -in 'Unpaired','AlreadyUnpaired') { $saiu++ }
}
[Console]::Out.WriteLine($saiu)
`;

export function juntarBluetooth(lista, memoria, agora = Date.now()) {
  const por = new Map();
  for (const a of Array.isArray(lista) ? lista : [lista]) {
    if (!a || typeof a.nome !== 'string' || typeof a.bateria !== 'number') continue;
    if (a.conectado) memoria.visto.set(a.nome, agora);
    if (!por.has(a.nome) || a.conectado) por.set(a.nome, a);
  }
  return [...por.values()].map((a) => {
    const antes = memoria.bateria.get(a.nome);
    if (antes == null || antes !== a.bateria) memoria.subiu.set(a.nome, antes != null && a.bateria > antes);
    memoria.bateria.set(a.nome, a.bateria);
    return { nome: a.nome, bateria: Math.max(0, Math.min(100, a.bateria)), conectado: agora - (memoria.visto.get(a.nome) ?? 0) < CONECTADO_MS, carregando: Boolean(memoria.subiu.get(a.nome)) };
  }).sort((a, b) => Number(b.conectado) - Number(a.conectado) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function criarComputador() {
  let metricas = null; // { em, promessa }
  let midia = null;
  const bt = { proc: null, lista: [], lido: false, ultimoPedido: 0, parar: null, visto: new Map(), bateria: new Map(), subiu: new Map() };

  function ligarBluetooth() {
    bt.ultimoPedido = Date.now();
    if (bt.proc || !NO_WINDOWS) return;
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', UTF8 + SCRIPT_BLUETOOTH], { windowsHide: true });
    bt.proc = proc;
    let resto = '';
    proc.stdout.on('data', (b) => {
      const linhas = (resto + b).split('\n');
      resto = linhas.pop();
      for (const l of linhas) {
        if (!l.trim()) continue;
        try {
          bt.lista = juntarBluetooth(JSON.parse(l), bt);
          bt.lido = true;
        } catch {}
      }
    });
    proc.on('exit', () => {
      if (bt.proc === proc) bt.proc = null;
    });
    clearInterval(bt.parar);
    bt.parar = setInterval(() => {
      if (Date.now() - bt.ultimoPedido < BLUETOOTH_PARA_MS) return;
      clearInterval(bt.parar);
      bt.proc?.kill();
      bt.proc = null;
    }, 30e3);
  }

  // O espectro do som (espectro.cs, compilado pelo PowerShell): 30 linhas por segundo, cada uma para aoQuadro.
  // O PowerShell não lê de dentro do app.asar: o código vai antes para a pasta temporária.
  const esp = { proc: null, ultimoPedido: 0, parar: null, volta: null, aoQuadro: null };
  function arquivoDoEspectro() {
    const destino = path.join(os.tmpdir(), 'solar-espectro.cs');
    const codigo = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'espectro.cs'), 'utf8');
    let atual = '';
    try {
      atual = readFileSync(destino, 'utf8');
    } catch {}
    if (atual !== codigo) return fs.writeFile(destino, codigo, 'utf8').then(() => destino);
    return Promise.resolve(destino);
  }
  async function subirEspectro() {
    if (esp.proc || !NO_WINDOWS) return;
    esp.proc = 'subindo';
    let arquivo;
    try {
      arquivo = await arquivoDoEspectro();
    } catch {
      esp.proc = null;
      return;
    }
    if (Date.now() - esp.ultimoPedido > ESPECTRO_PARA_MS) {
      esp.proc = null;
      return;
    }
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -Path ${aspas(arquivo)}; [Espectro]::Rodar()`], { windowsHide: true });
    esp.proc = proc;
    let resto = '';
    proc.stdout.on('data', (b) => {
      const linhas = (resto + b).split('\n');
      resto = linhas.pop();
      const ultima = linhas.map((l) => l.trim()).filter((l) => /^[0-9a-f]{64}$/i.test(l)).pop();
      if (ultima) esp.aoQuadro?.(ultima);
    });
    proc.stderr.on('data', () => {});
    proc.on('exit', () => {
      if (esp.proc === proc) esp.proc = null;
      clearTimeout(esp.volta);
      esp.volta = setTimeout(() => Date.now() - esp.ultimoPedido < ESPECTRO_PARA_MS && subirEspectro(), ESPECTRO_VOLTA_MS);
    });
    clearInterval(esp.parar);
    esp.parar = setInterval(() => {
      if (Date.now() - esp.ultimoPedido < ESPECTRO_PARA_MS) return;
      clearInterval(esp.parar);
      pararEspectro();
    }, 2e3);
  }
  function pararEspectro() {
    clearTimeout(esp.volta);
    const p = esp.proc;
    esp.proc = null;
    if (p && p !== 'subindo') p.kill();
  }

  return {
    windows: NO_WINDOWS,
    // Mantém o espectro correndo por mais alguns segundos (quem mostra os gráficos pede de novo a cada 2 s).
    espectro(aoQuadro) {
      if (!NO_WINDOWS) return false;
      esp.aoQuadro = aoQuadro;
      esp.ultimoPedido = Date.now();
      void subirEspectro();
      return true;
    },
    metricas() {
      if (metricas && Date.now() - metricas.em < METRICAS_MS) return metricas.promessa;
      const promessa = (NO_WINDOWS ? metricasWindows() : metricasDoSistema()).then((m) => ({ ...m, processos: m.processos.map((p) => ({ ...p, podeEncerrar: podeEncerrar(p.nome) })), nome: os.hostname(), ligadoHaS: Math.round(os.uptime()) }));
      metricas = { em: Date.now(), promessa };
      promessa.catch(() => (metricas = null));
      return promessa;
    },
    midia() {
      if (!NO_WINDOWS) return Promise.resolve(null);
      if (midia && Date.now() - midia.em < MIDIA_MS) return midia.promessa;
      const promessa = ps(SCRIPT_MIDIA, 10e3).then((s) => limparMidia(JSON.parse(s || '[]'))).catch(() => []);
      midia = { em: Date.now(), promessa };
      return promessa;
    },
    // Só um nome que está na lista agora (a última leitura) e não é protegido.
    async encerrar(nome) {
      if (!podeEncerrar(nome)) throw new Error(t('Esse programa não se encerra pelo celular.'));
      const lista = (await (metricas?.promessa ?? this.metricas()).catch(() => null))?.processos || [];
      if (!lista.some((p) => p.nome === nome)) throw new Error(t('Esse programa não está mais aberto.'));
      if (NO_WINDOWS) await ps(`Stop-Process -Name ${aspas(nome)} -Force -ErrorAction Stop`, 15e3);
      else await rodar('pkill', ['-x', String(nome)], 15e3);
      metricas = null;
    },
    async acaoDeMidia(acao) {
      if (!NO_WINDOWS) throw new Error(t('Os botões de mídia só funcionam no Windows.'));
      if (!ACOES_DE_MIDIA.includes(acao)) throw new Error(t('Pedido desconhecido.'));
      await ps(scriptDaAcao(acao), 10e3);
      midia = null;
    },
    async esquecerBluetooth(nome) {
      if (!NO_WINDOWS) throw new Error(t('Isso só funciona no Windows.'));
      if (!bt.lista.some((a) => a.nome === nome)) throw new Error(t('Esse aparelho não está na lista.'));
      const saiu = Number((await ps(scriptEsquecer(nome), 60e3)).trim());
      if (!saiu) throw new Error(t('O Windows não esqueceu o aparelho. Tente em Configurações, Bluetooth, no computador.'));
      bt.lista = bt.lista.filter((a) => a.nome !== nome);
      return saiu;
    },
    // null: ainda lendo (a primeira leitura leva alguns segundos) ou fora do Windows (windows: false).
    bluetooth() {
      ligarBluetooth();
      return bt.lido ? bt.lista : null;
    },
    fechar() {
      clearInterval(bt.parar);
      bt.proc?.kill();
      clearInterval(esp.parar);
      esp.ultimoPedido = 0;
      pararEspectro();
    },
  };
}
