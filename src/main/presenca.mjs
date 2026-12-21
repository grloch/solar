// Presença no Mac: lá o Docker roda numa máquina virtual e a assistente não enxerga a rede de casa (o arp-scan dela
// só vê a rede da máquina virtual). Então, com a casa neste Mac, quem varre é o próprio Solar: a cada volta, cutuca
// cada endereço da rede (um pacote UDP faz o Mac perguntar o MAC, por ARP), lê a tabela ARP do sistema (arp -an),
// confirma o celular de cada morador com ping e avisa a central com o mesmo evento da assistente (solar_presenca).
// A assistente, no Mac, deixa a presença com o Solar (PRESENCA_NO_SOLAR, em docker-compose.mac.yml).
//
// As mesmas regras da assistente (pacote/assistente/presenca.mjs): ARP sozinho mente (o roteador responde pelo
// celular que saiu), por isso o ping confirma; quem decide "saiu" é a central, sem notícia por CONSIDER_HOME.
import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import { enderecosDaRede } from './bambu-rede.mjs';

export const INTERVALO_MS = 30000;
export const CONSIDER_HOME = 600;
export const SINAL_CONSIDER_HOME = 180; // device_tracker.presenca_rede: a varredura funciona
const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;

// O MAC com dois dígitos em cada parte (o arp do Mac escreve "a:b:c:..." sem os zeros).
export const macLimpo = (mac) => {
  const partes = String(mac || '').trim().toLowerCase().replace(/-/g, ':').split(':');
  const m = partes.length === 6 ? partes.map((p) => p.padStart(2, '0')).join(':') : '';
  return MAC.test(m) ? m : '';
};
// A tabela ARP do Mac (arp -an): "? (192.168.0.5) at a:b:c:d:e:f on en0 ifscope [ethernet]" -> mac -> ip.
export function lerArp(saida) {
  const r = new Map();
  for (const l of String(saida || '').split('\n')) {
    const m = l.match(/\(([\d.]+)\) at ([0-9a-f:]+) /i);
    const mac = m && macLimpo(m[2]);
    if (mac && mac !== 'ff:ff:ff:ff:ff:ff') r.set(mac, m[1]);
  }
  return r;
}
// Os celulares a procurar: morador com Pessoa e MAC válido.
export const celularesDe = (moradores) => (moradores || []).map((m) => ({ pessoa: m.pessoa, mac: macLimpo(m.celular_mac) })).filter((c) => c.pessoa && c.mac);

const rodar = (cmd, args, tempo = 20000) => new Promise((ok) => execFile(cmd, args, { timeout: tempo }, (erro, saida) => ok({ erro, saida: String(saida || '') })));
// Cutuca cada endereço (UDP na porta 9, "discard"): para mandar, o Mac pergunta o MAC por ARP e guarda na tabela.
async function cutucar(ips) {
  const s = dgram.createSocket('udp4');
  s.on('error', () => {});
  for (let i = 0; i < ips.length; i++) {
    s.send(Buffer.alloc(1), 9, ips[i], () => {});
    if (i % 64 === 63) await new Promise((r) => setTimeout(r, 20));
  }
  await new Promise((r) => setTimeout(r, 1500)); // as respostas do ARP chegando
  s.close();
}
const ping = async (ip) => !(await rodar('ping', ['-c', '3', '-t', '4', ip])).erro;

// Liga a varredura. o: { moradores() -> lista, avisar(quem, segundos), registrar(...) }. Devolve parar().
export function iniciarPresencaNoMac(o) {
  const ultimoIp = new Map();
  const sumido = new Map();
  let parado = false;
  async function volta() {
    const celulares = celularesDe(await o.moradores());
    await cutucar(enderecosDaRede());
    const { erro, saida } = await rodar('arp', ['-an']);
    const vistos = erro ? new Map() : lerArp(saida);
    if (vistos.size) await o.avisar('presenca_rede', SINAL_CONSIDER_HOME).catch(() => {});
    for (const c of celulares) {
      const ip = vistos.get(c.mac) || ultimoIp.get(c.pessoa);
      if (vistos.has(c.mac)) ultimoIp.set(c.pessoa, vistos.get(c.mac));
      if (!ip || !(await ping(ip))) {
        if (!sumido.has(c.pessoa)) {
          sumido.set(c.pessoa, Date.now());
          o.registrar(`presença: ${c.pessoa} sem resposta (${vistos.has(c.mac) ? 'ARP ainda responde' : 'sem ARP'})`);
        }
        continue;
      }
      if (sumido.delete(c.pessoa)) o.registrar(`presença: ${c.pessoa} voltou`);
      await o.avisar(c.pessoa, CONSIDER_HOME).catch((e) => o.registrar('presença:', e.message));
    }
  }
  const laco = async () => {
    if (parado) return;
    await volta().catch((e) => o.registrar('presença:', e.message));
    if (!parado) setTimeout(laco, INTERVALO_MS);
  };
  o.registrar('presença: no Mac, o Solar vigia os celulares dos moradores');
  laco();
  return () => {
    parado = true;
  };
}
