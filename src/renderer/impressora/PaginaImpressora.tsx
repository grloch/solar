// Página Impressora 3D, trazida do painel do mordomo: a câmera, o andamento (peça, porcentagem, quando termina,
// camada e fase), as temperaturas, a ventoinha, a velocidade e o AMS (as bandejas com a cor do filamento). Com
// permissão de controlar: a luz e, quando a central deixa, pausar, continuar e parar (parar pede confirmação).
// Várias impressoras: cada uma é um sublink da Impressora 3D no menu lateral (App.tsx), que diz qual abrir.
import { useEffect, useRef, useState } from 'react';
import { Carregando, Icone, Tela, Topo } from '../comum';
import { chamar, limparErro, type Resposta } from '../solar';
import { t, LOCAL } from '../idioma';

interface Bandeja {
  id: string;
  ams: string;
  n: number;
  vazia: boolean;
  ativa: boolean;
  nome: string;
  tipo: string;
  cor: string | null;
  resta: number | null;
  posicao: string; // como no visor: A1 a A4, B1...
  rotulo: string; // o número que aparece (a posição, ou o que alguém pôs)
  editado: boolean;
}
interface Impressora {
  id: string;
  vigia: string; // o aparelho em Dispositivos (o sensor de status)
  nome: string;
  nivel: string;
  status: string;
  statusTexto: string;
  ativa: boolean;
  online: boolean;
  peca: string;
  progresso: number;
  fim: number | null;
  restaMin: number | null;
  camada: number | null;
  camadas: number | null;
  fase: string | null;
  bico: number | null;
  bicoAlvo: number | null;
  mesa: number | null;
  mesaAlvo: number | null;
  camara: number | null;
  ventoinha: number | null;
  velocidade: string | null;
  camera: string | null;
  luz: { id: string; acesa: boolean; disponivel: boolean } | null;
  botoes: { pausar: string | null; continuar: string | null; parar: string | null };
  bandejas: Bandeja[];
}
type Dados = Resposta & { impressoras?: Impressora[] };

const LER_MS = 3000;
const FOTO_MS = 2000;
const hm = (ms: number) => new Date(ms).toLocaleTimeString(LOCAL, { hour: '2-digit', minute: '2-digit' });
// 110 -> "1h50"; 45 -> "45 min".
const tempo = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`);
const graus = (v: number | null, alvo?: number | null) => (v == null ? '–' : <>{Math.round(v)}°{alvo != null && alvo > 0 && <small>{' '}{t('alvo {round}°', { round: Math.round(alvo) })}</small>}</>);

// A câmera: uma foto a cada 2 s (a central assina o caminho; a da A1 não tem vídeo), só com a impressora ligada.
function Camera({ id, ligada }: { id: string | null; ligada: boolean }) {
  const [foto, setFoto] = useState('');
  useEffect(() => {
    setFoto('');
    if (!id || !ligada) return;
    let vivo = true;
    let relogio: ReturnType<typeof setTimeout>;
    const pegar = async () => {
      const r = await chamar<Resposta & { foto?: string }>('impressora:foto', id).catch(() => null);
      if (!vivo) return;
      if (r?.ok && r.foto) setFoto(r.foto);
      relogio = setTimeout(pegar, FOTO_MS);
    };
    pegar();
    return () => {
      vivo = false;
      clearTimeout(relogio);
    };
  }, [id, ligada]);
  return <div className="impressora-camera">{foto ? <img src={foto} alt={t('Câmera da impressora')} /> : <span className="apagado">{!id ? t('Sem câmera') : ligada ? t('Ligando a câmera...') : t('Câmera desligada')}</span>}</div>;
}

// O resumo no detalhe do aparelho, em Dispositivos: a câmera pequena, a peça, o andamento e as temperaturas.
// Os comandos ficam na página da impressora (o botão Abrir leva para lá).
export function ResumoImpressora({ vigia, abrir }: { vigia: string; abrir?: () => void }) {
  const [i, setI] = useState<Impressora | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    let relogio: ReturnType<typeof setTimeout>;
    const ler = async () => {
      const r = await chamar<Dados>('impressora:ler').catch(() => null);
      if (!vivo) return;
      if (r?.ok) setI(r.impressoras?.find((x) => x.vigia === vigia) || null);
      relogio = setTimeout(ler, LER_MS * 2);
    };
    ler();
    return () => {
      vivo = false;
      clearTimeout(relogio);
    };
  }, [vigia]);
  if (i === undefined) return <Carregando />;
  if (!i) return null;
  const filamento = i.bandejas.find((b) => b.ativa);
  const detalhe = [i.restaMin != null && i.restaMin > 0 ? t('faltam {tempo}', { tempo: tempo(i.restaMin) }) : null, i.camada != null && i.camadas ? t('camada {camada} de {camadas}', { camada: i.camada, camadas: i.camadas }) : null].filter(Boolean).join(' · ');
  return (
    <section className="impressora-resumo">
      <Camera id={i.camera} ligada={i.online} />
      <div className="impressora-andamento">
        <p className={`impressora-status ${i.status}`}>{i.statusTexto}{!i.online && i.status !== 'offline' && i.status !== 'unavailable' ? t(' · sem conexão') : ''}</p>
        {i.ativa ? (
          <>
            <p className="impressora-peca">{i.peca || t('Impressão')}</p>
            <div className="impressora-linha-pct">
              <span className="impressora-pct">{i.progresso}%</span>
              {i.fim && i.status !== 'pause' && <span className="apagado">{t('termina às {hm}', { hm: hm(i.fim) })}</span>}
            </div>
            <div className={`impressora-barra ${i.status === 'pause' ? 'pausada' : ''}`} role="progressbar" aria-valuenow={i.progresso} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${i.progresso}%` }} />
            </div>
            {detalhe && <p className="apagado">{detalhe}</p>}
          </>
        ) : (
          <p className="apagado">{i.peca ? t('Última peça: {peca}', { peca: i.peca }) : t('Nenhuma impressão agora.')}</p>
        )}
        <dl className="impressora-resumo-valores">
          <div><dt>{t('Bico')}</dt><dd>{graus(i.bico)}</dd></div>
          <div><dt>{t('Mesa')}</dt><dd>{graus(i.mesa)}</dd></div>
          {filamento && <div><dt>{t('Filamento')}</dt><dd><span className="impressora-cor mini" style={filamento.cor ? { background: filamento.cor } : undefined} />{filamento.rotulo} · {filamento.nome || filamento.tipo}</dd></div>}
        </dl>
        {abrir && <button id="abrir-impressora" onClick={abrir}>{i.nivel === 'controlar' ? t('Abrir: câmera, AMS e comandos') : t('Abrir: câmera e AMS')}</button>}
      </div>
    </section>
  );
}

