// Presença: a cada volta varre a rede (arp-scan) atrás do celular de cada morador (o MAC que ele cadastrou
// em Moradores) e confirma com ping. Respondeu: avisa a central (device_tracker.see, rastreador
// device_tracker.<pessoa>, que a Pessoa do morador já usa). Quem decide "saiu" é a central: sem notícia
// por CONSIDER_HOME segundos, o rastreador vira "fora".
//
// Por que ARP + ping: só ARP mente (o roteador segue respondendo pelo celular que saiu sem se
// desconectar); só ping falha com o celular cochilando, por isso a central espera alguns minutos.
// Precisa da rede do computador (network_mode: host): de dentro da rede do Docker o ARP não alcança a casa.
import { execFile } from 'node:child_process';
import { moradores, ha, registrar } from './casa.mjs';

const INTERVALO = Number(process.env.PRESENCA_INTERVALO || 30) * 1000;
const CONSIDER_HOME = Number(process.env.PRESENCA_CONSIDER_HOME || 600);
const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
// Sinal de vida da varredura: device_tracker.presenca_rede fica "em casa" enquanto a varredura funciona
// e sai 3 min depois de ela parar. As rotinas de saída usam para não apagar a casa porque a rede caiu.
const SINAL_CONSIDER_HOME = 180;

const rodar = (cmd, args, tempo = 20000) =>
  new Promise((ok) => execFile(cmd, args, { timeout: tempo }, (erro, saida) => ok({ erro, saida: String(saida || '') })));
const ping = async (ip) => !(await rodar('ping', ['-c', '3', '-W', '1', ip])).erro;

async function placa() {
  if (process.env.PRESENCA_PLACA) return process.env.PRESENCA_PLACA;
  const { saida } = await rodar('ip', ['route']);
  return saida.match(/^default .* dev (\S+)/m)?.[1] || 'eth0';
}

const ultimoIp = new Map(); // pessoa -> último IP visto (a varredura às vezes não lista o celular)
const sumido = new Map(); // pessoa -> desde quando não responde (só para o diário)

async function volta() {
  const celulares = moradores()
    .map((m) => ({ pessoa: m.pessoa, mac: String(m.celular_mac || '').trim().toLowerCase().replace(/-/g, ':') }))
    .filter((c) => c.pessoa && MAC.test(c.mac));
  const { erro, saida } = await rodar('arp-scan', ['-q', '-x', '-r', '3', '-I', await placa(), '--localnet']);
  if (!erro && saida.trim()) {
    await ha('services/device_tracker/see', {
      metodo: 'POST',
      corpo: { dev_id: 'presenca_rede', host_name: 'Varredura da rede', source_type: 'router', consider_home: SINAL_CONSIDER_HOME },
    }).catch(() => {});
  }
  if (!celulares.length) return;
  const vistos = new Map(saida.toLowerCase().split('\n').map((l) => l.trim().split(/\s+/)).filter((c) => c.length >= 2).map(([ip, mac]) => [mac, ip]));
  for (const c of celulares) {
    const ip = vistos.get(c.mac) || ultimoIp.get(c.pessoa);
    if (vistos.has(c.mac)) ultimoIp.set(c.pessoa, vistos.get(c.mac));
    if (!ip || !(await ping(ip))) {
      if (!sumido.has(c.pessoa)) {
        sumido.set(c.pessoa, Date.now());
        registrar(`presença: ${c.pessoa} sem resposta (${vistos.has(c.mac) ? 'ARP ainda responde' : 'sem ARP'})`);
      }
      continue;
    }
    if (sumido.delete(c.pessoa)) registrar(`presença: ${c.pessoa} voltou (${ip})`);
    // Sem location_name de propósito: com ele a central fixa o estado e nunca aplica o consider_home.
    await ha('services/device_tracker/see', {
      metodo: 'POST',
      corpo: { dev_id: c.pessoa, source_type: 'router', consider_home: CONSIDER_HOME, attributes: { ip, mac: c.mac } },
    }).catch((e) => registrar('presença:', e.message));
  }
}

export function iniciarPresenca() {
  registrar(`presença: vigiando os celulares dos moradores a cada ${INTERVALO / 1000} s`);
  const laco = async () => {
    await volta().catch((e) => registrar('presença:', e.message));
    setTimeout(laco, INTERVALO);
  };
  laco();
}
