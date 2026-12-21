// Acha as impressoras Bambu Lab na rede: elas se anunciam por SSDP (a cada poucos segundos, para a porta UDP 2021,
// e em resposta a uma busca na 1990), com o IP, o número de série, o modelo e o nome que a pessoa deu.
// O código de acesso não vem no anúncio: esse só no visor.
// Em rede marcada como pública, o firewall do Windows descarta os anúncios; por isso também se bate na porta 8883
// (MQTT com TLS) de cada endereço da rede: a impressora apresenta um certificado com o número de série no nome.
// Só abre e fecha a conexão: sem login e sem comando.
import dgram from 'node:dgram';
import os from 'node:os';
import tls from 'node:tls';

const MODELOS = {
  'BL-P001': 'X1 Carbon', 'BL-P002': 'X1', C13: 'X1E', C11: 'P1P', C12: 'P1S', N7: 'P2S',
  N1: 'A1 mini', N2S: 'A1', O1D: 'H2D', O1S: 'H2S',
};

// Um anúncio vira { ip, serie, modelo, nome }, ou null se não é de impressora Bambu.
export function lerAnuncioBambu(texto, ipDeQuem) {
  const campos = {};
  for (const linha of String(texto).split(/\r?\n/)) {
    const i = linha.indexOf(':');
    if (i > 0) campos[linha.slice(0, i).trim().toLowerCase()] = linha.slice(i + 1).trim();
  }
  const tipo = campos.nt || campos.st || '';
  if (!/bambulab/i.test(tipo) && !campos['devmodel.bambu.com']) return null;
  const serie = String(campos.usn || '').replace(/^uuid:/i, '').split('::')[0].trim().toUpperCase();
  if (!/^[A-Z0-9]{8,20}$/.test(serie)) return null;
  const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(campos.location || '') ? campos.location : ipDeQuem;
  const codigo = campos['devmodel.bambu.com'] || '';
  return { ip, serie, modelo: MODELOS[codigo] || codigo, nome: campos['devname.bambu.com'] || '' };
}

// Os endereços das redes deste computador (até /22, para não varrer redes grandes), menos o próprio e sem as
// placas virtuais (WSL, Hyper-V, Docker, máquinas virtuais).
const VIRTUAL = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|docker|br-|veth|virbr|Loopback|utun|tailscale|zerotier/i;
export function enderecosDaRede(interfaces = os.networkInterfaces()) {
  const lista = new Set();
  const n = (ip) => ip.split('.').reduce((a, x) => a * 256 + Number(x), 0);
  const ip = (v) => [24, 16, 8, 0].map((d) => Math.floor(v / 2 ** d) % 256).join('.');
  for (const [placa, nomes] of Object.entries(interfaces)) {
    if (VIRTUAL.test(placa)) continue;
    for (const i of nomes || []) {
      if (i.family !== 'IPv4' && i.family !== 4) continue;
      if (i.internal || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)) continue;
      const bits = Math.max(22, Number(String(i.cidr || '').split('/')[1]) || 24);
      const base = n(i.address) - (n(i.address) % 2 ** (32 - bits));
      for (let v = base + 1; v < base + 2 ** (32 - bits) - 1; v++) if (ip(v) !== i.address) lista.add(ip(v));
    }
  }
  return [...lista];
}
// O número de série no certificado da impressora (o nome do certificado é o próprio número).
export const serieDoCertificado = (cert) => {
  const cn = String(cert?.subject?.CN || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8,20}$/.test(cn)) return '';
  // Emitido pela Bambu, ou com cara de número de série dela (começa por 0 e um dígito).
  return /BBL|Bambu/i.test(JSON.stringify(cert?.issuer || {})) || /^0\d[A-Z0-9]{10,16}$/.test(cn) ? cn : '';
};
function baterNa8883(host, ms) {
  return new Promise((resolve) => {
    let feito = false;
    const fim = (v) => { if (feito) return; feito = true; try { s.destroy(); } catch {} resolve(v); };
    const s = tls.connect({ host, port: 8883, rejectUnauthorized: false, timeout: ms }, () => fim(serieDoCertificado(s.getPeerCertificate())));
    s.on('error', () => fim(''));
    s.on('timeout', () => fim(''));
    setTimeout(() => fim(''), ms + 500);
  });
}
async function varrer(enderecos, ms, juntas = 96) {
  const achadas = [];
  let i = 0;
  const vez = async () => {
    while (i < enderecos.length) {
      const host = enderecos[i++];
      const serie = await baterNa8883(host, ms);
      if (serie) achadas.push({ ip: host, serie, modelo: '', nome: '' });
    }
  };
  await Promise.all(Array.from({ length: juntas }, vez));
  return achadas;
}

// Escuta os anúncios e varre a rede ao mesmo tempo; devolve as impressoras achadas, uma por número de série
// (o anúncio, que traz o modelo e o nome, vale mais que a varredura).
export async function procurarBambu(ms = 6000) {
  const [anunciadas, varridas] = await Promise.all([ouvirAnuncios(ms), varrer(enderecosDaRede(), 1500).catch(() => [])]);
  const todas = new Map(varridas.map((p) => [p.serie, p]));
  for (const p of anunciadas) todas.set(p.serie, p);
  return [...todas.values()];
}

function ouvirAnuncios(ms) {
  return new Promise((resolve) => {
    const achadas = new Map();
    const tomadas = [];
    const ouvir = (porta, aoAbrir) => {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      s.on('error', () => s.close());
      s.on('message', (msg, rinfo) => {
        const p = lerAnuncioBambu(msg.toString('utf8'), rinfo.address);
        if (p) achadas.set(p.serie, p);
      });
      s.bind(porta, () => {
        try { s.setBroadcast(true); aoAbrir?.(s); } catch {}
      });
      tomadas.push(s);
    };
    // A 2021 recebe os anúncios (o Bambu Studio aberto também a usa: por isso reuseAddr). Uma porta qualquer pede
    // a resposta na 1990, por multicast e por broadcast.
    ouvir(2021);
    ouvir(0, (s) => {
      const busca = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1990\r\nMAN: "ssdp:discover"\r\nMX: 3\r\nST: urn:bambulab-com:device:3dprinter:1\r\n\r\n');
      for (const destino of ['239.255.255.250', '255.255.255.255']) s.send(busca, 1990, destino, () => {});
    });
    setTimeout(() => {
      for (const s of tomadas) try { s.close(); } catch {}
      resolve([...achadas.values()]);
    }, ms);
  });
}
