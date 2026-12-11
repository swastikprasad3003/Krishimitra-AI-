import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import DevCodeEditor from './components/DevCodeEditor';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root container #root was not found in index.html');

createRoot(container).render(
  <StrictMode>
    <App />
    {import.meta.env.DEV && <DevCodeEditor />}
  </StrictMode>,
);
