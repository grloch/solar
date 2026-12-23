// Avançado > Avatares: a prévia de cada avatar, com todos os humores do dicionário (docs/HUMORES.md), os momentos, as
// manias, a música e o robô. É aqui que cada animação é vista e aprovada antes de ir para o celular. O palco responde
// ao toque como no celular, e tudo também tem o seu botão.
import { useEffect, useRef, useState } from 'react';
import { Tela, Topo } from '../comum';
import { FANTASIAS, HUMORES, MOMENTOS, fantasiaDaData, type Avatar, type Fantasia, type Humor, type Momento } from './humores';
import { criarOlhos } from './olhos';
import { t } from '../idioma';

const AVATARES: { id: string; nome: string; criar: (cv: HTMLCanvasElement, palco: HTMLElement) => Avatar }[] = [{ id: 'olhos', nome: t('Olhos'), criar: criarOlhos }];
const ZOOMS = [6, 8, 10, 12];
const LARGURA = 64;
const ALTURA = 36;
function Botao({ nome, ligado, fazer }: { nome: string; ligado?: boolean; fazer: () => void }) {
  return <button type="button" className={ligado ? 'ligado' : ''} aria-pressed={ligado} onClick={fazer}>{nome}</button>;
}
const humores = (grupo: string) => (Object.keys(HUMORES) as Humor[]).filter((h) => HUMORES[h].grupo === grupo);

export default function Avatares() {
  const [qual, setQual] = useState(AVATARES[0].id);
  const [avatar, setAvatar] = useState<Avatar | null>(null);
  const [agora, setAgora] = useState<{ atual: Humor; fundo: Humor }>({ atual: 'normal', fundo: 'normal' });
  const [ligados, setLigados] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState(10);
  const [fantasia, setFantasia] = useState<Fantasia | null>(null);
  const palco = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const a = AVATARES.find((x) => x.id === qual)!.criar(tela.current!, palco.current!);
    a.ouvir((atual, fundo) => setAgora({ atual, fundo }));
    setAvatar(a);
    setLigados(Object.fromEntries(Object.entries(a.opcaoPadrao).map(([k, v]) => [`o:${k}`, v])));
    setFantasia(null);
    return () => a.parar();
  }, [qual]);

  const vestir = (f: Fantasia | null) => {
    setFantasia(f);
    avatar?.fantasia(f);
  };
  const daData = fantasiaDaData();
  const alternar = (id: string, fazer: (sim: boolean) => void) => {
    const sim = !ligados[id];
    setLigados((l) => ({ ...l, [id]: sim }));
    fazer(sim);
  };

  return (
    <Tela id="avatares">
      <Topo><h2>{t('Avatares')}</h2></Topo>
      <p className="sub">{t('A prévia de cada avatar, para ver o desenho e o movimento antes de ir para o celular. No palco, como no celular: um toque é carinho, dois rápidos um pulo, arrastar faz o olhar seguir, esfregar dá cócegas e segurar pega no colo.')}</p>
      {AVATARES.length > 1 && (
        <div className="avatares-botoes" role="group" aria-label={t('Avatar')}>
          {AVATARES.map((a) => <Botao key={a.id} nome={a.nome} ligado={a.id === qual} fazer={() => setQual(a.id)} />)}
        </div>
      )}
      <div className="avatares">
        <div>
          <div className="avatares-palco" ref={palco}>
            <canvas ref={tela} aria-label={t('O avatar {nome}', { nome: AVATARES.find((x) => x.id === qual)?.nome })} style={{ width: LARGURA * zoom, height: ALTURA * zoom }} />
          </div>
          <div className="avatares-estado" aria-live="polite">
            <b>{HUMORES[agora.atual].nome}</b>
            {HUMORES[agora.atual].grupo === 'reacao' && <span className="sub">{' '}{t('(volta para {toLowerCase})', { toLowerCase: HUMORES[agora.fundo].nome.toLowerCase() })}</span>}
            <p className="sub">{HUMORES[agora.atual].desc}</p>
          </div>
        </div>
        {avatar && (
          <div className="avatares-lado">
            <section>
              <h3>{t('Humores de fundo')}</h3>
              <div className="avatares-botoes">{humores('fundo').map((h) => <Botao key={h} nome={HUMORES[h].nome} ligado={agora.fundo === h} fazer={() => avatar.fundo(h)} />)}</div>
            </section>
            <section>
              <h3>{t('Reações')}</h3>
              <div className="avatares-botoes">{humores('reacao').map((h) => <Botao key={h} nome={HUMORES[h].nome} ligado={agora.atual === h} fazer={() => avatar.reagir(h)} />)}</div>
            </section>
            <section>
              <h3>{t('Momentos')}</h3>
              <div className="avatares-botoes">{(Object.keys(MOMENTOS) as Momento[]).map((m) => <Botao key={m} nome={MOMENTOS[m]} fazer={() => avatar.momento(m)} />)}</div>
            </section>
            <section>
              <h3>{t('Manias')}</h3>
              <div className="avatares-botoes">{avatar.manias.map((m) => <Botao key={m.id} nome={m.nome} fazer={() => avatar.mania(m.id)} />)}</div>
            </section>
            <section>
              <h3>{t('Situações')}</h3>
              <div className="avatares-botoes">
                <Botao nome={t('Música tocando')} ligado={ligados.musica} fazer={() => alternar('musica', avatar.musica)} />
                <Botao nome={t('Robô limpando')} ligado={ligados.robo} fazer={() => alternar('robo', avatar.robo)} />
                <Botao nome={t('Impressora imprimindo')} ligado={ligados.impressora} fazer={() => alternar('impressora', avatar.impressora)} />
              </div>
            </section>
            <section>
              <h3>{t('Fantasia')}</h3>
              <div className="avatares-botoes">
                <Botao nome={t('Nenhuma')} ligado={!fantasia} fazer={() => vestir(null)} />
                {(Object.keys(FANTASIAS) as Fantasia[]).map((f) => <Botao key={f} nome={FANTASIAS[f]} ligado={fantasia === f} fazer={() => vestir(f)} />)}
              </div>
              <p className="sub">{daData ? t('Pela data de hoje: {v}.', { v: FANTASIAS[daData] }) : t('Pela data de hoje, nenhuma.')}</p>
            </section>
            <section>
              <h3>{t('Ver')}</h3>
              <div className="avatares-botoes">
                {avatar.opcoes.map((o) => <Botao key={o.id} nome={o.nome} ligado={ligados[`o:${o.id}`]} fazer={() => alternar(`o:${o.id}`, (sim) => avatar.opcao(o.id, sim))} />)}
                <Botao nome={t('Câmera lenta')} ligado={ligados.lento} fazer={() => alternar('lento', avatar.lento)} />
                {ZOOMS.map((z) => <Botao key={z} nome={`${z}×`} ligado={zoom === z} fazer={() => setZoom(z)} />)}
              </div>
            </section>
          </div>
        )}
      </div>
    </Tela>
  );
}