function Painel({ i, recarregar }: { i: Impressora; recarregar: () => void }) {
  const [erro, setErro] = useState('');
  const [parando, setParando] = useState(false);
  const [esperando, setEsperando] = useState('');
  const controla = i.nivel === 'controlar';
  async function mandar(entidade: string, quer?: boolean) {
    setErro('');
    setEsperando(entidade);
    const r = await chamar<Resposta>('casa:comando', entidade, quer).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    setEsperando('');
    if (!r.ok) setErro(r.mensagem || t('A impressora não respondeu.'));
    setParando(false);
    recarregar();
  }
  const detalhe = [i.restaMin != null && i.restaMin > 0 ? t('faltam {tempo}', { tempo: tempo(i.restaMin) }) : null, i.camada != null && i.camadas ? t('camada {camada} de {camadas}', { camada: i.camada, camadas: i.camadas }) : null].filter(Boolean).join(' · ');

  return (
    <>
      <div className="impressora-topo">
        <Camera id={i.camera} ligada={i.online} />
        <div className="impressora-andamento">
          <p className={`impressora-status ${i.status}`}>{i.statusTexto}{!i.online && i.status !== 'offline' && i.status !== 'unavailable' ? t(' · sem conexão') : ''}</p>
          {i.ativa ? (
            <>
              <p className="impressora-peca">{i.peca || t('Impressão')}</p>
              <div className="impressora-linha-pct">
                <span className="impressora-pct">{i.progresso}%</span>
                {i.fim && i.status !== 'pause' && <span className="apagado">{t('termina às {hm}', { hm: hm(i.fim) })}</span>}
              </div>
              <div className={`impressora-barra ${i.status === 'pause' ? 'pausada' : ''}`} role="progressbar" aria-valuenow={i.progresso} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${i.progresso}%` }} />
              </div>
              {detalhe && <p className="apagado">{detalhe}</p>}
              {i.fase && <p className="apagado">{i.fase}</p>}
            </>
          ) : (
            i.peca && <p className="apagado">{t('Última peça: {peca}', { peca: i.peca })}</p>
          )}
          {controla && (
            <div className="impressora-botoes">
              {i.luz && (
                <button className={`impressora-luz ${i.luz.acesa ? 'acesa' : ''}`} disabled={!i.luz.disponivel || esperando === i.luz.id} onClick={() => mandar(i.luz!.id, !i.luz!.acesa)}>
                  <Icone nome="lampada" /> {i.luz.acesa ? t('Apagar a luz') : t('Acender a luz')}
                </button>
              )}
              {i.ativa && i.status !== 'pause' && i.botoes.pausar && <button disabled={!!esperando} onClick={() => mandar(i.botoes.pausar!)}>{t('Pausar')}</button>}
              {i.status === 'pause' && i.botoes.continuar && <button disabled={!!esperando} onClick={() => mandar(i.botoes.continuar!)}>{t('Continuar')}</button>}
              {i.ativa && i.botoes.parar && !parando && <button className="perigo" disabled={!!esperando} onClick={() => setParando(true)}>{t('Parar')}</button>}
            </div>
          )}
          {parando && (
            <div className="agendas-confirmar">
              <span>{i.peca ? t('Parar a impressão de {peca}? Não dá para continuar depois.', { peca: i.peca }) : t('Parar a impressão agora? Não dá para continuar depois.')}</span>
              <button className="perigo" onClick={() => mandar(i.botoes.parar!)}>{t('Parar')}</button>
              <button onClick={() => setParando(false)}>{t('Cancelar')}</button>
            </div>
          )}
          {erro && <p className="aviso">{erro}</p>}
        </div>
      </div>

      <div className="impressora-valores">
        <div><span>{t('Bico')}</span><b>{graus(i.bico, i.bicoAlvo)}</b></div>
        <div><span>{t('Mesa')}</span><b>{graus(i.mesa, i.mesaAlvo)}</b></div>
        {i.camara != null && <div><span>{t('Câmara')}</span><b>{graus(i.camara)}</b></div>}
        <div><span>{t('Ventoinha')}</span><b>{i.ventoinha == null ? '–' : `${Math.round(i.ventoinha)}%`}</b></div>
        <div><span>{t('Velocidade')}</span><b>{i.velocidade || '–'}</b></div>
      </div>

      {i.bandejas.length > 0 && <Ams i={i} controla={controla} recarregar={recarregar} />}
    </>
  );
}

// O AMS: cada bandeja com o número (o do visor, ou o que alguém pôs), a cor e o filamento. Quem controla a impressora
// troca os números; apagar um volta ao do visor.
function Ams({ i, controla, recarregar }: { i: Impressora; controla: boolean; recarregar: () => void }) {
  const [editando, setEditando] = useState<Record<string, string> | null>(null);
  const [erro, setErro] = useState('');
  const salvar = async () => {
    const r = await chamar<Resposta>('impressora:rotulos', i.vigia, editando).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) return setErro(r.mensagem || t('Não deu para salvar.'));
    setErro('');
    setEditando(null);
    recarregar();
  };
  return (
    <section className="impressora-ams">
      <div className="impressora-ams-topo">
        <h3>AMS</h3>
        {controla && !editando && <button className="link" onClick={() => setEditando(Object.fromEntries(i.bandejas.map((b) => [b.id, b.editado ? b.rotulo : ''])))}>{t('Editar números')}</button>}
      </div>
      {editando && <p className="sub">{t('Escreva o número de cada bandeja. Em branco, fica o do visor da impressora.')}</p>}
      <div className="impressora-bandejas">
        {i.bandejas.map((b) => (
          <div key={b.id} className={`impressora-bandeja ${b.ativa ? 'ativa' : ''} ${b.vazia ? 'vazia' : ''}`}>
            {editando ? (
              <input className="impressora-rotulo-campo" aria-label={t('Número da bandeja {posicao}', { posicao: b.posicao })} maxLength={12} placeholder={b.posicao} value={editando[b.id] ?? ''} onChange={(e) => setEditando({ ...editando, [b.id]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && salvar()} />
            ) : (
              <span className="impressora-rotulo" title={b.editado ? t('No visor: {posicao}', { posicao: b.posicao }) : undefined}>{b.rotulo}</span>
            )}
                <span className="impressora-cor" style={b.vazia || !b.cor ? undefined : { background: b.cor }} />
                <span className="impressora-filamento">
                  <b>{b.vazia ? t('Vazia') : b.nome || b.tipo || t('Filamento')}</b>
                  {!b.vazia && <small className="apagado">{[b.tipo && b.tipo !== b.nome ? b.tipo : null, b.resta != null ? `${b.resta}%` : null, b.ativa ? t('em uso') : null].filter(Boolean).join(' · ')}</small>}
                </span>
          </div>
        ))}
      </div>
      {erro && <p className="erro">{erro}</p>}
      {editando && (
        <div className="impressora-botoes">
          <button className="primario" onClick={salvar}>{t('Salvar')}</button>
          <button onClick={() => (setEditando(null), setErro(''))}>{t('Cancelar')}</button>
        </div>
      )}
    </section>
  );
}

export default function PaginaImpressora({ vigia }: { vigia: string | null }) {
  const [d, setD] = useState<Dados | null>(null);
  const lendo = useRef(false);
  const ler = () => {
    if (lendo.current) return;
    lendo.current = true;
    chamar<Dados>('impressora:ler')
      .then(setD, (e) => setD({ ok: false, mensagem: limparErro(e) }))
      .finally(() => (lendo.current = false));
  };
  useEffect(() => {
    ler();
    const relogio = setInterval(ler, LER_MS);
    return () => clearInterval(relogio);
  }, []);
  const lista = d?.impressoras || [];
  const i = lista.find((x) => x.vigia === vigia) ?? lista[0];

  return (
    <Tela id="impressora">
      <Topo><h2>{t('Impressora 3D')}</h2></Topo>
      {!d ? <Carregando />
        : !d.ok ? <p className="aviso">{t('Não deu para falar com a central: {mensagem}', { mensagem: d.mensagem })}</p>
        : !i ? <p className="apagado">{t('Nenhuma impressora 3D à vista. Um administrador conecta as Bambu Lab em Integrações; quem vê cada uma segue as permissões.')}</p>
        : (
          <div key={i.id} className="impressora troca">
            <p className="apagado impressora-nome">{i.nome}</p>
            <Painel i={i} recarregar={ler} />
          </div>
        )}
    </Tela>
  );
}
