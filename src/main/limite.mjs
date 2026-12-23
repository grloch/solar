// Tentativas de senha: quem erra demais espera. Contadas por quem tenta (o endereço de onde vem, ou "computador").
// vezes: quantos erros seguidos dentro de minutos; a espera acaba quando o mais antigo deles sai da janela.
export function criarLimite({ vezes = 8, minutos = 10, agora = () => Date.now() } = {}) {
  const erros = new Map();
  const janela = minutos * 60e3;
  const recentes = (k) => (erros.get(k) || []).filter((t) => agora() - t < janela);
  return {
    // Minutos até poder tentar de novo (0: pode agora).
    espera(k) {
      const r = recentes(k);
      return r.length >= vezes ? Math.max(1, Math.ceil((r[r.length - vezes] + janela - agora()) / 60e3)) : 0;
    },
    errou(k) {
      erros.set(k, [...recentes(k), agora()].slice(-vezes));
      if (erros.size > 5000) erros.delete(erros.keys().next().value); // muitos endereços: esquece o mais antigo
    },
    acertou(k) {
      erros.delete(k);
    },
  };
}
