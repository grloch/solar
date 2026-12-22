// O menu do celular: o ☰ abre uma tela cheia de blocos com ícone (como os streamings do Lazer), na ordem que a pessoa
// escolheu no computador (Meu perfil, "Menu do celular"; sem escolha, a ordem padrão). O último bloco, Configurações,
// abre um submenu: o que é do aparelho (o app do Android: recarregar, tela inicial, painel ou meu celular, trocar de
// casa; no painel da casa, os tempos do protetor e da noite) e Trocar de usuário. Meu perfil é só do computador.
import { useState, type ReactNode } from 'react';
import { Dialogo, Icone, type NomeIcone } from '../comum';
import { AJUSTE_PADRAO, ehPainel, gravarAjusteDaParede, lerAjusteDaParede, type AjusteDaParede } from './Parede';
import { PAGINAS } from '../mordomo/paginas';
import { useAcoesDoApp } from './MenuDoApp';
import { t } from '../idioma';

export interface BlocoDoMenu {
  id: string;
  nome: string;
  icone: NomeIcone | ReactNode;
  ativo?: boolean;
  abrir: () => void;
}

// Os ícones das páginas (o id da aba): as que não estão aqui ficam com o círculo.
export const ICONE_DA_PAGINA: Record<string, NomeIcone> = {
  casa: 'casa',
  'm:hoje': 'feito',
  'm:agenda': 'agenda',
  'm:tempo': 'sol',
  'm:compras': 'carrinho',
  'm:series': 'filme',
  'm:historico': 'historico',
  'm:impressora': 'impressora',
  'm:robo': 'robo',
  'm:computador': 'notebook',
  'm:bluetooth': 'bluetooth',
  'm:avatar': 'olhos',
  dispositivos: 'lampada',
};

// As páginas do menu do celular na ordem padrão: a Casa, as do mordomo e Dispositivos junto do Computador.
export const PAGINAS_DO_CELULAR: { id: string; nome: string; soAdmin?: boolean }[] = (() => {
  const lista = [{ id: 'casa', nome: t('Casa') }, ...PAGINAS.filter((p) => p.pc || p.celular).map((p) => ({ id: `m:${p.id}`, nome: p.nome, soAdmin: p.soAdmin }))];
  const depois = lista.findIndex((p) => p.id === 'm:computador');
  lista.splice(depois < 0 ? lista.length : depois + 1, 0, { id: 'dispositivos', nome: t('Dispositivos') });
  return lista;
})();

// A ordem da pessoa primeiro; o que ela não escolheu (página nova) segue na ordem padrão.
export function emOrdem<T extends { id: string }>(itens: T[], escolhida: string[]): T[] {
  const lugar = (id: string) => {
    const i = escolhida.indexOf(id);
    return i < 0 ? escolhida.length + PAGINAS_DO_CELULAR.findIndex((p) => p.id === id) : i;
  };
  return [...itens].sort((a, b) => lugar(a.id) - lugar(b.id));
}

function Bloco({ b }: { b: BlocoDoMenu }) {
  return (
    <button className={`menu-bloco ${b.ativo ? 'ativo' : ''}`} aria-current={b.ativo ? 'page' : undefined} onClick={b.abrir}>
      {typeof b.icone === 'string' ? <Icone nome={b.icone as NomeIcone} /> : b.icone}
      <span>{b.nome}</span>
    </button>
  );
}

const MINUTOS = [2, 5, 10, 15, 30, 60];
const HORAS = Array.from({ length: 24 }, (_, h) => h);
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

// Os tempos do painel na parede: depois de quantos minutos sem toque vem o protetor, e de que hora a que hora é noite.
function ProtetorENoite({ fechar }: { fechar: () => void }) {
  const [a, setA] = useState<AjusteDaParede>(lerAjusteDaParede);
  const mudar = (parte: Partial<AjusteDaParede>) => {
    const novo = { ...a, ...parte };
    setA(novo);
    gravarAjusteDaParede(novo);
  };
  return (
    <Dialogo id="protetor-e-noite" titulo={t('Protetor e noite')} fechar={fechar}>
      <div className="parede-ajuste">
        <label>
          {t('Protetor de tela')}
          <select value={a.protetorMin ?? 'nunca'} onChange={(e) => mudar({ protetorMin: e.target.value === 'nunca' ? null : Number(e.target.value) })}>
            {MINUTOS.map((m) => <option key={m} value={m}>{t('Depois de {m} min sem toque', { m })}</option>)}
            <option value="nunca">{t('Nunca')}</option>
          </select>
        </label>
        <label>
          {t('Modo noturno (só o relógio, bem apagado)')}
          <select value={a.noiteDe ?? 'nunca'} onChange={(e) => mudar({ noiteDe: e.target.value === 'nunca' ? null : Number(e.target.value) })}>
            {HORAS.map((h) => <option key={h} value={h}>{t('Das {hh}', { hh: hh(h) })}</option>)}
            <option value="nunca">{t('Desligado')}</option>
          </select>
          {a.noiteDe !== null && (
            <select aria-label={t('Até que horas')} value={a.noiteAte} onChange={(e) => mudar({ noiteAte: Number(e.target.value) })}>
              {HORAS.map((h) => <option key={h} value={h}>{t('Até as {hh}', { hh: hh(h) })}</option>)}
            </select>
          )}
        </label>
        <p className="sub">{t('Vale só para este aparelho. Um toque sempre acorda o painel.')}</p>
        <div className="acoes esquerda"><button onClick={() => (setA(AJUSTE_PADRAO), gravarAjusteDaParede(AJUSTE_PADRAO))}>{t('Voltar ao padrão (10 min, 23:00 às 07:00)')}</button></div>
      </div>
    </Dialogo>
  );
}

export default function MenuGrande({ blocos, fechar, sair, nome, versao }: {
  blocos: BlocoDoMenu[];
  fechar: () => void;
  sair: () => void;
  nome: string;
  versao: string;
}) {
  const [config, setConfig] = useState(false);
  const [tempos, setTempos] = useState(false);
  const acoes = useAcoesDoApp(fechar);
  if (config)
    return (
      <div className="menu-grande-corpo">
        <div className="menu-grande-topo">
          <button className="link" onClick={() => setConfig(false)}><Icone nome="voltar" />{' '}{t('Menu')}</button>
          <h3>{t('Configurações')}</h3>
        </div>
        {acoes.length > 0 && (
          <section>
            <h3>{t('Este aparelho')}</h3>
            <div className="menu-blocos">
              {acoes.map((a) => <Bloco key={a.id} b={{ id: a.id, nome: a.nome, icone: a.icone, abrir: a.fazer }} />)}
              {ehPainel() && <Bloco b={{ id: 'protetor-e-noite', nome: t('Protetor e noite'), icone: 'lua', abrir: () => setTempos(true) }} />}
            </div>
            {tempos && <ProtetorENoite fechar={() => setTempos(false)} />}
          </section>
        )}
        <section>
          <h3>{nome}</h3>
          <div className="menu-blocos">
            <Bloco b={{ id: 'sair', nome: t('Trocar de usuário'), icone: 'sair', abrir: sair }} />
          </div>
        </section>
        <small className="menu-grande-versao">{versao}</small>
      </div>
    );
  return (
    <div className="menu-grande-corpo">
      <div className="menu-blocos">
        {blocos.map((b) => <Bloco key={b.id} b={b} />)}
        <Bloco b={{ id: 'configuracoes', nome: t('Configurações'), icone: 'ajustes', abrir: () => setConfig(true) }} />
      </div>
    </div>
  );
}
