// O lembrete do Duolingo de cada morador (veio do mordomo). O perfil público do Duolingo (sem senha) diz a sequência e o
// último dia praticado (`streakData.currentStreak.endDate`): basta o nome de usuário, que cada um põe em Meu perfil. O
// Solar lê a cada 15 minutos; da hora escolhida (padrão 20:00) até as 23 h, se a lição do dia ainda falta, lembra uma vez
// pela assistente (o Telegram e os celulares). Praticou depois, o aviso sai dos celulares (o do Telegram fica).
export const LEMBRETE_PADRAO = '20:00';
export const ATE = '23:00';
export const CICLO_MS = 15 * 60e3;

export const horaDoLembrete = (m) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(m?.duolingo_lembrete || '').trim()) ? m.duolingo_lembrete.trim() : LEMBRETE_PADRAO);
// O nome como o Duolingo usa (o do endereço duolingo.com/profile/<usuario>); quem cola o endereço inteiro também serve.
export function usuarioDe(texto) {
  const s = String(texto || '').trim().replace(/^@/, '');
  const doLink = s.match(/duolingo\.com\/profile\/([^/?#\s]+)/i);
  return (doLink ? decodeURIComponent(doLink[1]) : s).slice(0, 60);
}

// A sequência e o último dia praticado ("AAAA-MM-DD"), ou erro com `naoAchou` quando o usuário não existe.
export async function lerPerfil(usuario, { buscar = fetch } = {}) {
  const r = await buscar(`https://www.duolingo.com/2017-06-30/users?username=${encodeURIComponent(usuarioDe(usuario))}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Solar)' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Duolingo ${r.status}`);
  const u = (await r.json())?.users?.[0];
  if (!u) throw Object.assign(new Error('usuário não encontrado'), { naoAchou: true });
  return { sequencia: Number(u.streak) || 0, ultimoDia: u.streakData?.currentStreak?.endDate || null };
}

// O que fazer agora: 'lembrar', 'tirar' (o aviso de hoje, porque praticou) ou nada.
// dia: "AAAA-MM-DD" de hoje; hm: "HH:MM" de agora; avisadoEm: o dia do último lembrete.
export function decidir({ ultimoDia, avisadoEm, dia, hm, lembrete = LEMBRETE_PADRAO }) {
  const praticou = ultimoDia === dia;
  if (praticou) return avisadoEm === dia ? 'tirar' : null;
  if (avisadoEm === dia || hm < lembrete || hm >= ATE) return null;
  return 'lembrar';
}
