// Meu perfil: o local do tempo de cada um. Sem escolher, é o da casa (a previsão da central); com uma cidade, a
// Casa e a página do Tempo mostram o tempo de lá. Procura pelo nome e escolhe numa lista.
import { useState, type FormEvent } from 'react';
import { Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';

export interface Local {
  nome: string;
  regiao: string;
  latitude: number;
  longitude: number;
  fuso: string;
}

export default function LocalDoTempo({ local, rede, mudou }: { local: Local | null; rede: boolean; mudou: () => void }) {
  const [texto, setTexto] = useState('');
  const [achados, setAchados] = useState<Local[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, avisar] = useMensagem();

  const procurar = async (e: FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 2) return avisar('Escreva pelo menos duas letras do nome da cidade.', 'erro');
    setOcupado(true);
    avisar('');
    const r = await chamar<Resposta & { lugares?: Local[] }>('perfil:local-buscar', texto).catch((x) => ({ ok: false, mensagem: limparErro(x), lugares: [] }));
    setOcupado(false);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    setAchados(r.lugares || []);
    if (!r.lugares?.length) avisar('Nenhuma cidade com esse nome.', 'erro');
  };
  const escolher = async (l: Local | null) => {
    setOcupado(true);
    const r = await chamar<Resposta>('perfil:local', l).catch((x) => ({ ok: false, mensagem: limparErro(x) }));
    setOcupado(false);
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      setAchados(null);
      setTexto('');
      mudou();
    }
  };

  return (
    <section className="grupo local-tempo">
      <h3>Local do tempo</h3>
      <div className="local-atual">
        <span>{local ? <>O tempo é o de <b>{local.nome}</b>{local.regiao && <span className="apagado"> · {local.regiao}</span>}</> : 'O tempo é o da casa (a previsão da central).'}</span>
        {local && !rede && <button disabled={ocupado} onClick={() => escolher(null)}>Usar o da casa</button>}
      </div>
      {!rede && (
        <form className="local-busca" onSubmit={procurar}>
          <input data-campo="local-busca" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nome da cidade" aria-label="Nome da cidade" autoComplete="off" spellCheck={false} />
          <button type="submit" disabled={ocupado || !texto.trim()}>Procurar</button>
        </form>
      )}
      {achados && achados.length > 0 && (
        <ul className="local-achados">
          {achados.map((l) => (
            <li key={`${l.latitude},${l.longitude}`}>
              <button disabled={ocupado} onClick={() => escolher(l)}><b>{l.nome}</b><span className="apagado">{l.regiao}</span></button>
            </li>
          ))}
        </ul>
      )}
      <Msg m={msg} />
    </section>
  );
}
