// Moradores: cada um com o seu mordomo, perfil e celular.
import { useEffect, useState } from 'react';
import { Carregando, Msg, Tela, Topo } from './comum';
import LigarTelegram from './LigarTelegram';
import { chamar, limparErro, useMensagem, type Resposta } from './solar';
import { t } from './idioma';

interface CampoMorador {
  chave: string;
  rotulo: string;
  ajuda?: string;
  segredo?: boolean;
  uso_unico?: boolean;
  multilinha?: boolean;
  hora?: boolean; // HH:MM
  vinculo?: boolean; // não se digita (o Telegram liga pelo link)
  opcoes?: { valor: string; rotulo: string; descricao: string }[];
}
interface Morador {
  id?: string;
  nome?: string;
  pessoa?: string;
  eu?: boolean;
  temLogin?: boolean;
  preenchidos?: string[];
  [chave: string]: unknown;
}
interface Lista {
  campos: CampoMorador[];
  moradores: Morador[];
}
interface Cartao {
  k: string;
  original: Morador; // como veio do programa: o título do cartão não muda enquanto se digita
  valores: Record<string, string>;
}

const PADRAO = 'morador'; // o perfil de quem ainda não tem um
// Segredo de outro morador: só ele preenche; aqui aparece só se está preenchido.
const alheio = (c: CampoMorador, m: Morador) => Boolean(c.segredo && !c.uso_unico && !m.eu);
const some = (c: CampoMorador, m: Morador) => c.chave === 'senha_ha' && Boolean(m.temLogin);

let novos = 0;
const cartaoDe = (campos: CampoMorador[], m: Morador): Cartao => ({
  k: m.id || `novo-${novos++}`,
  original: m,
  valores: Object.fromEntries(campos.filter((c) => !alheio(c, m) && !some(c, m) && !c.vinculo && c.chave !== 'agendas').map((c) => [c.chave, String(m[c.chave] || (c.opcoes ? PADRAO : ''))])),
});

function Campo({ c, cartao, mudar, ligar }: { c: CampoMorador; cartao: Cartao; mudar: (valor: string) => void; ligar: () => void }) {
  const m = cartao.original;
  if (some(c, m)) return null;
  if (c.vinculo)
    return (
      <div className="campo-vinculo"><span>{c.rotulo}</span><span className="vinculo-linha"><b>{m[c.chave] ? t('Ligado') : t('Não ligado')}</b>{m.id ? <button onClick={ligar}>{m[c.chave] ? t('Ligar outro ou desligar') : t('Ligar pelo link')}</button> : <small>{t('Salve o morador antes.')}</small>}</span><small>{t('{ajuda} Liga pelo link de uso único: ninguém digita código.', { ajuda: c.ajuda })}</small></div>
    );
  const preenchido = (m.preenchidos || []).includes(c.chave);
  // As agendas se põem e se apagam uma a uma, em Meu perfil (aqui, um campo só trocaria todas de uma vez).
  if (c.chave === 'agendas')
    return <label className="largo">{c.rotulo}<input disabled value={preenchido ? t('Preenchido') : ''} placeholder={t('Nenhuma agenda')} /><small>{t('Cada morador põe e apaga as próprias agendas em Meu perfil, uma a uma.')}</small></label>;
  if (alheio(c, m))
    return <label className={c.multilinha ? 'largo' : ''}>{c.rotulo}<input disabled value={preenchido ? t('Preenchido pelo morador') : ''} placeholder={t('O morador preenche pelo link pessoal')} /><small>{t('Só o próprio morador vê e muda.')}</small></label>;
  const valor = cartao.valores[c.chave];
  const comuns = { 'data-campo': c.chave, value: valor, onChange: (e: { target: { value: string } }) => mudar(e.target.value) };
  const dica = c.segredo && preenchido ? 'preenchido' : '';
  let campo;
  if (c.opcoes) campo = <><select {...comuns}>{c.opcoes.map((o) => <option key={o.valor} value={o.valor} title={o.descricao}>{o.rotulo}</option>)}</select><small className="perfil-desc">{c.opcoes.find((o) => o.valor === valor)?.descricao}</small></>;
  else if (c.chave === 'usuario_ha' && m.temLogin) campo = <input {...comuns} disabled title={t('Login já criado no Home Assistant')} />;
  else if (c.multilinha) campo = <textarea {...comuns} rows={2} spellCheck={false} placeholder={dica} />;
  else campo = <input {...comuns} type={c.segredo ? 'password' : c.hora ? 'time' : 'text'} placeholder={dica} autoComplete="off" spellCheck={false} />;
  return <label className={c.multilinha ? 'largo' : ''}>{c.rotulo}{campo}{c.ajuda && <small>{c.ajuda}</small>}</label>;
}

