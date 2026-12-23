// Status e o que fica em Avançado: a central, as chaves, a versão e a documentação.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CamposEnv, ColarEnv, useCamposEnv } from './CamposEnv';
import { Carregando, Msg, Tela, Topo } from './comum';
import { Registro } from './Instalador';
import { chamar, limparErro, useEvento, useMensagem, type Estado, type Resposta } from './solar';
import { t } from './idioma';
import { tb } from './rico';

// A interface da central (Home Assistant), para quem precisa de mais. É uma vista do próprio programa, que ele
// desenha por cima desta área: a tela só diz onde.
export function Avancado({ visivel, faixa }: { visivel: boolean; faixa: string }) {
  const area = useRef<HTMLDivElement>(null);
  const [pronta, setPronta] = useState(false);
  useEvento('vista:pronta', () => setPronta(true));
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
  return <div className="tela cheia" data-tela="avancado"><div ref={area} className="area-vista">{!pronta && <Carregando />}</div></div>;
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
    const r = await chamar<{ erro?: string; servicos?: Servico[] }>('pilha:status').catch((e) => ({ erro: limparErro(e), servicos: [] }));
    setErro(r.erro || '');
    setServicos(r.servicos || []);
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useEvento<string>('instalar:log', (texto) => setLogs((l) => (l === null ? l : l + texto)));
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
    setLogs((l) => l + (r.ok ? t('\nPronto.\n') : `\nErro: ${r.mensagem}\n`));
    carregar();
  };
  if (!servicos && logs === null) return <Tela id="status"><Carregando /></Tela>;
  return (
    <Tela id="status">
      <Topo><h2>{t('Status')}</h2></Topo>
      <div className="acoes esquerda"><button onClick={carregar}>{t('Atualizar a lista')}</button><button onClick={reinstalar}>{t('Reinstalar o pacote da casa')}</button></div>
      <table className="tabela">
        <thead><tr><th>{t('Serviço')}</th><th>{t('Estado')}</th><th /></tr></thead>
        <tbody>
          {!servicos ? <tr><td colSpan={3}>{t('Carregando...')}</td></tr>
            : erro ? <tr><td colSpan={3} className="erro">{erro}</td></tr>
            : !servicos.length ? <tr><td colSpan={3}>{t('Nenhum serviço.')}</td></tr>
            : servicos.map((s) => {
              const no = s.estado === 'running';
              const botao = (acao: string, rotulo: string) => <button disabled={ocupado === acao + s.nome} onClick={() => agir(acao, s.nome)}>{rotulo}</button>;
              return (
                <tr key={s.nome}>
                  <td><b>{s.nome}</b><br /><small>{s.imagem}</small></td>
                  <td><span className={`ponto ${no ? 'ok' : 'erro'}`} />{s.status}</td>
                  <td className="botoes">{botao('logs', t('Registro'))} {botao('reiniciar', t('Reiniciar'))} {no ? botao('parar', t('Parar')) : botao('subir', t('Ligar'))}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
      {logs !== null && <Registro texto={logs} />}
    </Tela>
  );
}

export function Chaves() {
  const env = useCamposEnv(t('preencha em Moradores'));
  const [msg, avisar] = useMensagem();
  useEffect(() => void env.carregar().catch((e) => avisar(limparErro(e), 'erro')), [env.carregar, avisar]);
  const salvar = async () => {
    avisar(t('Salvando...'));
    const r = await chamar('env:salvar', { colado: env.colado, valores: env.limpos() });
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) env.carregar();
  };
  if (!env.campos.grupos.length) return <Tela id="chaves">{msg.texto ? <Msg m={msg} /> : <Carregando />}</Tela>;
  return (
    <Tela id="chaves">
      <Topo><h2>{t('Chaves da casa')}</h2></Topo>
      <p>{tb('Segredos já preenchidos aparecem como <i>preenchido</i>: deixe em branco para manter.')}</p>
      <CamposEnv env={env} />
      <ColarEnv env={env} titulo={t('Colar um .env inteiro (preenche os campos acima)')} />
      <Msg m={msg} />
      <div className="acoes esquerda"><button className="primario" onClick={salvar}>{t('Salvar e reaplicar')}</button></div>
    </Tela>
  );
}

export function Docs() {
  const [url, setUrl] = useState('');
  const [pronta, setPronta] = useState(false);
  useEffect(() => void chamar<string>('docs:url').then(setUrl), []);
  return <div className="tela cheia" data-tela="docs">{!pronta && <Carregando />}{url && <iframe title={t('Documentação')} src={url} hidden={!pronta} onLoad={() => setPronta(true)} />}</div>;
}

// Procurar uma versão nova agora: achou, ela baixa sozinha e o botão vira "Reiniciar e atualizar". Em Versão e na
// tela Procurar atualizações (que já procura ao abrir).
function useBusca() {
  const [busca, setBusca] = useState<{ estado: string; versao?: string; mensagem?: string } | null>(null);
  useEvento<{ estado: string; versao: string; mensagem?: string }>('atualizacao', (a) => setBusca((b) => (b || a.estado === 'pronta' ? a : b)));
  const procurar = async () => {
    setBusca({ estado: 'procurando' });
    type Busca = { ok: boolean; estado?: string; versao?: string; mensagem?: string };
    const r = await chamar<Busca>('atualizacao:procurar').catch((e): Busca => ({ ok: false, mensagem: limparErro(e) }));
    setBusca(r.ok ? { estado: r.estado || '', versao: r.versao } : { estado: 'erro', mensagem: r.mensagem });
  };
  const situacao = !busca ? ''
    : busca.estado === 'procurando' ? t('Procurando...')
    : busca.estado === 'em-dia' ? t('O Solar já está na versão mais nova.')
    : busca.estado === 'baixando' ? t('Versão {versao} encontrada. Baixando...', { versao: busca.versao || '' })
    : busca.estado === 'pronta' ? t('Versão {versao} do Solar pronta.', { versao: busca.versao || '' })
    : busca.mensagem || t('Não consegui procurar agora. Confira a internet e tente de novo.');
  const botao = busca?.estado === 'pronta'
    ? <button className="primario" onClick={() => chamar('atualizacao:instalar')}>{t('Reiniciar e atualizar')}</button>
    : <button disabled={busca?.estado === 'procurando' || busca?.estado === 'baixando'} onClick={procurar}>{t('Procurar atualizações')}</button>;
  return { busca, situacao, botao, procurar };
}

export function Atualizacoes() {
  const [versao, setVersao] = useState('');
  const { busca, situacao, botao, procurar } = useBusca();
  useEffect(() => {
    void chamar<Estado>('estado').then((e) => setVersao(e.versao));
    void procurar();
  }, []);
  return (
    <Tela id="atualizacoes">
      <Topo><h2>{t('Procurar atualizações')}</h2></Topo>
      <div className="caixa">
        <p><b>{t('Versão do Solar:')}</b> {versao}</p>
        {situacao && <p className={busca?.estado === 'erro' ? 'erro' : ''} role="status">{situacao}</p>}
        <p className="apagado">{t('O Solar também procura sozinho, ao abrir e a cada 6 horas, e instala a versão baixada ao sair.')}</p>
      </div>
      <div className="acoes esquerda">{botao}</div>
    </Tela>
  );
}

export function Sobre() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const carregar = useCallback(async () => setEstado(await chamar<Estado>('estado')), []);
  useEffect(() => void carregar(), [carregar]);
  const c = estado?.config || {};
  const esquecer = async () => {
    if (await chamar<Resposta | boolean>('casa:esquecer')) location.reload();
  };
  const rede = c.destino?.tipo === 'rede';
  const { busca, situacao, botao } = useBusca();
  if (!estado) return <Tela id="sobre"><Carregando /></Tela>;
  return (
    <Tela id="sobre">
      <Topo><h2>{t('Versão')}</h2></Topo>
      <div className="caixa">
        <p><b>{t('Casa:')}</b> {c.casa} · <b>{t('Assistente:')}</b> {c.assistente}</p>
        <p><b>{t('Onde roda:')}</b> {rede ? t('outro aparelho da rede') : c.destino?.tipo === 'ssh' ? `${c.destino.host} (SSH)` : t('este computador')} · <b>{t('HA:')}</b> {c.haUrl}</p>
        {rede && <p>{t('Este computador está conectado a uma casa cuidada por outro Solar. Moradores, perfis, integrações e chaves ficam lá.')}</p>}
        <p><b>{t('Versão do Solar:')}</b> {estado.versao}</p>
        {situacao && <p className={busca?.estado === 'erro' ? 'erro' : ''} role="status">{situacao}</p>}
      </div>
      <div className="acoes esquerda">
        {botao}
        <button onClick={esquecer}>{t('Esquecer esta casa')}</button>
      </div>
    </Tela>
  );
}
