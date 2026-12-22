// Página Histórico (só administrador: o sublink nem aparece para os outros, e o canal recusa), trazida do mordomo:
// o que aconteceu na casa nos últimos 7 dias, dia a dia, o mais novo em cima. À esquerda, como na Agenda, o filtro
// (tudo, pessoas, portas e alarmes, luzes, pets, rotinas, aparelhos), com quantos há de cada.
import { Fragment, useEffect, useState } from 'react';
import { Carregando, Icone, Tela, Topo, type NomeIcone } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { t, LOCAL } from '../idioma';

interface Acontecimento {
  em: number;
  texto: string;
  tipo: string;
}
type Dados = Resposta & { itens?: Acontecimento[]; dias?: number };

const FILTROS: [string, string, string[]][] = [
  ['tudo', t('Tudo'), []],
  ['pessoas', t('Pessoas'), ['pessoa']],
  ['portas', t('Portas e alarmes'), ['porta', 'alarme']],
  ['luzes', t('Luzes e cenas'), ['luz']],
  ['pets', t('Pets'), ['pet']],
  ['rotinas', t('Rotinas'), ['rotina']],
  ['aparelhos', t('Aparelhos'), ['aparelho', 'outro']],
];
const ICONE: Record<string, NomeIcone> = { luz: 'lampada', porta: 'porta', alarme: 'escudo', pessoa: 'pessoa', pet: 'pata', rotina: 'raio', aparelho: 'robo' };
const LER_MS = 3 * 60e3;

const hora = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });
const diaDe = (ms: number) => new Date(ms).toDateString();
// "Hoje", "Ontem" ou "Sex. 11/12".
function nomeDoDia(ms: number) {
  const d = new Date(ms);
  const hoje = new Date();
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return t('Hoje');
  if (d.toDateString() === ontem.toDateString()) return t('Ontem');
  const sem = d.toLocaleDateString(LOCAL, { weekday: 'short' });
  return `${sem[0].toUpperCase()}${sem.slice(1)} ${d.toLocaleDateString(LOCAL, { day: '2-digit', month: '2-digit' })}`;
}
const doFiltro = (f: string) => FILTROS.find(([id]) => id === f)?.[2] ?? [];
const passa = (f: string, a: Acontecimento) => f === 'tudo' || doFiltro(f).includes(a.tipo);

export default function PaginaHistorico() {
  const [d, setD] = useState<Dados | null>(null);
  const [filtro, setFiltro] = useState(() => localStorage.getItem('historico.filtro') || 'tudo');
  const ler = (forcar = false) => chamar<Dados>('historico:ler', { forcar }).then(setD, (e) => setD({ ok: false, mensagem: limparErro(e) }));
  useEffect(() => {
    ler();
    const relogio = setInterval(() => ler(), LER_MS);
    return () => clearInterval(relogio);
  }, []);
  const escolher = (f: string) => (localStorage.setItem('historico.filtro', f), setFiltro(f));
  const itens = d?.itens || [];
  const vistos = itens.filter((a) => passa(filtro, a));

  return (
    <Tela id="historico">
      <Topo><h2>{t('Histórico')}</h2></Topo>
      <div className="agenda-pagina">
        <nav className="agenda-lado" aria-label={t('Filtro')}>
          {FILTROS.map(([id, nome]) => {
            const n = itens.filter((a) => passa(id, a)).length;
            return (
              <button key={id} className={`agenda-visao ${filtro === id ? 'ativo' : ''}`} aria-pressed={filtro === id} onClick={() => escolher(id)}>
                {nome}{d?.ok && <small className="historico-conta">{n}</small>}
              </button>
            );
          })}
          <div className="agenda-lado-acoes"><button onClick={() => (setD(null), ler(true))}>{t('Atualizar')}</button></div>
        </nav>
        <div key={filtro} className="historico-conteudo troca">
          <p className="apagado">{t('O que aconteceu na casa nos últimos {v} dias, o mais novo em cima. Só os administradores veem esta página.', { v: d?.dias ?? 7 })}</p>
          {!d ? <Carregando />
            : !d.ok ? <p className="aviso">{t('Não deu para ler o histórico: {mensagem}', { mensagem: d.mensagem })}</p>
            : !vistos.length ? <p className="apagado">{itens.length ? t('Nada disso nos últimos dias.') : t('Nada aconteceu na casa nos últimos dias.')}</p>
            : (
              <ol className="historico-lista">
                {vistos.map((a, i) => (
                  <Fragment key={`${a.em}-${i}`}>
                    {(i === 0 || diaDe(vistos[i - 1].em) !== diaDe(a.em)) && <li className="historico-dia">{nomeDoDia(a.em)}</li>}
                    <li className={`historico-item ${a.tipo === 'rotina' ? 'discreto' : ''}`}>
                      <span className="historico-hora">{hora(a.em)}</span>
                      <Icone nome={ICONE[a.tipo] ?? 'sino'} />
                      <span className="historico-texto">{a.texto}</span>
                    </li>
                  </Fragment>
                ))}
              </ol>
            )}
        </div>
      </div>
    </Tela>
  );
}
