// Meu perfil: cada um vê e muda só o próprio. Nome, senha do login, Telegram, as chaves pessoais (os segredos só a
// pessoa vê: a tela só sabe se estão preenchidos) e o que as permissões deixam. Perfil e login, só o administrador muda.
import { useEffect, useState } from 'react';
import { Carregando, Msg, Tela, Topo } from './comum';
import LigarTelegram from './LigarTelegram';
import MinhasAgendas from './agenda/MinhasAgendas';
import LocalDoTempo, { type Local } from './tempo/LocalDoTempo';
import { chamar, limparErro, useMensagem, type Resposta } from './solar';

interface Campo {
  chave: string;
  rotulo: string;
  ajuda?: string;
  segredo?: boolean;
  multilinha?: boolean;
}
interface Lugar {
  comodo: string;
  nomes: string[];
}
interface Perfil {
  rede: boolean;
  nome: string;
  login: string;
  telegram: boolean;
  local: Local | null;
  perfil: { id: string; nome: string; descricao: string };
  campos: Campo[];
  valores: Record<string, string>;
  preenchidos: string[];
  permissoes: { admin: boolean; proprias: boolean; conjuntos: string[]; controla: Lugar[]; ve: Lugar[]; ocultos: number };
}

function Lugares({ titulo, lista, vazio }: { titulo: string; lista: Lugar[]; vazio: string }) {
  return (
    <div className="perm-lista">
      <h4>{titulo}</h4>
      {!lista.length ? <p className="apagado">{vazio}</p> : (
        <ul>{lista.map((l) => <li key={l.comodo}><b>{l.comodo}</b>: {l.nomes.join(', ')}</li>)}</ul>
      )}
    </div>
  );
}

