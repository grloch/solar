// Os avisos e as perguntas da casa no celular (src/main/avisos.mjs): o aviso aparece numa faixa no alto, que a pessoa
// dispensa neste aparelho; a pergunta abre uma janela com as opções, e a primeira resposta, de onde vier (outro
// celular, o painel da casa ou o Telegram), fecha a pergunta em todos. No painel da casa os dois também são falados
// (no celular de cada um, só aparecem). Um aviso novo acorda o protetor e a noite da parede.
import { useEffect, useRef, useState } from 'react';
import { Dialogo, Icone } from '../comum';
import { chamar, limparErro, useEvento, type Resposta } from '../solar';
import { usaAvatar } from './MenuDoApp';
import { t, LINGUA } from '../idioma';

interface Item { chave: string; id: string; tipo: 'aviso' | 'pergunta'; titulo: string; texto: string; modelo?: string; valores?: Record<string, string>; opcoes: { rotulo: string; valor: string }[]; em: number; ate: number }
interface Fim { chave: string; resposta: string; quem: string; origem: string; semResposta: boolean }
// Quem respondeu: o nome (do celular de um morador ou do Telegram) ou o painel de onde veio.
const quemRespondeu = (f: Fim) => (f.quem ? t('{quem} respondeu', { quem: f.quem }) : f.origem && f.origem !== 'telegram' ? t('Respondido {origem}', { origem: f.origem }) : t('Alguém respondeu'));

const DISPENSADOS = 'avisos.dispensados'; // os avisos que a pessoa tirou daqui (somem também depois de recarregar)
const lerDispensados = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(DISPENSADOS) || '[]');
  } catch {
    return [];
  }
};

function falar(texto: string) {
  const app = window.SolarApp;
  if (typeof app?.falar === 'function') return app.falar(texto);
  try {
    const f = new SpeechSynthesisUtterance(texto);
    f.lang = LINGUA;
    speechSynthesis.speak(f);
  } catch {
    // sem voz no navegador: só aparece
  }
}
// O texto no idioma desta tela: as rotinas da casa mandam também o modelo e os valores.
const textoDe = (i: Item) => (i.modelo ? t(i.modelo, Object.fromEntries(Object.entries(i.valores || {}).map(([k, v]) => [k, t(String(v).trim())]))) : i.texto);
const comoFala = (i: Item) => `${i.titulo ? `${i.titulo}. ` : ''}${textoDe(i)}`;

export default function Avisos({ fala }: { fala: boolean }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [dispensados, setDispensados] = useState<string[]>(lerDispensados);
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);
  const falaRef = useRef(fala);
  falaRef.current = fala;
  const aberta = useRef('');

  const ler = () => void chamar<Resposta & { itens: Item[] }>('avisos:ler').then((r) => r.ok && setItens(r.itens), () => {});
  useEffect(() => {
    ler();
    // O que venceu sai, e de tempos em tempos confere com o Solar (a conexão pode ter caído no meio).
    const relogio = setInterval(() => {
      setItens((l) => l.filter((i) => i.ate > Date.now()));
    }, 30e3);
    const r = setInterval(ler, 5 * 60e3);
    return () => {
      clearInterval(relogio);
      clearInterval(r);
    };
  }, []);
  useEvento('casa:recarregar', ler);
  useEvento<Item>('aviso:novo', (i) => {
    setItens((l) => [...l.filter((x) => x.chave !== i.chave), i]);
    setDispensados((d) => d.filter((k) => k !== i.chave));
    window.dispatchEvent(new Event('solar:acordar'));
    if (falaRef.current && !usaAvatar()) falar(comoFala(i));
  });
  useEvento<Fim>('aviso:fim', (f) => {
    setItens((l) => l.filter((x) => x.chave !== f.chave));
    if (aberta.current === f.chave && !enviando) setNota(f.semResposta ? t('A pergunta ficou sem resposta.') : `${quemRespondeu(f)}: ${f.resposta}.`);
  });
  useEffect(() => {
    if (!nota) return;
    const relogio = setTimeout(() => setNota(''), 5000);
    return () => clearTimeout(relogio);
  }, [nota]);

  const dispensar = (chave: string) => {
    const novo = [...dispensados.filter((k) => itens.some((i) => i.chave === k)), chave];
    setDispensados(novo);
    sessionStorage.setItem(DISPENSADOS, JSON.stringify(novo));
  };
  const responder = async (p: Item, valor: string) => {
    setEnviando(true);
    const r = await chamar<Resposta & { ja?: boolean }>('avisos:responder', p.id, valor).catch((e) => ({ ok: false, mensagem: limparErro(e), ja: false }));
    setEnviando(false);
    if (r.ok) {
      setItens((l) => l.filter((x) => x.chave !== p.chave));
      return;
    }
    if (r.ja) setItens((l) => l.filter((x) => x.chave !== p.chave));
    setNota(r.mensagem || t('Não deu certo.'));
  };

  const faixas = itens.filter((i) => i.tipo === 'aviso' && !dispensados.includes(i.chave));
  const pergunta = itens.find((i) => i.tipo === 'pergunta' && !dispensados.includes(i.chave));
  aberta.current = pergunta?.chave || aberta.current;
  // Usado como avatar (um celular a mais, ao lado do painel): nem fala nem mostra; o avatar responde pelo humor, e o
  // painel e os celulares de cada um ficam com os avisos e as respostas.
  if (usaAvatar()) return null;
  return (
    <>
      {faixas.length > 0 && (
        <div className="avisos-faixa" role="status" aria-live="polite">
          {faixas.map((a) => (
            <div key={a.chave} className="aviso-item">
              <Icone nome="sino" />
              <div className="aviso-texto">
                {a.titulo && <b>{a.titulo}</b>}
                <span>{textoDe(a)}</span>
              </div>
              <button className="aviso-fechar" aria-label={t('Dispensar o aviso')} onClick={() => dispensar(a.chave)}><Icone nome="fechar" /></button>
            </div>
          ))}
        </div>
      )}
      {pergunta && (
        <Dialogo key={pergunta.chave} id="pergunta-da-casa" titulo={pergunta.titulo || t('Pergunta da casa')} fechar={() => dispensar(pergunta.chave)}>
          <p className="pergunta-texto">{pergunta.texto}</p>
          <div className="pergunta-opcoes">
            {pergunta.opcoes.map((o, n) => (
              <button key={o.valor} className={n === 0 ? 'primario' : ''} disabled={enviando} onClick={() => void responder(pergunta, o.valor)}>{o.rotulo}</button>
            ))}
          </div>
        </Dialogo>
      )}
      {nota && <div className="avisos-nota" role="status">{nota}</div>}
    </>
  );
}
