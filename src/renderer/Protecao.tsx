// Se uma tela quebra, o React desmonta tudo e sobra o fundo vazio (no painel da parede, preto até alguém mexer).
// Aqui o erro vai ao console (no app do Android, ao registro do aparelho), aparece um aviso e a tela se recarrega
// sozinha. Recarregou várias vezes seguidas? Para e deixa o botão, para não ficar num laço.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from './idioma';

const CHAVE = 'solar.recargas';
const JANELA_MS = 2 * 60e3;
const MAX_RECARGAS = 3;

function recargasRecentes(): number[] {
  try {
    const lista = JSON.parse(sessionStorage.getItem(CHAVE) || '[]');
    return Array.isArray(lista) ? lista.filter((item) => typeof item === 'number' && Date.now() - item < JANELA_MS) : [];
  } catch {
    return [];
  }
}

function recarregar() {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify([...recargasRecentes(), Date.now()]));
  } catch { /* sem sessionStorage, só recarrega */ }
  location.reload();
}

export default class Protecao extends Component<{ children: ReactNode }, { quebrou: boolean; sozinha: boolean }> {
  state = { quebrou: false, sozinha: false };
  private espera: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError() {
    return { quebrou: true };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('Tela quebrou:', erro?.stack || erro, info.componentStack);
    if (recargasRecentes().length < MAX_RECARGAS) {
      this.setState({ sozinha: true });
      this.espera = setTimeout(recarregar, 5000);
    }
  }

  componentWillUnmount() {
    clearTimeout(this.espera);
  }

  render() {
    if (!this.state.quebrou) return this.props.children;
    return (
      <div className="protecao" role="alert">
        <p>{t('Algo deu errado nesta tela.')}</p>
        <p className="sub">{this.state.sozinha ? t('Recarregando em instantes.') : t('Ela já foi recarregada algumas vezes.')}</p>
        <button onClick={recarregar}>{t('Recarregar agora')}</button>
      </div>
    );
  }
}
