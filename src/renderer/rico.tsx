// Frases com destaque no meio: a frase vai inteira ao tradutor (pedaço solto não se traduz bem, a ordem das palavras muda
// de um idioma para outro), com as marcas <b>, <i> e <code> dentro, e as peças da tela (um link, um botão) entram pelo
// nome: tb('Ligue o Telegram em {link}.', { link: <Link /> }). Texto e número entram como nas outras frases.
import { Fragment, type ReactNode } from 'react';
import { t } from './idioma';

const PECA = /<(b|i|code|strong|em)>([\s\S]*?)<\/\1>|\{(\w+)\}/g;

export function tb(texto: string, pecas: Record<string, ReactNode> = {}): ReactNode {
  const textos: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(pecas)) if (typeof v === 'string' || typeof v === 'number') textos[k] = v;
  const s = t(texto, textos);
  const saida: ReactNode[] = [];
  let i = 0;
  let n = 0;
  for (const m of s.matchAll(PECA)) {
    if (m.index! > i) saida.push(s.slice(i, m.index));
    if (m[1]) {
      const Marca = m[1] as 'b';
      saida.push(<Marca key={n++}>{m[2]}</Marca>);
    } else saida.push(<Fragment key={n++}>{m[3] in pecas ? pecas[m[3]] : m[0]}</Fragment>);
    i = m.index! + m[0].length;
  }
  if (i < s.length) saida.push(s.slice(i));
  return <>{saida}</>;
}
