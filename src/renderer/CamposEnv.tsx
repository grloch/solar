// As chaves dos serviços, em grupos: usadas na instalação e na tela Chaves.
import { useCallback, useState } from 'react';
import { Msg } from './comum';
import { chamar, useMensagem } from './solar';
import { t } from './idioma';

interface CampoEnv {
  chave: string;
  rotulo: string;
  ajuda?: string;
  segredo?: boolean;
  auto?: boolean;
  preenchido?: boolean;
  valor?: string;
}
export interface GruposEnv {
  grupos: { nome: string; ajuda?: string; campos: CampoEnv[] }[];
}
type Valores = Record<string, string>;

export function useCamposEnv(destinoPessoal: string) {
  const [campos, setCampos] = useState<GruposEnv>({ grupos: [] });
  const [valores, setValores] = useState<Valores>({});
  const [colado, setColado] = useState('');
  const [msg, avisar] = useMensagem();

  const carregar = useCallback(async () => {
    const r = await chamar<GruposEnv>('env:campos');
    // Só o que a pessoa preenche: campos automáticos (nome da casa, assistente, fuso) vêm do passo Casa.
    const grupos = r.grupos.map((g) => ({ ...g, campos: g.campos.filter((c) => !c.auto) })).filter((g) => g.campos.length);
    setCampos({ grupos });
    setValores(Object.fromEntries(grupos.flatMap((g) => g.campos.map((c) => [c.chave, c.valor || '']))));
    setColado('');
    avisar();
  }, [avisar]);

  // Colou um .env: preenche os campos na hora (o colado vence o que estava digitado) e abre os grupos.
  const colar = async (texto: string) => {
    setColado(texto);
    const { valores: lidos, pessoais, extras } = await chamar<{ valores: Valores; pessoais: string[]; extras: string[] }>('env:ler', texto);
    const todos = campos.grupos.flatMap((g) => g.campos);
    const novos = Object.fromEntries(todos.filter((c) => lidos[c.chave]).map((c) => [c.chave, lidos[c.chave]]));
    const n = Object.keys(novos).length;
    setValores((v) => ({ ...v, ...novos }));
    setCampos((c) => ({ grupos: c.grupos.map((g) => ({ ...g, campos: g.campos.map((x) => ({ ...x, preenchido: x.preenchido || x.chave in novos })) })) }));
    const partes = [
      n && t('{n} campo(s) preenchido(s) acima', { n }),
      pessoais.length && t('Pessoais ({destino}): {lista}', { destino: destinoPessoal, lista: pessoais.join(', ') }),
      extras.length && t('Guardadas como estão: {lista}', { lista: extras.join(', ') }),
    ].filter(Boolean);
    avisar(partes.join('. ') + (partes.length ? '.' : ''), 'ok');
  };
  const mudar = (chave: string, valor: string) => setValores((v) => ({ ...v, [chave]: valor }));
  const limpos = () => Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, v.trim()]));
  return { campos, valores, mudar, limpos, colado, colar, msg, carregar };
}
type Env = ReturnType<typeof useCamposEnv>;

export const CamposEnv = ({ env }: { env: Env }) => (
  <>
    {env.campos.grupos.map((g) => {
      const n = g.campos.filter((c) => c.preenchido).length;
      return (
        <details key={g.nome} className="grupo" open={n > 0}>
          <summary>{g.nome} <small>{n}/{g.campos.length}</small></summary>
          {g.ajuda && <p className="sub">{g.ajuda}</p>}
          <div className="grade">
            {g.campos.map((c) => (
              <label key={c.chave}>{c.rotulo}
                <input data-chave={c.chave} type={c.segredo ? 'password' : 'text'} value={env.valores[c.chave] || ''} placeholder={c.segredo && c.preenchido ? t('preenchido') : ''} autoComplete="off" spellCheck={false} onChange={(e) => env.mudar(c.chave, e.target.value)} />
                {c.ajuda && <small>{c.ajuda}</small>}
              </label>
            ))}
          </div>
        </details>
      );
    })}
  </>
);

export const ColarEnv = ({ env, titulo, placeholder }: { env: Env; titulo: string; placeholder?: string }) => (
  <details className="caixa">
    <summary>{titulo}</summary>
    <textarea rows={6} spellCheck={false} placeholder={placeholder} value={env.colado} onChange={(e) => env.colar(e.target.value)} />
    <Msg m={env.msg} />
  </details>
);
