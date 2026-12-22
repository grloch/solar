// Outras integrações: a escolha (o catálogo da central, com busca) e o assistente de cada uma, passo a passo, com os
// textos da própria central (src/main/fluxos.mjs). Formulário, menu, login no site da marca (abre no navegador e o
// Solar espera) e espera; no fim, os aparelhos aparecem em Dispositivos.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Carregando, Msg } from '../comum';
import { chamar, limparErro, useEvento, useMensagem, type Resposta } from '../solar';
import { t } from '../idioma';

export interface Integracao {
  dominio: string;
  nome: string;
  marca: string;
}
interface Campo {
  nome: string;
  secao: string;
  secaoRotulo?: string;
  rotulo: string;
  ajuda: string;
  obrigatorio: boolean;
  padrao?: unknown;
  tipo: 'texto' | 'textolongo' | 'senha' | 'numero' | 'booleano' | 'escolha' | 'varios' | 'fixo';
  opcoes?: { valor: string; rotulo: string }[];
  min?: number;
  max?: number;
  passo?: number | 'any';
}
interface Passo {
  fluxo: string;
  dominio: string;
  passo: string;
  titulo: string;
  descricao: string;
  tipo: 'formulario' | 'menu' | 'externo' | 'externo-feito' | 'esperando' | 'esperando-feito' | 'pronto' | 'parou';
  campos?: Campo[];
  erros?: Record<string, string>;
  opcoes?: { id: string; rotulo: string }[];
  url?: string;
  voltaFixa?: boolean; // a marca devolve o navegador para http://homeassistant.local:8123 (a Xiaomi)
  voltaDireta?: boolean; // e esse endereço chega à central a partir deste computador
  nome?: string;
  mensagem?: string;
}
type RespostaPasso = Resposta & { passo?: Passo };

// O texto da central, com os links dela (em Markdown) virando botões que abrem no navegador.
function Texto({ texto }: { texto: string }) {
  if (!texto) return null;
  const partes = texto.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g);
  return (
    <p className="assistente-texto">
      {partes.map((p, i) => {
        const m = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        return m ? <button key={i} className="link" onClick={() => chamar('abrir:externo', m[2])}>{m[1]}</button> : <span key={i}>{p.replace(/\*\*/g, '')}</span>;
      })}
    </p>
  );
}

const chave = (c: Campo) => (c.secao ? `${c.secao}.${c.nome}` : c.nome);
const inicial = (campos: Campo[] = []) => Object.fromEntries(campos.map((c) => [chave(c), c.padrao ?? (c.tipo === 'booleano' ? false : c.tipo === 'varios' ? [] : '')]));

// As respostas no jeito da central: grupos viram objetos, vazio opcional sai, número vira número (igual a fluxos.mjs).
function respostas(campos: Campo[], valores: Record<string, unknown>) {
  const r: Record<string, unknown> = {};
  for (const c of campos) {
    let v = valores[chave(c)];
    if (c.tipo === 'fixo') v = c.padrao;
    if (c.tipo === 'booleano') v = Boolean(v);
    else if (c.tipo === 'numero') v = v === '' || v == null ? undefined : Number(v);
    else if (c.tipo === 'varios') v = Array.isArray(v) ? v : [];
    else if (v === '' || v == null) v = undefined;
    if (v === undefined) continue;
    if (c.secao) ((r[c.secao] ||= {}) as Record<string, unknown>)[c.nome] = v;
    else r[c.nome] = v;
  }
  return r;
}

