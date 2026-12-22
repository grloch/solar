// Câmera do aparelho ao vivo (WebRTC). A conversa com a central passa pelo programa (casa:camera-*), que confere a
// permissão; o vídeo vem direto da central. Fecha ao sair da página ou ao pausar.
import { useEffect, useRef, useState } from 'react';
import { Carregando } from '../comum';
import { chamar, limparErro, ouvir } from '../solar';
import { t } from '../idioma';

interface Evento {
  chave: string;
  tipo: string;
  resposta?: string;
  candidato?: RTCIceCandidateInit;
  mensagem?: string;
}
const PRAZO_MS = 30000;

export default function Camera({ id, nome }: { id: string; nome: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ligada, ligar] = useState(true);
  const [vez, setVez] = useState(0); // "Tentar de novo"
  const [estado, setEstado] = useState<'ligando' | 'aovivo' | 'erro'>('ligando');
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!ligada) return;
    const chave = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const pc = new RTCPeerConnection();
    let acabou = false;
    const falhar = (texto: string) => {
      if (acabou) return;
      acabou = true;
      setErro(texto);
      setEstado('erro');
      pc.close();
      chamar('casa:camera-fechar', chave);
    };
    setEstado('ligando');
    setErro('');
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' }); // sem pedir o áudio, a câmera da Tuya não manda o vídeo (o som fica mudo)
    pc.ontrack = (e) => {
      if (video.current) video.current.srcObject = e.streams[0] || new MediaStream([e.track]);
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) chamar('casa:camera-candidato', chave, e.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') falhar(t('A conexão com a câmera caiu.'));
    };
    const parar = ouvir('casa:camera', (d: unknown) => {
      const ev = d as Evento;
      if (ev.chave !== chave || acabou) return;
      if (ev.tipo === 'answer' && ev.resposta) pc.setRemoteDescription({ type: 'answer', sdp: ev.resposta }).catch((e) => falhar(limparErro(e)));
      else if (ev.tipo === 'candidate' && ev.candidato) pc.addIceCandidate(ev.candidato).catch(() => {});
      else if (ev.tipo === 'error') falhar(ev.mensagem || t('A câmera não respondeu.'));
    });
    const prazo = setTimeout(() => falhar(t('A câmera não respondeu. Veja se o aparelho está ligado e no Wi-Fi.')), PRAZO_MS);
    (async () => {
      const oferta = await pc.createOffer();
      await pc.setLocalDescription(oferta);
      const r = await chamar('casa:camera-abrir', id, chave, oferta.sdp);
      if (!r.ok) falhar(r.mensagem || t('A câmera não respondeu.'));
    })().catch((e) => falhar(limparErro(e)));
    const v = video.current;
    const tocando = () => {
      clearTimeout(prazo);
      if (!acabou) setEstado('aovivo');
    };
    v?.addEventListener('playing', tocando);
    return () => {
      acabou = true;
      clearTimeout(prazo);
      parar();
      v?.removeEventListener('playing', tocando);
      pc.close();
      if (v) v.srcObject = null;
      chamar('casa:camera-fechar', chave);
    };
  }, [id, ligada, vez]);

  return (
    <section id="pet-camera" className="perfil-cartao">
      <div className="aviso-linha">
        <h3>{t('Câmera')}</h3>
        <button data-camera={ligada ? 'pausar' : 'ligar'} onClick={() => ligar(!ligada)}>{ligada ? t('Pausar') : t('Ver ao vivo')}</button>
      </div>
      <div className="camera-quadro">
        <video ref={video} autoPlay muted playsInline aria-label={t('Câmera: {nome}', { nome })} hidden={!ligada || estado !== 'aovivo'} />
        {ligada && estado === 'ligando' && <Carregando />}
        {!ligada && <p className="sub">{t('Câmera pausada.')}</p>}
        {ligada && estado === 'erro' && (
          <div className="camera-erro">
            <p>{erro}</p>
            <button onClick={() => setVez(vez + 1)}>{t('Tentar de novo')}</button>
          </div>
        )}
      </div>
    </section>
  );
}
