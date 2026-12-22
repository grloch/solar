// Meu perfil, Feriados: as cidades cujos feriados entram na agenda, além dos nacionais (e os estaduais vêm junto com
// cada cidade). Uma busca pelo nome (a lista de municípios do IBGE, no Solar) e as escolhidas logo embaixo, cada uma com
// Tirar. Fica com o morador (feriadosCidades, no moradores.json); na agenda, tudo é a agenda Feriados.
import { useEffect, useRef, useState } from 'react';
import { Msg } from '../comum';
import { chamar, limparErro, useMensagem, type Resposta } from '../solar';
import { t } from '../idioma';

interface Cidade { id: string; nome: string; uf: string }
type RespostaCidades = Resposta & { feriadosCidades?: Cidade[]; rede?: boolean };

const guardar = (c: Cidade) => `${c.id}|${c.nome}|${c.uf}`;

export default function MeusFeriados() {
  const [cidades, setCidades] = useState<Cidade[] | null>(null);
  const [rede, setRede] = useState(false);
  const [texto, setTexto] = useState('');
  const [achadas, setAchadas] = useState<Cidade[] | null>(null);
  const [msg, avisar] = useMensagem();
  const vez = useRef(0);

  useEffect(() => void chamar<RespostaCidades>('perfil:preferencias').then((r) => {
    if (!r.ok) return avisar(r.mensagem, 'erro');
    setCidades(r.feriadosCidades || []);
    setRede(Boolean(r.rede));
  }, (e) => avisar(limparErro(e), 'erro')), []);

  // Busca enquanto digita, com um respiro; a resposta de uma busca velha não apaga a da nova.
  useEffect(() => {
    const texto2 = texto.trim();
    if (texto2.length < 2) return setAchadas(null);
    const minha = ++vez.current;
    const espera = setTimeout(() => {
      void chamar<Resposta & { cidades?: Cidade[] }>('feriados:buscar', texto2).then((r) => {
        if (minha !== vez.current) return;
        if (!r.ok) return avisar(r.mensagem, 'erro');
        setAchadas(r.cidades || []);
      }, (e) => avisar(limparErro(e), 'erro'));
    }, 250);
    return () => clearTimeout(espera);
  }, [texto]);

  const salvar = async (nova: Cidade[], aviso: string) => {
    const antes = cidades;
    setCidades(nova);
    const r = await chamar<RespostaCidades>('perfil:preferencias', { feriadosCidades: nova.map(guardar) }).catch((e): RespostaCidades => ({ ok: false, mensagem: limparErro(e) }));
    if (!r.ok) {
      setCidades(antes);
      return avisar(r.mensagem, 'erro');
    }
    setCidades(r.feriadosCidades || []);
    avisar(aviso, 'ok');
  };
  const escolher = (c: Cidade) => {
    setTexto('');
    setAchadas(null);
    if ((cidades || []).some((x) => x.id === c.id)) return avisar(t('{nome} já está na lista.', { nome: c.nome }));
    void salvar([...(cidades || []), c], t('Os feriados de {nome} e de {uf} entram na agenda.', { nome: c.nome, uf: c.uf }));
  };
  const tirar = (c: Cidade) => void salvar((cidades || []).filter((x) => x.id !== c.id), t('{nome} saiu dos feriados.', { nome: c.nome }));

  return (
    <section className="grupo meus-feriados">
      <h3>{t('Feriados')}</h3>
      <p className="apagado">{t('Os nacionais aparecem sempre. Escolha as cidades onde você mora, trabalha ou estuda: os feriados delas e os do estado entram na agenda, todos juntos. Tocar num feriado mostra de onde ele é.')}</p>
      {!cidades ? <p className="apagado">{t('Lendo...')}</p> : !cidades.length ? <p className="apagado">{t('Só os nacionais, por enquanto.')}</p> : (
        <ul className="agendas-lista">
          {cidades.map((c) => (
            <li key={c.id}>
              <div className="agendas-nome"><b>{c.nome}</b><small>{t('{uf} · municipais e estaduais', { uf: c.uf })}</small></div>
              {!rede && <button className="agendas-apagar" onClick={() => tirar(c)} aria-label={t('Tirar {nome} dos feriados', { nome: c.nome })}>{t('Tirar')}</button>}
            </li>
          ))}
        </ul>
      )}
      {!rede && cidades && (
        <div className="feriados-busca">
          <label>
            {t('Adicionar uma cidade')}
            <input type="search" data-campo="feriados-busca" placeholder={t('Nome da cidade (ex.: Campinas, ou Campinas SP)')} autoComplete="off" spellCheck={false} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          {achadas && (
            <ul className="feriados-achadas" aria-label={t('Cidades encontradas')}>
              {!achadas.length && <li className="apagado">{t('Nenhuma cidade com esse nome.')}</li>}
              {achadas.map((c) => (
                <li key={c.id}><button onClick={() => escolher(c)}>{c.nome}<small>{c.uf}</small></button></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Msg m={msg} />
    </section>
  );
}
