// Light / dark mode from the old theme script.js. index.html already set
// data-darkmode / data-theme before first paint from the same storage key.
import { createSignal } from 'solid-js';

const KEY = 'openont-theme-dark';

const [dark, setDark] = createSignal(document.documentElement.getAttribute('data-darkmode') === 'true');
export { dark };

export function applyTheme(on: boolean) {
	const html = document.documentElement;
	html.setAttribute('data-darkmode', on ? 'true' : 'false');
	html.setAttribute('data-theme', on ? 'dark' : 'light');
	try {
		localStorage.setItem(KEY, on ? '1' : '0');
	} catch {
		/* ignore */
	}
	setDark(on);
	document.dispatchEvent(new CustomEvent('openont-theme-change', { detail: { dark: on } }));
}

/** Re-apply the saved mode and enable colour transitions after the first paint. */
export function initTheme() {
	applyTheme(dark());
	requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('bw-theme-ready')));
}
