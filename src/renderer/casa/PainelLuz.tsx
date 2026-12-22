// Brilho e cor de uma luz (o que no mordomo abria ao segurar o bloco).
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { Dialogo, Msg } from '../comum';
import { chamar, useMensagem } from '../solar';
import { ligado } from './aparelhos';
import { ESPERA_MS, useCasa } from './loja';
import { t } from '../idioma';

export const CORES: [string, number, number][] = [[t('Vermelho'), 0, 90], [t('Laranja'), 30, 90], [t('Amarelo'), 52, 90], [t('Verde'), 120, 80], [t('Ciano'), 185, 80], [t('Azul'), 230, 85], [t('Roxo'), 275, 80], [t('Rosa'), 320, 70]];

// Só manda ao soltar (ou ao parar de usar as setas): as marcas não aguentam um comando por passo. O onChange do
// React vem a cada passo; o "change" do navegador, só ao soltar.
export function Deslizante({ soltar, ...resto }: { soltar: (v: number) => void } & InputHTMLAttributes<HTMLInputElement>) {
  const ref = useRef<HTMLInputElement>(null);
  const atual = useRef(soltar);
  atual.current = soltar;
  useEffect(() => {
    const el = ref.current!;
    const h = () => atual.current(Number(el.value));
    el.addEventListener('change', h);
    return () => el.removeEventListener('change', h);
  }, []);
  return <input ref={ref} type="range" {...resto} />;
}

// Tons de branco (o processo principal escolhe kelvin ou um branco de cor para cada luz). A amostra é só para ver.
export const TONS: [string, string, string][] = [['quente', t('Quente'), '#ffc98a'], ['neutro', t('Neutro'), '#fff1dc'], ['frio', t('Frio'), '#dbe8ff']];
export function Tons({ ajustar }: { ajustar: (tom: string) => void }) {
  return <div className="tons">{TONS.map(([id, nome, amostra]) => <button key={id} data-tom={id} onClick={() => ajustar(id)}><span className="amostra" style={{ background: amostra }} aria-hidden="true" />{nome}</button>)}</div>;
}
export function Cores({ ajustar }: { ajustar: (cor: [number, number]) => void }) {
  return <div className="cores">{CORES.map(([nome, h, s]) => <button key={nome} title={nome} aria-label={nome} style={{ background: `hsl(${h}, ${s}%, 55%)` }} onClick={() => ajustar([h, s])} />)}</div>;
}

export default function PainelLuz({ id, fechar }: { id: string; fechar: () => void }) {
  const casa = useCasa();
  const i = casa.visto(casa.itens.get(id)!);
  const on = ligado(i);
  const { luz } = i;
  const [msg, avisar] = useMensagem();
  const lidos = { brilho: luz?.brilho || 100, temp: luz?.valorTemp || Math.round(((luz?.min || 0) + (luz?.max || 0)) / 2) };
  const [valores, setValores] = useState(lidos);
  const mexida = useRef(0); // enquanto a pessoa mexe (e a lâmpada não confirma), os controles não voltam ao valor antigo
  const envio = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (luz && Date.now() >= mexida.current) setValores(lidos);
  }, [lidos.brilho, lidos.temp]);
  useEffect(() => () => clearTimeout(envio.current), []);

  const ajustar = async (ajuste: object) => {
    mexida.current = Date.now() + ESPERA_MS;
    avisar();
    const r = await chamar('casa:luz', id, ajuste);
    if (r.ok) return;
    mexida.current = 0;
    setValores(lidos);
    avisar(r.mensagem, 'erro');
  };
  const campo = (k: 'brilho' | 'temp') => ({
    value: valores[k],
    onChange: (e: { target: HTMLInputElement }) => {
      mexida.current = Date.now() + ESPERA_MS;
      setValores({ ...valores, [k]: Number(e.target.value) });
    },
    soltar: (v: number) => {
      clearTimeout(envio.current);
      envio.current = setTimeout(() => ajustar({ [k]: v }), 300);
    },
  });

  return (
    <Dialogo id="luz-painel" titulo={i.nome} fechar={fechar}>
      <button id="luz-ligar" className={on ? '' : 'primario'} onClick={() => casa.comandar(id)}>{on ? t('Desligar') : t('Ligar')}</button>
      <div id="luz-controles">
        {luz?.regula && <label>{t('Brilho')}{' '}<b>{valores.brilho}%</b><Deslizante min={1} max={100} {...campo('brilho')} /></label>}
        {(luz?.temp || luz?.cor) && <div><span>{t('Tons de branco')}</span><Tons ajustar={(tom) => ajustar({ tom })} /></div>}
        {luz?.temp && <label>{t('Tom de branco')}{' '}<b>{valores.temp} K</b><Deslizante className="temp" min={luz.min} max={luz.max} step={100} {...campo('temp')} /><small className="pontas"><span>{t('Quente')}</span><span>{t('Frio')}</span></small></label>}
        {luz?.cor && <div><span>{t('Cor')}</span><Cores ajustar={(cor) => ajustar({ cor })} /></div>}
      </div>
      <Msg m={msg} />
    </Dialogo>
  );
}
