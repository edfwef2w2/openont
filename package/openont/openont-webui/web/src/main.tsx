import '~/theme/index.css';
import { render } from 'solid-js/web';
import { App } from './App';
import { lang } from './i18n';
import { initAuth } from './shell/auth';
import { initLayoutShell } from './shell/layout';
import { initTheme } from './shell/theme';
import { initTooltips } from './ui/tooltip';

document.documentElement.lang = lang();
initTheme();
initLayoutShell();
initTooltips();
initAuth();

render(() => <App />, document.getElementById('app')!);
