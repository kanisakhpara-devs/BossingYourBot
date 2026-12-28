import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { glideWheel } from './glide';
import { RobotsPage } from './RobotsPage';
import { useRoute } from './route';
import { loadSettings } from './settings';
import { applyTheme } from './theme/themes';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';

applyTheme(loadSettings().theme); // before the first paint
glideWheel();

function Pages() {
  const route = useRoute();
  return route.page === 'robots' ? <RobotsPage id={route.id} /> : <App />;
}

const root = document.getElementById('root');
if (!root) throw new Error('#root missing from index.html');
createRoot(root).render(
  <StrictMode>
    <Pages />
  </StrictMode>,
);
