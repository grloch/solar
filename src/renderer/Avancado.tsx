// Status e o que fica em Avançado: a central, as chaves, a licença e a documentação.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CamposEnv, ColarEnv, useCamposEnv } from './CamposEnv';
import { Msg } from './comum';
import { Registro } from './Instalador';
import { chamar, useEvento, useMensagem, type Estado, type Resposta } from './solar';

// A interface da central (Home Assistant), para quem precisa de mais. É uma vista do próprio programa, que ele
// desenha por cima desta área: a tela só diz onde.
export function Avancado({ visivel, faixa }: { visivel: boolean; faixa: string }) {
  const area = useRef<HTMLDivElement>(null);
  const posicionar = useCallback(() => {
    const r = area.current!.getBoundingClientRect();
    if (r.width) chamar('vista:mostrar', 'ha', { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
  }, []);
  useEffect(() => {
    if (!visivel) return;
    const olho = new ResizeObserver(posicionar);
    olho.observe(area.current!);
    return () => {
      olho.disconnect();
      chamar('vista:mostrar', null);
    };
  }, [visivel, posicionar]);
  useEffect(() => void (visivel && posicionar()), [faixa]); // a faixa de avisos empurra a área
  useEvento('janela:redimensionou', () => visivel && posicionar());
  return <div className="tela cheia" data-tela="avancado"><div ref={area} className="area-vista" /></div>;
}

interface Servico {
  nome: string;
  imagem: string;
  estado: string;
  status: string;
}
export function Status() {
  const [servicos, setServicos] = useState<Servico[] | null>(null);
  const [erro, setErro] = useState('');
  const [logs, setLogs] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState('');
  const carregar = useCallback(async () => {
    setServicos(null);
    const r = await chamar<{ erro?: string; servicos?: Servico[] }>('pilha:status');
    setErro(r.erro || '');
    setServicos(r.servicos || []);
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useEvento<string>('instalar:log', (t) => setLogs((l) => (l === null ? l : l + t)));
  const agir = async (acao: string, nome: string) => {
    setOcupado(acao + nome);
    const r = await chamar<{ saida: string }>('pilha:acao', acao, nome);
    setOcupado('');
    if (acao === 'logs') setLogs(r.saida);
    else carregar();
  };
  const reinstalar = async () => {
    setLogs('');
    const r = await chamar('pilha:atualizar');
    setLogs((l) => l + (r.ok ? '\nPronto.\n' : `\nErro: ${r.mensagem}\n`));
    carregar();
  };
  return (
    <div className="tela" data-tela="status">
      <h2>Status</h2>
      <div className="acoes esquerda"><button onClick={carregar}>Atualizar a lista</button><button onClick={reinstalar}>Reinstalar o pacote da casa</button></div>
      <table className="tabela">
        <thead><tr><th>Serviço</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {!servicos ? <tr><td colSpan={3}>Carregando...</td></tr>
            : erro ? <tr><td colSpan={3} className="erro">{erro}</td></tr>
            : !servicos.length ? <tr><td colSpan={3}>Nenhum serviço.</td></tr>
            : servicos.map((s) => {
              const no = s.estado === 'running';
              const botao = (acao: string, rotulo: string) => <button disabled={ocupado === acao + s.nome} onClick={() => agir(acao, s.nome)}>{rotulo}</button>;
              return (
                <tr key={s.nome}>
                  <td><b>{s.nome}</b><br /><small>{s.imagem}</small></td>
                  <td><span className={`ponto ${no ? 'ok' : 'erro'}`} />{s.status}</td>
                  <td className="botoes">{botao('logs', 'Registro')} {botao('reiniciar', 'Reiniciar')} {no ? botao('parar', 'Parar') : botao('subir', 'Ligar')}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
      {logs !== null && <Registro texto={logs} />}
    </div>
  );
}

export function Chaves() {
  const env = useCamposEnv('preencha em Moradores');
  const [msg, avisar] = useMensagem();
  useEffect(() => void env.carregar(), [env.carregar]);
  const salvar = async () => {
    avisar('Salvando...');
    const r = await chamar('env:salvar', { colado: env.colado, valores: env.limpos() });
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) env.carregar();
  };
  return (
    <div className="tela" data-tela="chaves">
      <h2>Chaves da casa</h2>
      <p>Segredos já preenchidos aparecem como <i>preenchido</i>: deixe em branco para manter.</p>
      <CamposEnv env={env} />
      <ColarEnv env={env} titulo="Colar um .env inteiro (preenche os campos acima)" />
      <Msg m={msg} />
      <div className="acoes esquerda"><button className="primario" onClick={salvar}>Salvar e reaplicar</button></div>
    </div>
  );
}

export function Docs() {
  const [url, setUrl] = useState('');
  useEffect(() => void chamar<string>('docs:url').then(setUrl), []);
  return <div className="tela cheia" data-tela="docs">{url && <iframe title="Documentação" src={url} />}</div>;
}

export function Sobre() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const carregar = useCallback(async () => setEstado(await chamar<Estado>('estado')), []);
  useEffect(() => void carregar(), [carregar]);
  const c = estado?.config || {};
  const l = c.licencaEstado || {};
  const esquecer = async () => {
    if (await chamar<Resposta | boolean>('casa:esquecer')) location.reload();
  };
  return (
    <div className="tela" data-tela="sobre">
      <h2>Licença e versão</h2>
      {estado && (
        <div className="caixa">
          <p><b>Casa:</b> {c.casa} · <b>Assistente:</b> {c.assistente}</p>
          <p><b>Onde roda:</b> {c.destino?.tipo === 'ssh' ? `${c.destino.host} (SSH)` : 'este computador'} · <b>HA:</b> {c.haUrl}</p>
          <p><b>Licença:</b> {l.mensagem || 'ainda não conferida'} {l.em && <small>({new Date(l.em).toLocaleString('pt-BR')})</small>}</p>
          <p><b>Versão do Solar:</b> {estado.versao}</p>
        </div>
      )}
      <div className="acoes esquerda">
        <button onClick={async () => { await chamar('licenca:conferir'); carregar(); }}>Conferir a licença agora</button>
        <button onClick={esquecer}>Esquecer esta casa</button>
      </div>
    </div>
  );
}
