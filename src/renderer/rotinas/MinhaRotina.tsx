// Uma rotina montada na tela: quando, só se e o que fazer, com os aparelhos desta casa.
import { useEffect, useRef, type ReactNode } from 'react';
import { Chave } from '../comum';
import {
  DIA, GRUPO_ADMIN, LUZ_LIGA, ehLuz, ehPessoa, emMinutos, ligaEDesliga, mudarCampo, opcaoDe, opcoesPara, pegaMadrugada, porNaLista, soLigaDesliga, tirarDaLista, usadosNaMinha,
  type Casa, type Coluna, type Definicao, type Faz, type Opcao, type Quando, type Quem,
} from './logica';
import { BarraBrilho, BarraHora, BarraMinutos, ChaveDupla, Escolha, Janela, OpcoesAparelho, Quadro, Seletor, Sumiu, porQueMinimo } from './pecas';

const MOMENTOS = [['horario', 'Num horário'], ['anoitecer', 'No pôr do sol'], ['amanhecer', 'No nascer do sol'], ['aparelho', 'Um aparelho muda'], ['presenca', 'Alguém chega ou sai']];
const FAZERES = [['aparelho', 'Comandar um aparelho'], ['quadro', 'Apagar e acender vários'], ['avisar', 'Avisar'], ['perguntar', 'Perguntar antes de seguir'], ['esperar', 'Esperar']];
const DIAS_SEMANA = [['mon', 'Seg'], ['tue', 'Ter'], ['wed', 'Qua'], ['thu', 'Qui'], ['fri', 'Sex'], ['sat', 'Sáb'], ['sun', 'Dom']];
const Opcoes = ({ lista }: { lista: string[][] }) => lista.map(([id, nome]) => <option key={id} value={id}>{nome}</option>);