export default function MeuPerfil() {
  const [dados, setDados] = useState<Perfil | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [senha, setSenha] = useState({ atual: '', nova: '', repetir: '' });
  const [telegram, abrirTelegram] = useState(false);
  const [msg, avisar] = useMensagem();
  const [msgSenha, avisarSenha] = useMensagem();

  const ler = () =>
    chamar<Resposta & Perfil>('perfil:ler').then(
      (r) => {
        if (!r.ok) return avisar(r.mensagem, 'erro');
        setDados(r);
        setValores({ nome: r.nome, ...r.valores });
      },
      (e) => avisar(limparErro(e), 'erro'),
    );
  useEffect(() => void ler(), []);

  const salvar = async () => {
    if (!String(valores.nome || '').trim()) return avisar('O nome não pode ficar em branco.', 'erro');
    avisar('Salvando...');
    const r = await chamar<Resposta>('perfil:salvar', valores).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisar(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) {
      ler();
    }
  };
  const trocarSenha = async () => {
    if (senha.nova !== senha.repetir) return avisarSenha('A senha nova e a repetição não são iguais.', 'erro');
    avisarSenha('Trocando a senha...');
    const r = await chamar<Resposta>('perfil:senha', { atual: senha.atual, nova: senha.nova }).catch((e) => ({ ok: false, mensagem: limparErro(e) }));
    avisarSenha(r.mensagem, r.ok ? 'ok' : 'erro');
    if (r.ok) setSenha({ atual: '', nova: '', repetir: '' });
  };

  if (!dados) return <Tela id="meu-perfil">{msg.texto ? <Msg m={msg} /> : <Carregando />}</Tela>;
  const p = dados.permissoes;
  const mudar = (chave: string, v: string) => setValores((x) => ({ ...x, [chave]: v }));
  return (
    <Tela id="meu-perfil">
      <Topo><h2>Meu perfil</h2></Topo>

      <section className="grupo">
        <h3>Quem sou</h3>
        <div className="grade">
          <label>Nome<input data-campo="nome" value={valores.nome || ''} onChange={(e) => mudar('nome', e.target.value)} disabled={dados.rede} /></label>
          <label>Perfil<input value={dados.perfil.nome} disabled /><small>{dados.perfil.descricao} Quem muda o perfil é um administrador.</small></label>
          <label>Login<input value={dados.login || 'Sem login'} disabled /><small>O login não muda; a senha, sim (abaixo).</small></label>
        </div>
      </section>

      <section className="grupo">
        <h3>Senha</h3>
        {!dados.login ? <p className="apagado">Você ainda não tem login. Um administrador cria em Moradores.</p> : (
          <>
            <div className="grade">
              <label>Senha atual<input id="senha-atual" type="password" autoComplete="current-password" value={senha.atual} onChange={(e) => setSenha({ ...senha, atual: e.target.value })} /></label>
              <label>Senha nova<input id="senha-nova" type="password" autoComplete="new-password" value={senha.nova} onChange={(e) => setSenha({ ...senha, nova: e.target.value })} /><small>Pelo menos 8 caracteres. Vale no Solar e no app da casa.</small></label>
              <label>Repita a senha nova<input id="senha-repetir" type="password" autoComplete="new-password" value={senha.repetir} onChange={(e) => setSenha({ ...senha, repetir: e.target.value })} /></label>
            </div>
            <Msg m={msgSenha} />
            <div className="acoes esquerda"><button id="trocar-senha" onClick={trocarSenha} disabled={!senha.atual || !senha.nova || !senha.repetir}>Trocar a senha</button></div>
          </>
        )}
      </section>

      {!dados.rede && (
        <section className="grupo">
          <h3>Telegram</h3>
          <div className="vinculo-linha">
            <span className={dados.telegram ? 'ok' : 'apagado'}>{dados.telegram ? 'Ligado: os avisos chegam lá e você fala com o bot.' : 'Não ligado.'}</span>
            <button onClick={() => abrirTelegram(true)}>{dados.telegram ? 'Ligar outro ou desligar' : 'Ligar o meu Telegram'}</button>
          </div>
        </section>
      )}
      {telegram && <LigarTelegram fechar={() => { abrirTelegram(false); ler(); }} mudou={ler} />}

      <MinhasAgendas rede={dados.rede} />
      <LocalDoTempo local={dados.local} rede={dados.rede} mudou={ler} />

      <section className="grupo">
        <h3>Minhas chaves</h3>
        <p className="apagado">Só você vê as senhas e os tokens daqui: o administrador só sabe se estão preenchidos. Em branco, o que já estava continua.</p>
        <div className="grade">
          {dados.campos.map((c) => {
            const preenchido = dados.preenchidos.includes(c.chave);
            const comuns = { 'data-campo': c.chave, value: valores[c.chave] || '', disabled: dados.rede, onChange: (e: { target: { value: string } }) => mudar(c.chave, e.target.value) };
            const dica = c.segredo && preenchido ? 'preenchido' : '';
            return (
              <label key={c.chave} className={c.multilinha ? 'largo' : ''}>
                {c.rotulo}
                {c.multilinha ? <textarea {...comuns} rows={2} spellCheck={false} placeholder={dica} /> : <input {...comuns} type={c.segredo ? 'password' : 'text'} placeholder={dica} autoComplete="off" spellCheck={false} />}
                {c.ajuda && <small>{c.ajuda}</small>}
              </label>
            );
          })}
        </div>
        <Msg m={msg} />
        {dados.rede ? <p className="apagado">O nome e as chaves se mudam no Solar que cuida da casa.</p> : (
          <div className="acoes esquerda"><button id="perfil-salvar" className="primario" onClick={salvar}>Salvar</button></div>
        )}
      </section>

      <section className="grupo">
        <h3>O que eu posso</h3>
        {p.admin ? <p>Como administrador, você vê e controla tudo na casa, e mexe no Solar (moradores, chaves, rotinas).</p> : (
          <>
            <p>
              Você segue o perfil <b>{dados.perfil.nome}</b>
              {p.proprias ? ', com regras próprias definidas por um administrador' : ''}
              {p.conjuntos.length ? ` e ${p.conjuntos.length === 1 ? 'o conjunto' : 'os conjuntos'} ${p.conjuntos.join(', ')}` : ''}.
              {p.ocultos ? ` ${p.ocultos} ${p.ocultos === 1 ? 'aparelho fica escondido' : 'aparelhos ficam escondidos'} para você.` : ''}
            </p>
            <Lugares titulo="Controla" lista={p.controla} vazio="Nenhum aparelho." />
            <Lugares titulo="Só vê" lista={p.ve} vazio="Nenhum aparelho." />
          </>
        )}
      </section>
    </Tela>
  );
}
