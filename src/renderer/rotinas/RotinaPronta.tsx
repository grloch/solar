// Uma rotina do pacote: o formulário sai dos campos do blueprint (seções, aparelhos, horários, números...).
import { useState } from 'react';
import { Chave } from '../comum';
import {
  NO_QUADRO, aceitaPessoas, colunaNoPacote, duracao, ehAviso, fimDaJanela, lista, lugaresDo, minutosDe, moverNoPacote, opcoesPara, serveNoCampo, serveNoQuadro, tipoCampo, usadosNoQuadro,
  type Campo, type Campos, type Casa, type Lugares, type Rotina, type Valores,
} from './logica';
import { BarraBrilho, BarraHora, BarraMinutos, BarraNumero, Escolha, Janela, OpcoesAparelho, Quadro, Sumiu, TextoRico, porQueMinimo } from './pecas';
import { t } from '../idioma';

interface Contexto {
  casa: Casa;
  valores: Valores;
  aberta: Valores; // como estava ao abrir: aparelho escondido que sai da rotina não some da tela na hora
  gravados: Valores; // o que está na central: avisa o que saiu da casa
  mudar: (v: Valores) => void;
}

// Simples: avisar os administradores pela assistente. Outra ação (feita em Avançado) fica como está.
function CampoAviso({ valor, mudar }: { valor: any[]; mudar: (v: any[]) => void }) {
  const [ligado, ligar] = useState(ehAviso(valor));
  const [texto, escrever] = useState<string>(ehAviso(valor) ? valor[0].data?.texto || '' : '');
  const guardar = (sim: boolean, texto2: string) => {
    ligar(sim);
    escrever(texto2);
    mudar(sim && texto2.trim() ? [{ action: 'script.solar_avisar', data: { texto: texto2.trim(), para: 'admins' } }] : []);
  };
  return (
    <>
      <div className="checks"><label><Chave ligada={ligado} mudar={(sim) => guardar(sim, texto)} />{t('Avisar os administradores pela assistente')}</label></div>
      <input type="text" placeholder={t('Mensagem')} aria-label={t('Mensagem')} value={texto} onChange={(e) => guardar(ligado, e.target.value)} />
    </>
  );
}

function CampoDoPacote({ k, d, c }: { k: string; d: Campo; c: Contexto }) {
  const { casa } = c;
  const v = c.valores[k];
  const mudar = (x: any) => c.mudar({ ...c.valores, [k]: x });
  const nome = d.name || k;
  const tipo = tipoCampo(d);
  const ajuda = d.description && <small><TextoRico t={d.description} /></small>;
  const campo = (miolo: React.ReactNode, classe = '') => <div className={`campo ${classe}`} data-campo={k}><b>{nome}</b>{ajuda}{miolo}</div>;

  if (tipo === 'entity') {
    const ops = opcoesPara(casa, [...lista(v), ...lista(c.aberta[k])], serveNoCampo(casa, d));
    const sumiu = <Sumiu casa={casa} ids={lista(c.gravados[k])} />;
    if (d.selector!.entity?.multiple) return campo(<>{sumiu}<Escolha ops={ops} marcados={lista(v)} grupoTodos={aceitaPessoas(d) ? casa.grupoTodos : ''} mudar={mudar} /></>, 'escolha');
    return campo(<>{sumiu}<select value={v || ''} aria-label={nome} onChange={(e) => mudar(e.target.value)}><option value="">{t('(nenhum)')}</option><OpcoesAparelho ops={ops} /></select></>);
  }
  if (tipo === 'number') {
    const n = d.selector!.number || {};
    if (n.unit_of_measurement === '%') return campo(<BarraBrilho valor={v} min={n.min ?? 1} max={n.max ?? 100} nome={nome} mudar={mudar} />);
    if (n.mode === 'slider') return campo(<BarraNumero valor={Number(v ?? d.default)} min={n.min} max={n.max} passo={n.step} unidade={n.unit_of_measurement || ''} nome={nome} mudar={mudar} />);
    return campo(<><input type="number" min={n.min} max={n.max} step={n.step ?? 1} aria-label={nome} value={v ?? ''} onChange={(e) => mudar(e.target.value === '' ? undefined : Number(e.target.value))} /> {n.unit_of_measurement}</>);
  }
  if (tipo === 'time') return campo(<BarraHora hora={v} nome={nome} mudar={mudar} />);
  if (tipo === 'boolean') return <div className="campo checks" data-campo={k}><label><Chave ligada={Boolean(v)} mudar={mudar} />{nome}</label>{ajuda}</div>;
  if (tipo === 'duration') {
    const min = k === 'espera' ? casa.esperaMinima : 0;
    return campo(<><BarraMinutos valor={minutosDe(v)} min={min} nome={nome} mudar={(x) => mudar(duracao(x))} />{min > 0 && <small>{porQueMinimo(min)}</small>}</>);
  }
  if (tipo === 'action') {
    const outra = lista(v).length > 0 && !ehAviso(v);
    return <div className="campo" data-campo={k}><b>{nome}</b>{outra ? <small>{t('Configurado na central (Avançado); fica como está.')}</small> : <CampoAviso valor={v} mudar={mudar} />}</div>;
  }
  if (tipo === 'text') return campo(<input type="text" aria-label={nome} value={v ?? ''} onChange={(e) => mudar(e.target.value)} />);
  return <div className="campo" data-campo={k}><b>{nome}</b><small>{t('Campo ajustável só em Avançado.')}</small></div>;
}

