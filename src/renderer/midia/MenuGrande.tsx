// O menu do celular: o ☰ abre uma tela cheia de blocos com ícone (como os streamings do Lazer), na ordem que a pessoa
// escolheu no computador (Meu perfil, "Menu do celular"; sem escolha, a ordem padrão). O último bloco, Configurações,
// abre um submenu: o que é do aparelho (o app do Android: recarregar, tela inicial, painel ou meu celular, trocar de
// casa), Meu perfil e Trocar de usuário.
import { useState, type ReactNode } from 'react';
import { Icone, type NomeIcone } from '../comum';
import { PAGINAS } from '../mordomo/paginas';
import { useAcoesDoApp } from './MenuDoApp';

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
  dispositivos: 'lampada',
};

// As páginas do menu do celular na ordem padrão: a Casa, as do mordomo e Dispositivos junto do Computador.
export const PAGINAS_DO_CELULAR: { id: string; nome: string; soAdmin?: boolean }[] = (() => {
  const lista = [{ id: 'casa', nome: 'Casa' }, ...PAGINAS.filter((p) => p.pc || p.celular).map((p) => ({ id: `m:${p.id}`, nome: p.nome, soAdmin: p.soAdmin }))];
  const depois = lista.findIndex((p) => p.id === 'm:computador');
  lista.splice(depois < 0 ? lista.length : depois + 1, 0, { id: 'dispositivos', nome: 'Dispositivos' });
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

export default function MenuGrande({ blocos, fechar, irPerfil, perfilAberto, sair, nome, versao }: {
  blocos: BlocoDoMenu[];
  fechar: () => void;
  irPerfil: () => void;
  perfilAberto: boolean;
  sair: () => void;
  nome: string;
  versao: string;
}) {
  const [config, setConfig] = useState(false);
  const acoes = useAcoesDoApp(fechar);
  if (config)
    return (
      <div className="menu-grande-corpo">
        <div className="menu-grande-topo">
          <button className="link" onClick={() => setConfig(false)}><Icone nome="voltar" /> Menu</button>
          <h3>Configurações</h3>
        </div>
        {acoes.length > 0 && (
          <section>
            <h3>Este aparelho</h3>
            <div className="menu-blocos">{acoes.map((a) => <Bloco key={a.id} b={{ id: a.id, nome: a.nome, icone: a.icone, abrir: a.fazer }} />)}</div>
          </section>
        )}
        <section>
          <h3>{nome}</h3>
          <div className="menu-blocos">
            <Bloco b={{ id: 'perfil', nome: 'Meu perfil', icone: 'pessoa', ativo: perfilAberto, abrir: irPerfil }} />
            <Bloco b={{ id: 'sair', nome: 'Trocar de usuário', icone: 'sair', abrir: sair }} />
          </div>
        </section>
        <small className="menu-grande-versao">{versao}</small>
      </div>
    );
  return (
    <div className="menu-grande-corpo">
      <div className="menu-blocos">
        {blocos.map((b) => <Bloco key={b.id} b={b} />)}
        <Bloco b={{ id: 'configuracoes', nome: 'Configurações', icone: 'ajustes', abrir: () => setConfig(true) }} />
      </div>
    </div>
  );
}