interface Props {
  casa: Casa;
  rotina: Definicao;
  aberta: Definicao; // como estava ao abrir
  mudar: (r: Definicao) => void;
  apagar?: () => void;
}
export default function MinhaRotina({ casa, rotina: r, aberta, mudar, apagar }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const focar = useRef(''); // depois de pôr ou tirar um passo, sem perder o lugar de quem usa o teclado
  useEffect(() => {
    if (focar.current) form.current?.querySelector<HTMLElement>(`[data-m="${focar.current}"]`)?.focus();
    focar.current = '';
  });
  const por = (caminho: string) => (valor: unknown) => mudar(mudarCampo(casa, r, caminho, valor));
  const mais = (onde: string) => {
    const quem = onde.endsWith('quem');
    const novo = porNaLista(r, onde, quem ? { estado: 'casa' } : { tipo: onde === 'faz' ? 'aparelho' : '' });
    focar.current = `${onde}.${onde.split('.').reduce<any>((o, k) => o[k], novo).length - 1}.${quem ? 'id' : 'tipo'}`;
    mudar(novo);
  };
  const tirar = (caminho: string) => {
    const onde = caminho.slice(0, caminho.lastIndexOf('.'));
    focar.current = `${onde}.${Math.max(0, Number(caminho.slice(onde.length + 1)) - 1)}.${onde.endsWith('quem') ? 'id' : 'tipo'}`;
    mudar(tirarDaLista(r, caminho));
  };
  const botaoTirar = (caminho: string, classe = 'link tirar') => <button type="button" className={classe} onClick={() => tirar(caminho)}>Tirar</button>;

  const seletorAparelho = (m: string, v: string | undefined, serve: (o: Opcao) => boolean, extra?: ReactNode) => {
    const ops = opcoesPara(casa, [v || '', ...usadosNaMinha(aberta)], serve);
    const sumiu = v && v !== casa.todasAsLuzes && !opcaoDe(casa, v);
    return <Seletor campo={m} nome="Escolha o aparelho" valor={sumiu ? '' : v} vazio={sumiu ? `Saiu da casa: ${v}` : ops.length || extra ? 'Escolha o aparelho' : 'Nenhum nesta casa'} mudar={por(m)}>{extra}<OpcoesAparelho ops={ops} /></Seletor>;
  };

  // Quem está em casa: cada linha é um morador, um perfil ou a casa toda. Todas as linhas valem juntas.
  const linhasQuem = (quem: Quem[], onde: string) => (
    <>
      {quem.map((x, n) => {
        const m = `${onde}.${n}`;
        const ops = casa.opcoes.filter((o) => ehPessoa(o) || (o.perfil && (!o.fora || o.id === x.id)));
        const sumiu = x.id && x.id !== 'todos' && !opcaoDe(casa, x.id);
        const umSo = x.id?.startsWith('person.');
        return (
          <div key={n} className="passo-quem">
            <span className="sub">{n > 0 && 'e'}</span>
            <Seletor campo={`${m}.id`} nome="Quem" valor={sumiu ? '' : x.id} vazio={sumiu ? `Saiu da casa: ${x.id}` : 'Escolha o perfil ou o morador'} mudar={por(`${m}.id`)}><option value="todos">Todos da casa</option><OpcoesAparelho ops={ops} /></Seletor>
            <ChaveDupla ligada={x.estado === 'casa'} nome="Em casa" textos={umSo ? ['Está em casa', 'Saiu (está fora)'] : ['Alguém em casa', 'Ninguém em casa']} mudar={(sim) => por(`${m}.estado`)(sim ? 'casa' : 'fora')} />
            {(quem.length > 1 || onde === 'se.quem') && botaoTirar(m, 'link')}
          </div>
        );
      })}
      <button type="button" className="link" data-mais={onde} onClick={() => mais(onde)}>{quem.length ? 'E mais um perfil ou morador' : 'Escolher quem precisa estar em casa ou fora'}</button>
    </>
  );

  const passoQuando = (q: Quando, n: number) => {
    const m = `quando.${n}`;
    const tipo = <Seletor campo={`${m}.tipo`} nome="Quando" valor={q.tipo} vazio="Escolha quando" mudar={por(`${m}.tipo`)}><Opcoes lista={MOMENTOS} /></Seletor>;
    const fim = r.quando.length > 1 && botaoTirar(m);
    if (q.tipo === 'presenca') {
      const quem = q.quem || [];
      const saem = quem.some((x) => x.estado === 'fora');
      return (
        <div key={n} className="passo-rotina coluna">
          <div className="passo-topo">{tipo}{fim}</div>
          {linhasQuem(quem, `${m}.quem`)}
          {saem && quem.some((x) => x.estado === 'casa') ? <p className="sub">Começa quando quem está como fora sai. Os outros são conferidos nessa hora.</p> : quem.length > 1 && <p className="sub">Começa quando tudo isto for verdade.</p>}
          {saem && <><label className="passo-topo">Tempo fora antes de agir <BarraMinutos campo={`${m}.espera`} nome="Tempo fora antes de agir" valor={Number(q.espera) || casa.esperaMinima} min={casa.esperaMinima} mudar={por(`${m}.espera`)} /></label><p className="sub">{porQueMinimo(casa.esperaMinima)}</p></>}
        </div>
      );
    }
    const o = opcaoDe(casa, q.id);
    return (
      <div key={n} className="passo-rotina">
        {tipo}
        {q.tipo === 'horario' && <BarraHora campo={`${m}.hora`} nome="Hora" hora={q.hora} mudar={por(`${m}.hora`)} />}
        {q.tipo === 'aparelho' && (
          <>
            {seletorAparelho(`${m}.id`, q.id, (x) => x.estados.length > 0)}
            {o && <Seletor campo={`${m}.estado`} valor={q.estado} vazio="O que acontece" mudar={por(`${m}.estado`)}><Opcoes lista={o.estados.map((x) => [x.id, x.nome])} /></Seletor>}
            {['acima', 'abaixo'].includes(q.estado || '') && <><input type="number" step="any" data-m={`${m}.valor`} aria-label="Valor" value={q.valor ?? ''} onChange={(e) => por(`${m}.valor`)(e.target.value)} /> {o?.unidade}</>}
          </>
        )}
        {fim}
      </div>
    );
  };

  const passoFaz = (f: Faz, n: number) => {
    const m = `faz.${n}`;
    const tipo = <Seletor campo={`${m}.tipo`} nome={`Passo ${n + 1}`} valor={f.tipo} vazio="Escolha o que fazer" mudar={por(`${m}.tipo`)}><Opcoes lista={FAZERES} /></Seletor>;
    const fim = r.faz.length > 1 && botaoTirar(m);
    if (f.tipo === 'quadro') {
      const { apagar = [], acender = [] } = f;
      const ops = opcoesPara(casa, [...apagar, ...acender, ...usadosNaMinha(aberta)], ligaEDesliga);
      const mover = (id: string, para: Coluna) => {
        const sem = (l: string[]) => l.filter((x) => x !== id);
        const novo = structuredClone(r);
        Object.assign(novo.faz[n], { apagar: [...sem(apagar), ...(para === 'apagar' ? [id] : [])], acender: [...sem(acender), ...(para === 'acender' ? [id] : [])] });
        mudar(novo);
      };
      return (
        <div key={n} className="passo-rotina coluna">
          <div className="passo-topo">{tipo}<span className="sub">Arraste para a coluna, ou use os botões do cartão.</span>{fim}</div>
          <Sumiu casa={casa} ids={[...apagar, ...acender]} />
          {ops.length ? <Quadro ops={ops} onde={(id) => (acender.includes(id) ? 'acender' : apagar.includes(id) ? 'apagar' : 'manter')} mover={mover} /> : <p className="sub">Esta casa ainda não tem aparelhos que ligam e desligam.</p>}
          <label className="passo-topo">Brilho das luzes em Acender <BarraBrilho campo={`${m}.brilho`} valor={f.brilho} mudar={por(`${m}.brilho`)} /></label>
        </div>
      );
    }
    if (f.tipo === 'perguntar')
      return (
        <div key={n} className="passo-rotina coluna">
          <div className="passo-topo">{tipo}{fim}</div>
          <input type="text" maxLength={500} data-m={`${m}.texto`} placeholder="Pergunta (ex.: A porta ficou destrancada. Trancar?)" aria-label="Pergunta" value={f.texto || ''} onChange={(e) => por(`${m}.texto`)(e.target.value)} />
          <div className="passo-quem-recebe" data-m={`${m}.para`}>
            <h5>Quem responde</h5>
            <Escolha ops={casa.opcoes.filter((o) => ehPessoa(o) || (o.perfil && (!o.fora || (f.para || []).includes(o.id))))} marcados={f.para ?? [GRUPO_ADMIN]} grupoTodos={casa.grupoTodos} mudar={por(`${m}.para`)} />
          </div>
          <label className="passo-topo">Esperar a resposta por <input type="number" min={1} max={720} data-m={`${m}.minutos`} aria-label="Minutos esperando a resposta" value={f.minutos ?? 30} onChange={(e) => por(`${m}.minutos`)(e.target.value)} /> minutos</label>
          <p className="sub">Sim e Não chegam nos celulares e no Telegram; vale a primeira resposta. Os passos de baixo só acontecem com o Sim. Sem resposta, a rotina para aqui.</p>
        </div>
      );
    const todas = f.id === casa.todasAsLuzes;
    const acoes = todas ? LUZ_LIGA : opcaoDe(casa, f.id)?.acoes;
    const temLuz = casa.opcoes.some((o) => ehLuz(o.id) && !o.fora);
    return (
      <div key={n} className="passo-rotina">
        {tipo}
        {f.tipo === 'esperar' && <><input type="number" min={1} max={720} data-m={`${m}.minutos`} aria-label="Minutos" value={f.minutos ?? ''} onChange={(e) => por(`${m}.minutos`)(e.target.value)} /> minutos</>}
        {f.tipo === 'avisar' && <input type="text" maxLength={500} data-m={`${m}.texto`} placeholder="Mensagem" aria-label="Mensagem" value={f.texto || ''} onChange={(e) => por(`${m}.texto`)(e.target.value)} />}
        {f.tipo === 'avisar' && (
          <div className="passo-quem-recebe" data-m={`${m}.para`}>
            <h5>Quem recebe</h5>
            <Escolha ops={casa.opcoes.filter((o) => ehPessoa(o) || (o.perfil && (!o.fora || (f.para || []).includes(o.id))))} marcados={f.para ?? [GRUPO_ADMIN]} grupoTodos={casa.grupoTodos} mudar={por(`${m}.para`)} />
          </div>
        )}
        {f.tipo === 'aparelho' && (
          <>
            {seletorAparelho(`${m}.id`, f.id, (x) => x.acoes.length > 0, temLuz && <option value={casa.todasAsLuzes}>Todas as luzes</option>)}
            {acoes && (soLigaDesliga(acoes)
              ? <ChaveDupla ligada={f.acao === 'ligar'} nome={acoes[0].nome} textos={[acoes[0].nome, acoes[1].nome]} mudar={(sim) => por(`${m}.acao`)(sim ? 'ligar' : 'desligar')} />
              : <Seletor campo={`${m}.acao`} valor={f.acao} vazio="O que fazer" mudar={por(`${m}.acao`)}><Opcoes lista={acoes.map((x) => [x.id, x.nome])} /></Seletor>)}
            {acoes && ehLuz(f.id) && f.acao === 'ligar' && <BarraBrilho campo={`${m}.brilho`} valor={f.brilho} mudar={por(`${m}.brilho`)} />}
          </>
        )}
        {fim}
      </div>
    );
  };

  const { se } = r;
  const alguemSai = r.quando.some((q) => q.quem?.some((x) => x.estado === 'fora'));
  const mudarDia = (dia: string, sim: boolean) => {
    const antes = se.dias.length ? se.dias : DIAS_SEMANA.map(([d]) => d);
    const dias = sim ? [...antes, dia] : antes.filter((d) => d !== dia);
    if (dias.length) por('se.dias')(dias.length === 7 ? [] : dias); // nenhum dia não faz sentido: o último continua marcado
  };
  const mudarJanela = (de: string, ate: string) => {
    const tudo = emMinutos(de, 0) === 0 && emMinutos(ate, DIA) === DIA;
    mudar({ ...r, se: { ...se, de: tudo ? '' : de, ate: tudo ? '' : ate } });
  };
  return (
    <form id="minha-form" noValidate ref={form} onSubmit={(e) => e.preventDefault()}>
      <label>Nome<input className="nome" data-m="nome" maxLength={60} value={r.nome} onChange={(e) => por('nome')(e.target.value)} /></label>
      <h3>Quando</h3>
      {r.quando.length > 1 && <p className="sub">Basta uma destas coisas acontecer.</p>}
      {r.quando.map(passoQuando)}
      <div className="acoes esquerda"><button type="button" onClick={() => mais('quando')}>Adicionar outro momento</button></div>
      <h3>Só se (opcional)</h3>
      <div className="checks">{DIAS_SEMANA.map(([d, nome]) => <label key={d}><input type="checkbox" data-dia={d} checked={!se.dias.length || se.dias.includes(d)} onChange={(e) => mudarDia(d, e.target.checked)} />{nome}</label>)}</div>
      <div className="passo-rotina"><Janela de={se.de} ate={se.ate} mudar={mudarJanela} /></div>
      <div className="passo-rotina coluna">{linhasQuem(se.quem, 'se.quem')}</div>
      <div className="checks"><label><Chave ligada={se.noite} mudar={por('se.noite')} />Só depois do pôr do sol</label></div>
      {alguemSai && pegaMadrugada(emMinutos(se.de, 0), emMinutos(se.ate, DIA)) && <p className="aviso">De madrugada o celular pode sair do Wi-Fi e parecer que a pessoa saiu. Vale limitar o horário, por exemplo das 09:00 até 23:00.</p>}
      <h3>O que fazer</h3>
      {r.faz.length > 1 && <p className="sub">Na ordem, de cima para baixo.</p>}
      {r.faz.map(passoFaz)}
      <div className="acoes esquerda"><button type="button" onClick={() => mais('faz')}>Adicionar passo</button></div>
      {apagar && <div className="acoes esquerda"><button type="button" id="rotina-apagar" onClick={apagar}>Apagar rotina</button></div>}
    </form>
  );
}
