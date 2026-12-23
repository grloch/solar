// O passo a passo do Spotify, para cada morador (Meu perfil, no computador), pensado para quem nunca fez isso. O Spotify
// só deixa um programa usar uma conta por um "app" cadastrado no site dele, e esse cadastro não se faz sozinho: o Solar
// guia cada clique, abre a página certa e dá cada valor para copiar. Cada pessoa cria o próprio app (quem cria é o
// dono e entra sem lista de convidados); o Client ID fica guardado com a conta dela. Se a casa já tem um app (as chaves),
// dá para usar o dela, desde que um administrador tenha posto a pessoa na lista.
import { useState } from 'react';
import { Dialogo, Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import { t } from '../idioma';
import { tb } from '../rico';

const VOLTA = 'http://127.0.0.1:8135/spotify';
const PAINEL = 'https://developer.spotify.com/dashboard';
const CRIAR = 'https://developer.spotify.com/dashboard/create';
const PASSOS = [t('Antes de começar'), t('Entrar no site'), t('Criar o app'), t('Copiar o código'), t('Autorizar')];
const ehId = (texto: string) => /^[0-9a-f]{32}$/i.test(texto.trim());

export function Copiar({ rotulo, valor, dica }: { rotulo: string; valor: string; dica?: string }) {
  const [copiou, setCopiou] = useState(false);
  const copiar = async () => {
    await navigator.clipboard.writeText(valor).catch(() => {});
    setCopiou(true);
    setTimeout(() => setCopiou(false), 2000);
  };
  return (
    <div className="spotify-copiar">
      <span><b>{rotulo}</b>{dica && <small className="apagado">{dica}</small>}</span>
      <code>{valor}</code>
      <button onClick={copiar}>{copiou ? t('Copiado') : t('Copiar')}</button>
    </div>
  );
}

export default function AssistenteSpotify({ fechar, pronto, casaTemApp }: { fechar: () => void; pronto: () => void; casaTemApp: boolean }) {
  const [passo, setPasso] = useState(0);
  const [clientId, setClientId] = useState('');
  const [doDaCasa, setDaCasa] = useState(false); // usar o app da casa, em vez de criar um
  const [ligando, setLigando] = useState(false);
  const [falhou, setFalhou] = useState(false); // a ajuda dos erros só aparece depois de uma tentativa que falhou
  const [msg, avisar] = useMensagem();
  const ir = (n: number) => {
    avisar('');
    setPasso(n);
  };

  const ligar = async () => {
    setLigando(true);
    avisar(t('O Spotify abriu no navegador. Clique em "Concordo" (Agree) lá e volte para cá.'));
    const r = await chamar<Resposta & { conta?: string }>('spotify:ligar', doDaCasa ? {} : { clientId: clientId.trim() }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    setLigando(false);
    if (!r.ok) {
      setFalhou(true);
      return avisar(t('Não ligou: {mensagem}', { mensagem: r.mensagem }), 'erro');
    }
    pronto();
    ir(5);
  };

  return (
    <Dialogo id="assistente-spotify" titulo={t('Ligar o meu Spotify')} fechar={fechar}>
      {passo < 5 && (
        <ol className="assistente-passos" aria-label={t('Passos')}>
          {PASSOS.map((p, i) => <li key={p} className={i === passo ? 'atual' : i < passo ? 'feito' : ''} aria-current={i === passo ? 'step' : undefined}>{p}</li>)}
        </ol>
      )}

      {passo === 0 && (
        <div className="assistente-corpo">
          <p>{t('Com o Spotify ligado, o celular da casa mostra a música que você está ouvindo e deixa trocar de música, pausar e mudar o volume.')}</p>
          <p>{t('O Spotify pede um cadastro rápido no site dele, feito uma vez só. São uns 5 minutos, e o Solar mostra cada clique.')}</p>
          <ul>
            <li>{t('Você vai precisar do e-mail e da senha da sua conta do Spotify.')}</li>
            <li>{t('O site do Spotify é em inglês: aqui você vê o que aparece lá e o que fazer.')}</li>
            <li>{t('Para trocar de música e pausar pelo celular, a conta precisa ser Premium. Sem Premium, dá só para ver o que está tocando.')}</li>
          </ul>
          <div className="acoes">
            {casaTemApp && <button onClick={() => { setDaCasa(true); ir(4); }} title={t('Só funciona se um administrador já pôs você na lista do app da casa')}>{t('Usar o app da casa')}</button>}
            <button className="primario" onClick={() => { setDaCasa(false); ir(1); }}>{t('Começar')}</button>
          </div>
        </div>
      )}

      {passo === 1 && (
        <div className="assistente-corpo">
          <ol>
            <li>{tb('Clique em <b>Abrir o site do Spotify</b>, aqui embaixo. Ele abre no navegador.')}</li>
            <li>{tb('Se aparecer <b>Log in</b>, entre com o e-mail e a senha do seu Spotify.')}</li>
            <li>{tb('Na primeira vez, o site pede para aceitar os termos de quem cria apps: marque a caixa <i>Accept the Spotify Developer Terms of Service</i> e clique em <b>Accept the terms</b>. Se ele pedir para confirmar o e-mail, abra o e-mail que o Spotify mandou, clique no link e volte para o site.')}</li>
            <li>{tb('Você está no lugar certo quando vir a página <b>Dashboard</b>, com o botão <b>Create app</b>.')}</li>
          </ol>
          <div className="acoes">
            <button onClick={() => ir(0)}>{t('Voltar')}</button>
            <button onClick={() => chamar('abrir:externo', PAINEL)}>{t('Abrir o site do Spotify')}</button>
            <button className="primario" onClick={() => ir(2)}>{t('Estou no Dashboard')}</button>
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="assistente-corpo">
          <p>{tb('Clique em <b>Create app</b> no site (ou em <b>Abrir o formulário</b>, aqui) e preencha cada campo. Use os botões Copiar e cole lá (Ctrl+V):')}</p>
          <Copiar rotulo={t('App name')} valor="Solar" />
          <Copiar rotulo={t('App description')} valor={t('Minha música no Solar de casa')} />
          <Copiar rotulo={t('Redirect URIs')} valor={VOLTA} dica={t('Depois de colar, clique em Add, ao lado.')} />
          <ol>
            <li>{tb('Em <i>Which API/SDKs are you planning to use?</i>, marque <b>Web API</b>.')}</li>
            <li>{tb('Marque a caixa <i>I understand and agree with Spotify\'s Developer Terms of Service</i>.')}</li>
            <li>{tb('Clique em <b>Save</b>. O site mostra a página do app novo.')}</li>
          </ol>
          <div className="acoes">
            <button onClick={() => ir(1)}>{t('Voltar')}</button>
            <button onClick={() => chamar('abrir:externo', CRIAR)}>{t('Abrir o formulário')}</button>
            <button className="primario" onClick={() => ir(3)}>{t('Salvei o app')}</button>
          </div>
        </div>
      )}

      {passo === 3 && (
        <div className="assistente-corpo">
          <ol>
            <li>{tb('Na página do app que você acabou de salvar, clique em <b>Settings</b> (no alto, à direita).')}</li>
            <li>{tb('Procure <b>Client ID</b>: é um código de 32 letras e números. Selecione, copie (Ctrl+C) e cole aqui embaixo.')}</li>
          </ol>
          <p className="apagado">{tb('Não precisa do <i>Client secret</i>. Esse código não é senha: ele só diz ao Spotify qual app está pedindo.')}</p>
          <label>{t('Client ID')}<input value={clientId} autoFocus spellCheck={false} placeholder={t('Cole aqui o Client ID')} onChange={(e) => setClientId(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ehId(clientId) && ir(4)} /></label>
          {clientId.trim() && !ehId(clientId) && <p className="erro">{t('Esse não parece o Client ID: ele tem 32 letras e números, sem espaços. Confira se copiou tudo.')}</p>}
          <div className="acoes">
            <button onClick={() => ir(2)}>{t('Voltar')}</button>
            <button className="primario" disabled={!ehId(clientId)} onClick={() => ir(4)}>{t('Continuar')}</button>
          </div>
        </div>
      )}

      {passo === 4 && (
        <div className="assistente-corpo">
          <p>{tb('Último passo. Clique em <b>Ligar o meu Spotify</b>: o navegador abre uma página do Spotify perguntando se o Solar pode ver e controlar o que você ouve. Clique em <b>Concordo</b> (ou <i>Agree</i>). A página diz que pode fechar, e o Solar termina sozinho.')}</p>
          {falhou && (
          <details open>
            <summary>{t('O que o navegador mostrou?')}</summary>
            <ul>
              <li>{tb('<i>INVALID_CLIENT: Invalid client</i>: o Client ID está errado. Volte e copie de novo.')}</li>
              <li>{tb('<i>INVALID_CLIENT: Invalid redirect URI</i>: o endereço do Redirect URIs não ficou igual. Abra o app no site, Settings, Edit, e confira se ele está lá (e se clicou em Add e em Save).')}</li>
              <li>{tb('Fala em usuário não registrado (<i>user not registered</i>): a conta com que você entrou não é a dona do app. No site, abra o app, <i>User Management</i>, e ponha o nome e o e-mail dessa conta.')}</li>
              <li>{tb('O navegador diz que não conseguiu abrir a página (<i>127.0.0.1</i> recusou a conexão): o Solar fechou no meio. Clique em <i>Ligar o meu Spotify</i> de novo.')}</li>
              <li>{t('Nada aconteceu no navegador: clique de novo e confira se ele abriu atrás desta janela.')}</li>
            </ul>
          </details>
          )}
          <div className="acoes">
            <button onClick={() => ir(doDaCasa ? 0 : 3)}>{t('Voltar')}</button>
            <button className="primario" disabled={ligando} onClick={ligar}>{ligando ? t('Esperando o Spotify...') : t('Ligar o meu Spotify')}</button>
          </div>
        </div>
      )}

      {passo === 5 && (
        <div className="assistente-corpo">
          <p className="ok">{t('Pronto, o seu Spotify está ligado.')}</p>
          <p>{t('Quando você tocar uma música (no celular, no computador ou na caixa de som), o logo do Spotify acende na Casa do celular, e a página Spotify mostra a música, a capa e a letra.')}</p>
          <div className="acoes"><button className="primario" onClick={fechar}>{t('Fechar')}</button></div>
        </div>
      )}
      <Msg m={msg} />
    </Dialogo>
  );
}