function CampoDoPasso({ c, valor, mudar, erro, ocupado }: { c: Campo; valor: unknown; mudar: (v: unknown) => void; erro?: string; ocupado: boolean }) {
  const id = `fluxo-${chave(c).replace(/\W/g, '-')}`;
  const rotulo = `${c.rotulo}${c.obrigatorio || c.tipo === 'booleano' ? '' : ' (opcional)'}`;
  const pe = (
    <>
      {c.ajuda && <small>{c.ajuda}</small>}
      {erro && <small className="erro">{erro}</small>}
    </>
  );
  if (c.tipo === 'fixo') return null;
  if (c.tipo === 'booleano')
    return (
      <label className="assistente-chave">
        <input id={id} type="checkbox" className="chave" checked={Boolean(valor)} disabled={ocupado} onChange={(e) => mudar(e.target.checked)} />
        <span>{c.rotulo}{pe}</span>
      </label>
    );
  if (c.tipo === 'escolha')
    return (
      <label>{rotulo}
        <select id={id} value={String(valor ?? '')} disabled={ocupado} onChange={(e) => mudar(e.target.value)}>
          {!c.obrigatorio || valor === '' ? <option value="">{t('Escolha...')}</option> : null}
          {c.opcoes?.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </select>
        {pe}
      </label>
    );
  if (c.tipo === 'varios') {
    const lista = Array.isArray(valor) ? (valor as string[]) : [];
    return (
      <fieldset className="assistente-varios">
        <legend>{rotulo}</legend>
        {c.opcoes?.map((o) => (
          <label key={o.valor} className="assistente-chave">
            <input type="checkbox" checked={lista.includes(o.valor)} disabled={ocupado} onChange={(e) => mudar(e.target.checked ? [...lista, o.valor] : lista.filter((x) => x !== o.valor))} />
            <span>{o.rotulo}</span>
          </label>
        ))}
        {pe}
      </fieldset>
    );
  }
  if (c.tipo === 'textolongo')
    return <label>{rotulo}<textarea id={id} rows={4} value={String(valor ?? '')} disabled={ocupado} onChange={(e) => mudar(e.target.value)} spellCheck={false} />{pe}</label>;
  return (
    <label>{rotulo}
      <input
        id={id}
        type={c.tipo === 'senha' ? 'password' : c.tipo === 'numero' ? 'number' : 'text'}
        autoComplete={c.tipo === 'senha' ? 'off' : undefined}
        min={c.min}
        max={c.max}
        step={c.passo}
        value={String(valor ?? '')}
        disabled={ocupado}
        spellCheck={false}
        onChange={(e) => mudar(e.target.value)}
      />
      {pe}
    </label>
  );
}

// O assistente de uma integração: começa um fluxo novo (dominio) ou continua um que a central abriu (fluxo).
export function Assistente({ dominio, fluxo: achado, nome, comecar, fechar }: { dominio?: string; fluxo?: string; nome: string; comecar?: string; fechar: (aviso?: string, tipo?: string) => void }) {
  const [passo, setPasso] = useState<Passo | null>(null);
  const [valores, setValores] = useState<Record<string, unknown>>({});
  const [ocupado, setOcupado] = useState(true);
  const [msg, avisar] = useMensagem();
  const vivo = useRef(true);
  const [andamento, setAndamento] = useState(''); // instalando o componente, reiniciando a central
  const [volta, setVolta] = useState(''); // o endereço da volta do login, colado do navegador
  const entregarVolta = async () => {
    setOcupado(true);
    const r = await chamar('integracoes:volta-do-login', volta);
    setOcupado(false);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    setVolta('');
    avisar(t('Pronto. A central está terminando o login.'), 'ok');
  };
  useEvento<string>('integracao:andamento', setAndamento);
  useEffect(() => () => void (vivo.current = false), []);

  const mostrar = (r: RespostaPasso) => {
    setOcupado(false);
    if (!r.ok || !r.passo) return avisar(r.mensagem || t('A central não respondeu.'), 'erro');
    const p = r.passo;
    if (p.tipo === 'pronto') return fechar(p.nome ? t('{nome} conectado: {conta}. Os aparelhos aparecem em Dispositivos (pode levar um minuto).', { nome, conta: p.nome }) : t('{nome} conectado. Os aparelhos aparecem em Dispositivos (pode levar um minuto).', { nome }), 'ok');
    avisar();
    setPasso(p);
    if (p.tipo === 'formulario') setValores(inicial(p.campos));
    // Login no site da marca ou espera: confere a cada 2 s até a central andar.
    if (p.tipo === 'externo' || p.tipo === 'esperando') setTimeout(() => vivo.current && vigiar(p.fluxo), 2000);
    // A central terminou a parte de fora: pede o passo seguinte.
    if (p.tipo === 'externo-feito' || p.tipo === 'esperando-feito') enviar(p.fluxo, {});
  };
  const vigiar = async (f: string) => {
    const r = await chamar<RespostaPasso>('integracoes:fluxo:ver', f).catch((e): RespostaPasso => ({ ok: false, mensagem: limparErro(e) }));
    if (!vivo.current) return;
    if (r.ok && r.passo && (r.passo.tipo === 'externo' || r.passo.tipo === 'esperando')) return void setTimeout(() => vivo.current && vigiar(f), 2000);
    mostrar(r);
  };
  const enviar = async (f: string, dados: Record<string, unknown>) => {
    setOcupado(true);
    avisar(t('Falando com a central...'));
    mostrar(await chamar<RespostaPasso>('integracoes:fluxo:continuar', f, dados).catch((e): RespostaPasso => ({ ok: false, mensagem: limparErro(e) })));
  };
  useEffect(() => {
    (async () => {
      const r = achado ? await chamar<RespostaPasso>('integracoes:fluxo:ver', achado) : comecar ? await chamar<RespostaPasso>(comecar) : await chamar<RespostaPasso>('integracoes:fluxo:comecar', dominio);
      if (vivo.current) mostrar(r);
    })().catch((e) => mostrar({ ok: false, mensagem: limparErro(e) }));
  }, []);

  // Cancelar fecha o assistente na central; o que ela achou sozinha fica lá, para outra vez.
  const cancelar = () => {
    if (passo && !achado && passo.tipo !== 'parou') chamar('integracoes:cancelar', passo.fluxo).catch(() => {});
    fechar();
  };
  const faltando = passo?.tipo === 'formulario' && passo.campos?.some((c) => c.obrigatorio && ['texto', 'senha', 'numero', 'escolha', 'textolongo'].includes(c.tipo) && (valores[chave(c)] === '' || valores[chave(c)] == null));
  let secaoAtual = '';
  return (
    <section className="perfil-cartao assistente" id="assistente-integracao">
      <h3>{passo?.titulo || t('Conectar {nome}', { nome })}</h3>
      {!passo && ocupado && <Carregando texto={andamento || t('Abrindo o assistente na central...')} />}
      {passo && <Texto texto={passo.descricao} />}
      {passo?.erros?.base && <p className="erro">{passo.erros.base}</p>}
      {passo?.tipo === 'formulario' && (
        <form className="grade assistente-form" onSubmit={(e) => { e.preventDefault(); if (!faltando) enviar(passo.fluxo, respostas(passo.campos || [], valores)); }}>
          {(passo.campos || []).map((c) => {
            const titulo = c.secao && c.secao !== secaoAtual ? <h4 key={`s-${c.secao}`} className="assistente-secao">{c.secaoRotulo}</h4> : null;
            secaoAtual = c.secao;
            return (
              <div key={chave(c)} className="assistente-campo">
                {titulo}
                <CampoDoPasso c={c} valor={valores[chave(c)]} erro={passo.erros?.[c.nome]} ocupado={ocupado} mudar={(v) => setValores((x) => ({ ...x, [chave(c)]: v }))} />
              </div>
            );
          })}
          <button type="submit" hidden />
        </form>
      )}
      {passo?.tipo === 'menu' && (
        <div className="assistente-menu">
          {passo.opcoes?.map((o) => <button key={o.id} disabled={ocupado} onClick={() => enviar(passo.fluxo, { next_step_id: o.id })}>{o.rotulo}</button>)}
        </div>
      )}
      {passo?.tipo === 'externo' && (
        <div className="assistente-externo">
          <p>{passo.voltaFixa && !passo.voltaDireta
            ? t('Entre na sua conta no navegador. No fim, o navegador vai mostrar uma página que não abre: copie o endereço dela e cole aqui embaixo.')
            : t('Entre na sua conta no navegador. Quando terminar por lá, volte aqui: o Solar continua sozinho.')}</p>
          <div className="acoes esquerda">
            <button className="primario" onClick={() => passo.url && chamar('abrir:externo', passo.url)}>{t('Abrir no navegador')}</button>
            {passo.voltaFixa && <button onClick={() => passo.url && chamar('integracoes:entrar', passo.url).then((r) => !r.ok && avisar(r.mensagem, 'erro'))}>{t('Abrir numa janela do Solar')}</button>}
          </div>
          {passo.voltaFixa && !passo.voltaDireta && (
            <form className="assistente-volta" onSubmit={(e) => { e.preventDefault(); entregarVolta(); }}>
              <label>
                <span>{t('Endereço da página que não abriu')}</span>
                <input id="volta-do-login" value={volta} placeholder="http://homeassistant.local:8123/api/webhook/..." onChange={(e) => setVolta(e.target.value)} />
              </label>
              <button type="submit" disabled={ocupado || !volta.trim()}>{t('Entregar à central')}</button>
            </form>
          )}
          {passo.voltaFixa && <small className="apagado">{t('A janela do Solar faz tudo sozinha, sem copiar nada.')}</small>}
        </div>
      )}
      {passo?.tipo === 'esperando' && <Carregando texto={t('A central está trabalhando nisso...')} />}
      {passo?.tipo === 'parou' && <p className="erro">{passo.mensagem}</p>}
      <Msg m={msg} />
      <div className="acoes esquerda">
        {passo?.tipo === 'formulario' && <button className="primario" disabled={ocupado || faltando} onClick={() => enviar(passo.fluxo, respostas(passo.campos || [], valores))}>{t('Continuar')}</button>}
        <button onClick={cancelar}>{passo?.tipo === 'parou' ? t('Fechar') : t('Cancelar')}</button>
      </div>
    </section>
  );
}

// A escolha: o catálogo da central, com busca pelo nome (e pela marca).
export function EscolherIntegracao({ escolher, fechar }: { escolher: (i: Integracao) => void; fechar: () => void }) {
  const [lista, setLista] = useState<Integracao[] | null>(null);
  const [busca, setBusca] = useState('');
  const [msg, avisar] = useMensagem();
  useEffect(() => {
    chamar<Resposta & { lista: Integracao[] }>('integracoes:catalogo').then(
      (r) => (r.ok ? setLista(r.lista) : avisar(r.mensagem, 'erro')),
      (e) => avisar(limparErro(e), 'erro'),
    );
  }, [avisar]);
  const sem = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const achadas = useMemo(() => {
    const b = sem(busca.trim());
    if (!lista || b.length < 2) return [];
    return lista.filter((i) => sem(`${i.nome} ${i.marca} ${i.dominio}`).includes(b)).slice(0, 40);
  }, [lista, busca]);
  return (
    <section className="perfil-cartao" id="escolher-integracao">
      <h3>{t('Adicionar outra integração')}</h3>
      <p className="sub">{t('As integrações que a central da casa conhece (mais de 700 marcas e serviços). Procure pelo nome da marca ou do aparelho.')}</p>
      {!lista && !msg.texto && <Carregando texto={t('Lendo a lista da central...')} />}
      {lista && (
        <>
          <label>{t('Procurar')}<input id="integracao-busca" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Ex.: Shelly, Spotify, Philips Hue')} spellCheck={false} /></label>
          <div className="integracao-lista">
            {achadas.map((i) => (
              <button key={i.dominio} data-integracao={i.dominio} onClick={() => escolher(i)}>
                <b>{i.nome}</b>{i.marca && <small>{i.marca}</small>}
              </button>
            ))}
            {busca.trim().length >= 2 && !achadas.length && <p className="apagado">{t('Nada com esse nome.')}</p>}
          </div>
        </>
      )}
      <Msg m={msg} />
      <div className="acoes esquerda"><button onClick={fechar}>{t('Cancelar')}</button></div>
    </section>
  );
}
