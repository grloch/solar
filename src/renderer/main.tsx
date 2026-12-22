// Telas do Solar: a instalação (passo a passo) e o console da casa.
import './antigos'; // primeiro de tudo: o que falta nos celulares antigos (Android 5)
import './celular'; // primeiro: no celular, a ponte com o Solar vem por HTTP (sem preload)
import { createRoot } from 'react-dom/client';
import App from './App';
import Protecao from './Protecao';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(<Protecao><App /></Protecao>);