export default function Moradores() {
  const [campos, setCampos] = useState<CampoMorador[]>([]);
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [msg, avisar] = useMensagem();
  const [telegramDe, abrirTelegram] = useState('');
  const receber = (r: Lista) => {
    setCampos(r.campos);
    setCartoes(r.moradores.map((m) => cartaoDe(r.campos, m)));
  };
  const reler = () => chamar<Lista>('moradores:ler').then(receber, (e) => avisar(limparErro(e), 'erro'));
  useEffect(() => void reler(), [avisar]);
  const salvar = async () => {
    avisar(t('Salvando...'));
    const r = await chamar<Resposta & Lista>('moradores:salvar', cartoes.map((c) => ({ id: c.original.id || undefined, ...c.valores })));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) receber(r);
  };
  const [confirmar, setConfirmar] = useState('');
  const remover = async (cartao: Cartao) => {
    setConfirmar('');
    avisar(t('Removendo {nome}...', { nome: cartao.original.nome }));
    try {
      const r = await chamar<Resposta & Lista>('moradores:remover', cartao.original.id);
      avisar(r.mensagem, r.ok ? 'ok' : 'erro');
      // Só o cartão removido sai: o que se digitou nos outros fica.
      if (r.ok) setCartoes((l) => l.filter((x) => x.k !== cartao.k));
    } catch (e) {
      avisar(limparErro(e), 'erro');
    }
  };
  if (!campos.length) return <Tela id="moradores">{msg.texto ? <Msg m={msg} /> : <Carregando />}</Tela>;
  return (
    <Tela id="moradores">
      <Topo><h2>{t('Moradores')}</h2></Topo>
      <p>{t('Cada morador tem o seu mordomo: o nome dele, para onde vão os avisos, as agendas, as tarefas e o celular que diz se ele está em casa. No Home Assistant, cada um é uma Pessoa, e a casa só fica "vazia" quando nenhum está.')}</p>
      <div id="moradores">
        {cartoes.map((cartao) => (
          <details key={cartao.k} className="grupo morador" open={!cartao.original.id}>
            <summary>{cartao.original.nome || t('Novo morador')} {cartao.original.pessoa && <small>person.{cartao.original.pessoa}</small>}</summary>
            <div className="grade">
              {campos.map((c) => <Campo key={c.chave} c={c} cartao={cartao} mudar={(v) => setCartoes((l) => l.map((x) => (x.k === cartao.k ? { ...x, valores: { ...x.valores, [c.chave]: v } } : x)))} ligar={() => abrirTelegram(cartao.original.id || '')} />)}
            </div>
            {!cartao.original.id ? (
              <div className="acoes esquerda"><button onClick={() => setCartoes((l) => l.filter((x) => x.k !== cartao.k))}>{t('Tirar da lista')}</button></div>
            ) : confirmar === cartao.k ? (
              <div className="acoes esquerda confirmar-remocao">
                <span>{t('Remover {nome} da casa? Apaga o login, a Pessoa e os segredos, e o bot para de responder a esse Telegram. Vale na hora.', { nome: cartao.original.nome })}</span>
                <button className="perigo" onClick={() => remover(cartao)}>{t('Remover')}</button>
                <button onClick={() => setConfirmar('')}>{t('Cancelar')}</button>
              </div>
            ) : (
              <div className="acoes esquerda"><button className="remover-morador" onClick={() => setConfirmar(cartao.k)}>{t('Remover da casa')}</button></div>
            )}
          </details>
        ))}
      </div>
      {telegramDe && (
        // Ligou ou desligou: o cartão mostra o novo estado (o resto do que se digitou fica).
        <LigarTelegram id={telegramDe} fechar={() => abrirTelegram('')} mudou={() => chamar<Lista>('moradores:ler').then((r) => setCartoes((l) => l.map((x) => { const novo = r.moradores.find((m) => m.id === x.original.id); return novo ? { ...x, original: { ...x.original, telegram_chat: novo.telegram_chat } } : x; })), () => {})} />
      )}
      <Msg m={msg} />
      <div className="acoes esquerda">
        <button id="morador-novo" onClick={() => setCartoes((l) => [...l, cartaoDe(campos, {})])}>{t('Adicionar morador')}</button>
        <button id="moradores-salvar" className="primario" onClick={salvar}>{t('Salvar')}</button>
      </div>
    </Tela>
  );
}