function QuadroDoPacote({ campos, l, c }: { campos: Campos; l: Lugares; c: Contexto }) {
  const ops = opcoesPara(c.casa, [...usadosNoQuadro(l, c.valores), ...usadosNoQuadro(l, c.aberta)], serveNoQuadro(l));
  return (
    <>
      <div className="campo">
        <b>{t('O que acontece com cada aparelho')}</b>
        <small>{t('Arraste para a coluna, ou use os botões do cartão.')}</small>
        <Sumiu casa={c.casa} ids={usadosNoQuadro(l, c.gravados)} />
        {ops.length
          ? <Quadro ops={ops} nota={campos[l.acender].description} onde={(id) => colunaNoPacote(l, c.valores, id)} mover={(id, para) => c.mudar(moverNoPacote(l, c.valores, id, para))} />
          : <p className="sub">{t('Esta casa ainda não tem luzes.')}</p>}
      </div>
      {l.brilho && <CampoDoPacote k={l.brilho} d={{ ...campos[l.brilho], name: 'Brilho das luzes em Acender' }} c={c} />}
    </>
  );
}

function CamposDoPacote({ campos, c }: { campos: Campos; c: Contexto }) {
  const fim = fimDaJanela(campos);
  const lado = 'sinal_rede' in campos && 'espera' in campos;
  const l = lugaresDo(campos);
  const doQuadro = l ? [...NO_QUADRO, ...Object.values(l)] : [];
  const primeiro = Object.keys(campos).find((k) => doQuadro.includes(k)); // o quadro entra no lugar do primeiro campo dele
  return Object.entries(campos).map(([k, d]) => {
    if (d.input)
      return (
        <details key={k} className="grupo" open={!d.collapsed || Boolean(fimDaJanela(d.input))}>
          <summary>{d.name || k}</summary>
          {d.description && <p className="sub"><TextoRico t={d.description} /></p>}
          <CamposDoPacote campos={d.input} c={c} />
        </details>
      );
    if (l && doQuadro.includes(k)) return k === primeiro ? <QuadroDoPacote key={k} campos={campos} l={l} c={c} /> : null;
    if (fim && k === 'inicio')
      return <div key={k} className="campo"><b>{t('Só neste horário')}</b>{d.description && <small><TextoRico t={d.description} /></small>}<Janela de={c.valores.inicio} ate={c.valores[fim]} mudar={(inicio, ate) => c.mudar({ ...c.valores, inicio, [fim]: ate })} /></div>;
    if (lado && k === 'sinal_rede') return <div key={k} className="lado-a-lado"><CampoDoPacote k={k} d={d} c={c} /><CampoDoPacote k="espera" d={campos.espera} c={c} /></div>;
    if (k === fim || (lado && k === 'espera')) return null;
    return <CampoDoPacote key={k} k={k} d={d} c={c} />;
  });
}

export default function RotinaPronta({ casa, rotina, valores, aberta, mudar }: { casa: Casa; rotina: Rotina; valores: Valores; aberta: Valores; mudar: (v: Valores) => void }) {
  return <CamposDoPacote campos={rotina.campos} c={{ casa, valores, aberta, gravados: rotina.valores || {}, mudar }} />;
}
