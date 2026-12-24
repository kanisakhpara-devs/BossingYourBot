import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, defaultTheme } from './theme/themes';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';

applyTheme(defaultTheme);

const root = document.getElementById('root');
if (!root) throw new Error('#root missing from index.html');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
