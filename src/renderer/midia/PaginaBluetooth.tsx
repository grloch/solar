// Bluetooth (só no celular), trazido do painel do mordomo: a bateria dos aparelhos ligados ao computador da casa
// (fones, teclado, mouse, controle), a mesma das Configurações do Windows. "Carregando" é a bateria subindo entre
// leituras (o Windows não diz). O Solar lê a cada 10 s enquanto alguém olha. O administrador esquece (despareia) um
// aparelho, com confirmação: para voltar, pareia de novo no próprio aparelho.
import { useEffect, useState } from 'react';
import { Carregando, Dialogo, Icone, Msg, Tela, Topo } from '../comum';
import { chamar, useMensagem, type Resposta } from '../solar';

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
    avisar(r.ok ? `${a.nome} esquecido. Para usar de novo, pareie pelo próprio aparelho.` : r.mensagem, r.ok ? 'ok' : 'erro');
    void ler();
  };
  useEffect(() => {
    ler();
    const t = setInterval(() => !document.hidden && ler(), LER_MS);
    return () => clearInterval(t);
  }, []);
  let corpo;
  if (!d || (d.windows && !d.aparelhos)) corpo = <Carregando texto="Procurando os aparelhos..." />;
  else if (!d.windows) corpo = <p className="sub">A bateria dos aparelhos Bluetooth só aparece com o Solar da casa no Windows.</p>;
  else if (!d.aparelhos?.length) corpo = <p className="sub">Nenhum aparelho Bluetooth com bateria ligado ao computador.</p>;
  else
    corpo = (
      <ul className="bt-lista">
        {d.aparelhos.map((a) => (
          <li key={a.nome} className={`${a.conectado ? '' : 'fora'} ${a.bateria <= BAIXA ? 'baixa' : ''}`}>
            <Icone nome="bluetooth" />
            <span className="bt-nome">{a.nome}<small>{a.conectado ? (a.carregando ? 'Conectado, carregando' : 'Conectado') : 'Desconectado'}</small></span>
            <span className="bt-bateria" role="meter" aria-label={`Bateria de ${a.nome}`} aria-valuenow={a.bateria} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${a.bateria}%` }} /></span>
            <b>{a.bateria}%</b>
            {admin && <button className="bt-esquecer" aria-label={`Esquecer ${a.nome}`} onClick={() => setEsquecer(a)}>Esquecer</button>}
          </li>
        ))}
      </ul>
    );
  return (
    <Tela id="bluetooth">
      <Topo><h2>Bluetooth</h2></Topo>
      {corpo}
      <Msg m={msg} />
      {esquecer && (
        <Dialogo id="bt-esquecer" titulo={`Esquecer ${esquecer.nome}?`} fechar={() => setEsquecer(null)}>
          <p>O computador desfaz o pareamento. Para usar de novo, é preciso parear outra vez, pelo próprio aparelho (o botão de parear dele) e no Windows.</p>
          <div className="acoes">
            <button onClick={() => setEsquecer(null)}>Cancelar</button>
            <button className="perigo" disabled={indo} onClick={() => void confirmar(esquecer)}>{indo ? 'Esquecendo...' : 'Esquecer'}</button>
          </div>
        </Dialogo>
      )}
    </Tela>
  );
}
