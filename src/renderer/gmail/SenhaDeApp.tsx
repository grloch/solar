// O jeito fácil de ligar o Gmail (Meu perfil): a senha de app do Google. Com a verificação em duas etapas ligada, o Google
// cria uma senha de 16 letras só para um programa ler o e-mail; a pessoa cola aqui com o e-mail e pronto (o Solar confere
// entrando no Gmail antes de guardar). Quem não tem a senha de app (conta de empresa ou escola, proteção avançada) segue
// pelo outro jeito, o passo a passo do Google Cloud (AssistenteGmail).
import { useState } from 'react';
import { Dialogo, Msg } from '../comum';
import { chamar, limparErro, NO_CELULAR, useMensagem, type Resposta } from '../solar';
import { Copiar } from '../midia/AssistenteSpotify';
import { t } from '../idioma';
import { tb } from '../rico';

const DUAS_ETAPAS = 'https://myaccount.google.com/signinoptions/two-step-verification';
const SENHAS_DE_APP = 'https://myaccount.google.com/apppasswords';
const PASSOS = [t('Verificação em duas etapas'), t('Senha de app'), t('Pronto')];
const abrir = (url: string) => (NO_CELULAR ? void window.open(url, '_blank') : void chamar('abrir:externo', url));
const soLetras = (v: string) => v.replace(/\s+/g, '');

export default function SenhaDeApp({ fechar, pronto, outroJeito }: { fechar: () => void; pronto: () => void; outroJeito?: () => void }) {
  const [passo, setPasso] = useState(0);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [ligando, setLigando] = useState(false);
  const [msg, avisar] = useMensagem();
  const ir = (n: number) => {
    avisar('');
    setPasso(n);
  };
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const senhaOk = /^[a-z]{16}$/i.test(soLetras(senha));
  const ligar = async () => {
    setLigando(true);
    avisar(t('Entrando no Gmail para conferir...'));
    const r = await chamar<Resposta & { email?: string }>('gmail:ligar-senha', { email: email.trim(), senha: soLetras(senha) }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    setLigando(false);
    if (!r.ok) return avisar(r.mensagem, 'erro');
    pronto();
    ir(2);
  };
  const semSenhaDeApp = outroJeito && (
    <p className="apagado pequeno">
      {t('A página diz que a configuração não está disponível para a sua conta? Acontece com contas de empresa ou de escola.')}{' '}
      <button className="link" onClick={outroJeito}>{t('Usar o outro jeito')}</button>
    </p>
  );

  return (
    <Dialogo id="assistente-gmail" titulo={t('Ligar o meu Gmail')} fechar={fechar}>
      {passo < 2 && (
        <ol className="assistente-passos" aria-label={t('Passos')}>
          {PASSOS.slice(0, 2).map((p, i) => <li key={p} className={i === passo ? 'atual' : i < passo ? 'feito' : ''} aria-current={i === passo ? 'step' : undefined}>{p}</li>)}
        </ol>
      )}

      {passo === 0 && (
        <div className="assistente-corpo">
          <p>{t('Com o Gmail ligado, os seus e-mails não lidos aparecem na página Hoje e no resumo do dia: quem mandou e o assunto. O Solar só lê: nunca manda, apaga nem marca nada como lido.')}</p>
          <p>{tb('Leva uns 3 minutos. O Google pede uma <b>senha de app</b>: uma senha só para o Solar, diferente da sua, que você pode apagar quando quiser. Para ter senha de app, a conta precisa da <b>verificação em duas etapas</b> (o código no celular ao entrar).')}</p>
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b>. Se o Google pedir, entre com a sua conta do Gmail.')}</li>
            <li>{tb('Se a página disser que a verificação em duas etapas está <b>ativada</b> (On), é só seguir.')}</li>
            <li>{tb('Se não, clique em <b>Ativar a verificação em duas etapas</b> (Turn on 2-Step Verification) e siga o Google: ele pede o número do seu celular e manda um código por SMS para conferir.')}</li>
          </ol>
          <div className="acoes">
            <button onClick={() => abrir(DUAS_ETAPAS)}>{t('Abrir a página')}</button>
            <button className="primario" onClick={() => ir(1)}>{t('Está ativada')}</button>
          </div>
        </div>
      )}

      {passo === 1 && (
        <div className="assistente-corpo">
          <ol>
            <li>{tb('Clique em <b>Abrir a página</b>. O Google pode pedir a sua senha de novo: é normal.')}</li>
            <li>{tb('Se o Google levar você de volta para a <b>verificação em duas etapas</b>, ela ainda não está ativada: ative lá (o passo anterior) e clique em <b>Abrir a página</b> de novo.')}</li>
            <li>{tb('Em <b>Nome do app</b> (App name), cole o nome abaixo e clique em <b>Criar</b> (Create).')}</li>
          </ol>
          <Copiar rotulo={t('Nome do app')} valor="Solar" />
          <ol start={4}>
            <li>{tb('Aparece uma janela com a senha: <b>16 letras</b>, em quatro grupos. Copie e cole aqui embaixo (os espaços não importam). Depois, pode clicar em <b>Concluído</b> (Done) lá.')}</li>
          </ol>
          <div className="grade">
            <label>{t('O seu e-mail do Gmail')}<input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@gmail.com" autoComplete="off" spellCheck={false} disabled={ligando} /></label>
            <label>{t('Senha de app')}<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="xxxx xxxx xxxx xxxx" autoComplete="off" spellCheck={false} disabled={ligando} />
              {senha && !senhaOk && <small className="erro">{t('São 16 letras. Confira se copiou a senha inteira.')}</small>}
            </label>
          </div>
          <Msg m={msg} />
          {semSenhaDeApp}
          <div className="acoes">
            <button onClick={() => ir(0)} disabled={ligando}>{t('Voltar')}</button>
            <button onClick={() => abrir(SENHAS_DE_APP)}>{t('Abrir a página')}</button>
            <button className="primario" onClick={() => void ligar()} disabled={!emailOk || !senhaOk || ligando}>{ligando ? t('Conferindo...') : t('Ligar o meu Gmail')}</button>
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="assistente-corpo">
          <p className="ok">{t('Pronto: o Gmail está ligado.')}</p>
          <p>{t('Os não lidos da caixa de entrada aparecem na Casa, na página Hoje e no resumo do dia. Para desligar, use Desligar em Meu perfil; se quiser, apague também a senha de app na página do Google.')}</p>
          <div className="acoes"><button className="primario" onClick={fechar}>{t('Fechar')}</button></div>
        </div>
      )}
    </Dialogo>
  );
}
