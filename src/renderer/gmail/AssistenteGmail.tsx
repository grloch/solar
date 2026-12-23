// O passo a passo do Gmail, para cada morador (Meu perfil, no computador), pensado para quem nunca abriu o Google Cloud.
// O Google só deixa um programa ler o Gmail por um "app" cadastrado lá, e esse cadastro não se faz sozinho: o Solar
// explica cada clique, abre a página certa (já no lugar do passo) e dá cada valor para copiar. Os nomes dos botões vão
// como aparecem no Google em português, com o inglês ao lado (a página segue o idioma da conta do Google).
// O app fica "em produção" sem a verificação do Google: por isso a tela do login avisa que ele não foi verificado (é
// da própria pessoa), e o passo a passo conta isso antes, para ninguém se assustar.
import { useState } from 'react';
import { Dialogo, Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import { Copiar } from '../midia/AssistenteSpotify';
import { t } from '../idioma';
import { tb } from '../rico';

const CONSOLE = 'https://console.cloud.google.com';
const PAGINAS = {
  projeto: `${CONSOLE}/projectcreate`,
  api: `${CONSOLE}/apis/library/gmail.googleapis.com`,
  consentimento: `${CONSOLE}/auth/overview`,
  publico: `${CONSOLE}/auth/audience`,
  chave: `${CONSOLE}/auth/clients/create`,
  chaves: `${CONSOLE}/auth/clients`,
};
const PASSOS = [t('Antes de começar'), t('Criar o projeto'), t('Ligar a API do Gmail'), t('Apresentar o app'), t('Publicar o app'), t('Criar a chave'), t('Autorizar')];
const ehId = (v: string) => /^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$/i.test(v.trim());
const ehSegredo = (v: string) => /^GOCSPX-[\w-]{10,}$/.test(v.trim());
const abrir = (url: string) => void chamar('abrir:externo', url);

export default function AssistenteGmail({ fechar, pronto }: { fechar: () => void; pronto: () => void }) {
  const [passo, setPasso] = useState(0);
  const [id, setId] = useState('');
  const [segredo, setSegredo] = useState('');
  const [ligando, setLigando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [email, setEmail] = useState('');
  const [msg, avisar] = useMensagem();
  const ir = (n: number) => {
    avisar('');
    setPasso(n);
  };
  const ligar = async () => {
    setLigando(true);
    avisar(t('O Google abriu no navegador. Siga as instruções acima lá e depois volte para cá.'));
    const r = await chamar<Resposta & { email?: string }>('gmail:ligar', { clientId: id.trim(), segredo: segredo.trim() }).catch((e) => ({ ok: false, mensagem: limparErro(e), email: '' }));
    setLigando(false);
    if (!r.ok) {
      setFalhou(true);
      return avisar(t('Não ligou: {mensagem}', { mensagem: r.mensagem }), 'erro');
    }
    setEmail(r.email || '');
    pronto();
    ir(7);
  };
  // Os botões do pé de cada passo: voltar, abrir a página do passo e seguir.
  const pe = (voltar: number, pagina: string | null, rotuloPagina: string, seguir: string, podeSeguir = true) => (
    <div className="acoes">
      <button onClick={() => ir(voltar)}>{t('Voltar')}</button>
      {pagina && <button onClick={() => abrir(pagina)}>{rotuloPagina}</button>}
      <button className="primario" disabled={!podeSeguir} onClick={() => ir(passo + 1)}>{seguir}</button>
    </div>
  );

  return (
    <Dialogo id="assistente-gmail" titulo={t('Ligar o meu Gmail')} fechar={fechar}>
      {passo < 7 && (
        <ol className="assistente-passos" aria-label={t('Passos')}>
          {PASSOS.map((p, i) => <li key={p} className={i === passo ? 'atual' : i < passo ? 'feito' : ''} aria-current={i === passo ? 'step' : undefined}>{p}</li>)}
        </ol>
      )}

      {passo === 0 && (
        <div className="assistente-corpo">
          <p>{t('Com o Gmail ligado, os seus e-mails não lidos aparecem na página Hoje e no resumo do dia: quem mandou e o assunto.')}</p>
          <p>{tb('O Solar <b>só lê</b>: ele nunca manda, apaga nem muda nenhum e-mail. E só você vê os seus.')}</p>
          <p>{t('O Google pede um cadastro no site dele, feito uma vez só. São uns 10 minutos, e o Solar mostra cada clique. Vale a pena fazer com calma, sem pular nenhum passo.')}</p>
          <ul>
            <li>{t('Você vai precisar do e-mail e da senha da sua conta do Gmail.')}</li>
            <li>{t('Use uma conta pessoal do Gmail. Contas de empresa ou de escola costumam bloquear isso.')}</li>
            <li>{t('Em cada passo, o botão do meio abre a página certa no navegador. Deixe o navegador e o Solar lado a lado, se puder.')}</li>
            <li>{t('No fim, o Google vai avisar que o app "não foi verificado". É normal: o app é seu, criado por você agora. O Solar explica o que clicar.')}</li>
          </ul>
          <div className="acoes"><button className="primario" onClick={() => ir(1)}>{t('Começar')}</button></div>
        </div>
      )}

      {passo === 1 && (
        <div className="assistente-corpo">
          <p>{t('Primeiro, um "projeto" no Google Cloud: é a pasta onde fica o seu app. É grátis e não pede cartão.')}</p>
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b>, aqui embaixo. Se o Google pedir, entre com a sua conta do Gmail.')}</li>
            <li>{tb('Na primeira vez, o Google pergunta o país e pede para aceitar os termos: escolha <b>Brasil</b>, marque a caixa dos termos e clique em <b>Concordar e continuar</b> (Agree and continue).')}</li>
            <li>{tb('Em <b>Nome do projeto</b> (Project name), apague o que estiver lá e cole o nome abaixo. Em <b>Local</b> (Location), deixe <b>Sem organização</b>.')}</li>
          </ol>
          <Copiar rotulo={t('Nome do projeto')} valor="Solar" />
          <ol start={4}>
            <li>{tb('Clique em <b>Criar</b> (Create) e espere uns segundos, até o sininho, no alto, avisar que o projeto foi criado.')}</li>
            <li>{tb('Confira no alto da página, ao lado do logo do Google Cloud, se está escrito <b>Solar</b>. Se não estiver, clique ali e escolha o projeto <b>Solar</b>.')}</li>
          </ol>
          {pe(0, PAGINAS.projeto, t('Abrir a página'), t('O projeto Solar está escolhido'))}
        </div>
      )}

      {passo === 2 && (
        <div className="assistente-corpo">
          <p>{t('Agora, liga a parte do Google que deixa ler o Gmail (a "API do Gmail").')}</p>
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b>. Ela mostra <b>Gmail API</b>.')}</li>
            <li>{tb('Confira se no alto está o projeto <b>Solar</b>.')}</li>
            <li>{tb('Clique no botão azul <b>Ativar</b> (Enable) e espere a página trocar. Se o botão já disser <b>Gerenciar</b> (Manage), ela já está ligada.')}</li>
          </ol>
          {pe(1, PAGINAS.api, t('Abrir a página'), t('A API está ativada'))}
        </div>
      )}

      {passo === 3 && (
        <div className="assistente-corpo">
          <p>{t('O Google quer saber o nome do app e de quem ele é: é o que aparece quando você autorizar, no fim. São quatro partes, uma depois da outra, na mesma página.')}</p>
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b> e depois em <b>Vamos começar</b> (Get started).')}</li>
            <li>{tb('<b>Informações do app</b>: em <b>Nome do app</b> (App name), cole o nome abaixo. Em <b>E-mail para suporte do usuário</b> (User support email), escolha o seu e-mail na lista. Clique em <b>Próxima</b> (Next).')}</li>
          </ol>
          <Copiar rotulo={t('Nome do app')} valor="Solar" />
          <ol start={3}>
            <li>{tb('<b>Público</b> (Audience): marque <b>Externo</b> (External) e clique em <b>Próxima</b>.')}</li>
            <li>{tb('<b>Informações de contato</b> (Contact information): digite o seu e-mail e clique em <b>Próxima</b>.')}</li>
            <li>{tb('<b>Concluir</b> (Finish): marque a caixa que concorda com a política de dados do Google, clique em <b>Continuar</b> e depois em <b>Criar</b> (Create).')}</li>
          </ol>
          <p className="apagado">{tb('Se a página não tiver <i>Vamos começar</i>, mas mostrar o resumo do app, essa parte já foi feita: pode seguir.')}</p>
          {pe(2, PAGINAS.consentimento, t('Abrir a página'), t('Criei'))}
        </div>
      )}

      {passo === 4 && (
        <div className="assistente-corpo">
          <p>{t('O app nasce "em teste", e um app em teste desliga o Gmail do Solar a cada 7 dias. Publicar resolve isso. Publicar não deixa ninguém mais ver nada: o app continua sendo só seu.')}</p>
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b>. Ela mostra <b>Público</b> (Audience), com <b>Status da publicação: Em teste</b> (Testing).')}</li>
            <li>{tb('Clique em <b>Publicar app</b> (Publish app) e, na janela que abre, em <b>Confirmar</b> (Confirm).')}</li>
            <li>{tb('Pronto quando o status disser <b>Em produção</b> (In production).')}</li>
          </ol>
          <p className="apagado">{t('Se a janela falar em verificação, pode confirmar assim mesmo: a verificação só é exigida de apps usados por muita gente.')}</p>
          {pe(3, PAGINAS.publico, t('Abrir a página'), t('Está em produção'))}
        </div>
      )}

      {passo === 5 && (
        <div className="assistente-corpo">
          <p>{t('Por último no site, a chave que o Solar usa para pedir a sua autorização.')}</p>
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b>. Ela mostra <b>Criar ID do cliente OAuth</b> (Create OAuth client ID).')}</li>
            <li>{tb('Em <b>Tipo de aplicativo</b> (Application type), escolha <b>App para computador</b> (Desktop app). Esse tipo é importante: os outros não funcionam com o Solar.')}</li>
            <li>{tb('Em <b>Nome</b> (Name), pode deixar o que vier, ou escrever <b>Solar</b>. Clique em <b>Criar</b> (Create).')}</li>
            <li>{tb('Abre uma janela com dois códigos. Copie cada um (o botão de copiar fica ao lado dele) e cole aqui embaixo, no campo certo.')}</li>
          </ol>
          <label>{t('ID do cliente (Client ID)')}<input value={id} autoFocus spellCheck={false} placeholder={t('Termina em .apps.googleusercontent.com')} onChange={(e) => setId(e.target.value)} /></label>
          {id.trim() && !ehId(id) && <p className="erro">{t('Esse não parece o ID do cliente: ele é um número, um traço e um código, e termina em .apps.googleusercontent.com. Confira se copiou tudo.')}</p>}
          <label>{t('Chave secreta do cliente (Client secret)')}<input value={segredo} spellCheck={false} autoComplete="off" placeholder={t('Começa com GOCSPX-')} onChange={(e) => setSegredo(e.target.value)} /></label>
          {segredo.trim() && !ehSegredo(segredo) && <p className="erro">{t('Essa não parece a chave secreta: ela começa com GOCSPX-. Confira se copiou tudo.')}</p>}
          <p className="apagado">{tb('Fechou a janela antes de copiar? Abra a <b>lista de clientes</b>, clique no <b>Solar</b> e copie de lá; se a chave secreta não aparecer, clique em <b>Adicionar chave secreta</b> (Add secret).')}</p>
          <div className="acoes">
            <button onClick={() => ir(4)}>{t('Voltar')}</button>
            <button onClick={() => abrir(PAGINAS.chave)}>{t('Abrir a página')}</button>
            <button onClick={() => abrir(PAGINAS.chaves)}>{t('Abrir a lista de clientes')}</button>
            <button className="primario" disabled={!ehId(id) || !ehSegredo(segredo)} onClick={() => ir(6)}>{t('Continuar')}</button>
          </div>
        </div>
      )}

      {passo === 6 && (
        <div className="assistente-corpo">
          <p>{tb('Último passo. Clique em <b>Ligar o meu Gmail</b>: o navegador abre o Google. Lá:')}</p>
          <ol>
            <li>{tb('Escolha a sua conta do Gmail (a mesma do projeto).')}</li>
            <li>{tb('Aparece <b>O Google não verificou este app</b> (Google hasn\'t verified this app). É o aviso de que falamos: o app é seu. Clique em <b>Avançado</b> (Advanced), no canto de baixo, e depois em <b>Acessar Solar (não seguro)</b> (Go to Solar (unsafe)).')}</li>
            <li>{tb('Na tela seguinte, o Google mostra o que o Solar quer: <b>ler os seus e-mails</b>. Se houver uma caixa ao lado, marque. Clique em <b>Continuar</b> (Continue).')}</li>
            <li>{tb('A página diz que o Gmail foi ligado e que pode fechar. O Solar termina sozinho.')}</li>
          </ol>
          {falhou && (
            <details open>
              <summary>{t('O que o navegador mostrou?')}</summary>
              <ul>
                <li>{tb('<i>Acesso bloqueado</i> ou <i>access_denied</i>: o app ainda está em teste. Volte ao passo <b>Publicar o app</b>.')}</li>
                <li>{tb('<i>invalid_client</i> ou <i>The OAuth client was not found</i>: o ID ou a chave secreta não estão certos. Volte ao passo <b>Criar a chave</b> e copie de novo.')}</li>
                <li>{tb('Fala em <i>redirect_uri_mismatch</i>: a chave não é do tipo <b>App para computador</b>. Crie outra no passo <b>Criar a chave</b>, escolhendo esse tipo.')}</li>
                <li>{tb('Fala que a API do Gmail não foi usada ou está desativada: volte ao passo <b>Ligar a API do Gmail</b>.')}</li>
                <li>{t('Nada aconteceu no navegador: clique de novo e confira se ele abriu atrás desta janela.')}</li>
              </ul>
            </details>
          )}
          <div className="acoes">
            <button onClick={() => ir(5)}>{t('Voltar')}</button>
            <button className="primario" disabled={ligando} onClick={ligar}>{ligando ? t('Esperando o Google...') : t('Ligar o meu Gmail')}</button>
          </div>
        </div>
      )}

      {passo === 7 && (
        <div className="assistente-corpo">
          <p className="ok">{email ? t('Pronto, o Gmail {email} está ligado.', { email }) : t('Pronto, o seu Gmail está ligado.')}</p>
          <p>{t('Os e-mails não lidos da sua caixa de entrada aparecem na Casa, na página Hoje e no resumo do dia. Clicar num deles abre o e-mail no Gmail.')}</p>
          <p className="apagado">{t('Para desligar, use o botão Desligar em Meu perfil. Dá também para tirar o acesso pela sua conta do Google, em Segurança, Apps de terceiros.')}</p>
          <div className="acoes"><button className="primario" onClick={fechar}>{t('Fechar')}</button></div>
        </div>
      )}
      <Msg m={msg} />
    </Dialogo>
  );
}
