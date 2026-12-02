import '@fontsource-variable/figtree';
import '@fontsource-variable/fraunces';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@portfolio/theme/theme.css';
import './admin.css';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@astryxdesign/core/theme';
import {portfolioTheme} from '@portfolio/theme';
import {App} from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Theme theme={portfolioTheme} mode="light">
      <App />
    </Theme>
  </StrictMode>,
);
