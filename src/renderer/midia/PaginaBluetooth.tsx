// Bluetooth (só no celular), trazido do painel do mordomo: a bateria dos aparelhos ligados ao computador da casa
// (fones, teclado, mouse, controle), a mesma das Configurações do Windows. "Carregando" é a bateria subindo entre
// leituras (o Windows não diz). O Solar lê a cada 10 s enquanto alguém olha. O administrador esquece (despareia) um
// aparelho, com confirmação: para voltar, pareia de novo no próprio aparelho.
import { useEffect, useState } from 'react';
import { Carregando, Dialogo, Icone, Msg, Tela, Topo } from '../comum';
import { chamar, useMensagem, type Resposta } from '../solar';
import { t } from '../idioma';

interface Aparelho { nome: string; bateria: number; conectado: boolean; carregando: boolean }
type Dados = Resposta & { windows?: boolean; aparelhos?: Aparelho[] | null };

const LER_MS = 5000;
const BAIXA = 20;

export default function PaginaBluetooth({ admin }: { admin: boolean }) {
  const [d, setD] = useState<Dados | null>(null);
  const [esquecer, setEsquecer] = useState<Aparelho | null>(null);
  const [indo, setIndo] = useState(false);
  const [msg, avisar] = useMensagem();
  const ler = () => chamar<Dados>('computador:bluetooth').then(setD).catch(() => {});
  const confirmar = async (a: Aparelho) => {
    setIndo(true);
    const r = await chamar('computador:esquecer-bluetooth', a.nome).catch((e) => ({ ok: false, mensagem: String(e?.message || e) }) as Resposta);
    setIndo(false);
    setEsquecer(null);
    avisar(r.ok ? t('{nome} esquecido. Para usar de novo, pareie pelo próprio aparelho.', { nome: a.nome }) : r.mensagem, r.ok ? 'ok' : 'erro');
    void ler();
  };
  useEffect(() => {
    ler();
    const relogio = setInterval(() => !document.hidden && ler(), LER_MS);
    return () => clearInterval(relogio);
  }, []);
  let corpo;
  if (!d || (d.windows && !d.aparelhos)) corpo = <Carregando texto={t('Procurando os aparelhos...')} />;
  else if (!d.windows) corpo = <p className="sub">{t('A bateria dos aparelhos Bluetooth só aparece com o Solar da casa no Windows.')}</p>;
  else if (!d.aparelhos?.length) corpo = <p className="sub">{t('Nenhum aparelho Bluetooth com bateria ligado ao computador.')}</p>;
  else
    corpo = (
      <ul className="bt-lista">
        {d.aparelhos.map((a) => (
          <li key={a.nome} className={`${a.conectado ? '' : 'fora'} ${a.bateria <= BAIXA ? 'baixa' : ''}`}>
            <Icone nome="bluetooth" />
            <span className="bt-nome">{a.nome}<small>{a.conectado ? (a.carregando ? t('Conectado, carregando') : t('Conectado')) : t('Desconectado')}</small></span>
            <span className="bt-bateria" role="meter" aria-label={t('Bateria de {nome}', { nome: a.nome })} aria-valuenow={a.bateria} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${a.bateria}%` }} /></span>
            <b>{a.bateria}%</b>
            {admin && <button className="bt-esquecer" aria-label={t('Esquecer {nome}', { nome: a.nome })} onClick={() => setEsquecer(a)}>{t('Esquecer')}</button>}
          </li>
        ))}
      </ul>
    );
  return (
    <Tela id="bluetooth">
      <Topo><h2>{t('Bluetooth')}</h2></Topo>
      {corpo}
      <Msg m={msg} />
      {esquecer && (
        <Dialogo id="bt-esquecer" titulo={t('Esquecer {nome}?', { nome: esquecer.nome })} fechar={() => setEsquecer(null)}>
          <p>{t('O computador desfaz o pareamento. Para usar de novo, é preciso parear outra vez, pelo próprio aparelho (o botão de parear dele) e no Windows.')}</p>
          <div className="acoes">
            <button onClick={() => setEsquecer(null)}>{t('Cancelar')}</button>
            <button className="perigo" disabled={indo} onClick={() => void confirmar(esquecer)}>{indo ? t('Esquecendo...') : t('Esquecer')}</button>
          </div>
        </Dialogo>
      )}
    </Tela>
  );
}
