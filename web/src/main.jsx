import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/standard.css';
import './style.css';
import App from './App';
import { native } from './lib/daily';

createRoot(document.getElementById('root')).render(<App />);
if (!native && 'serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js');
