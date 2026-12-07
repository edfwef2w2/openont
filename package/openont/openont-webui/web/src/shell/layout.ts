// Layout mode from the old theme script.js: window width / screen width
//   wide2x : ratio > 2/3
//   normal : ratio > 1/3
//   narrow : ratio <= 1/3  -> sidebar collapses to a top bar (is-layout-narrow)
// Kept on <html data-layout-mode> + is-layout-* classes; a change dispatches
// the `openont-layout-mode` event ({ mode, prev }) that the charts listen to.
import { createSignal } from 'solid-js';

export type LayoutMode = 'wide2x' | 'normal' | 'narrow';

const [layoutMode, setLayoutMode] = createSignal<LayoutMode>(
	(document.documentElement.getAttribute('data-layout-mode') as LayoutMode | null) ?? 'normal'
);
export { layoutMode };

export function detectLayoutMode(): LayoutMode {
	let screenW = 1920;
	try {
		if (window.screen) screenW = window.screen.availWidth || window.screen.width || screenW;
	} catch {
		/* ignore */
	}
	if (!screenW || screenW < 1) screenW = 1920;
	let winW = window.innerWidth || document.documentElement.clientWidth || screenW;
	if (winW < 1) winW = screenW;
	if (winW <= 768) return 'narrow';
	const ratio = winW / screenW;
	if (ratio > 2 / 3 && winW >= 1100) return 'wide2x';
	if (ratio > 1 / 3) return 'normal';
	return 'narrow';
}

export function applyLayoutShell(): LayoutMode {
	const mode = detectLayoutMode();
	const html = document.documentElement;
	const prev = html.getAttribute('data-layout-mode');
	html.setAttribute('data-layout-mode', mode);
	html.classList.toggle('is-layout-narrow', mode === 'narrow');
	html.classList.toggle('is-layout-wide2x', mode === 'wide2x');
	html.classList.toggle('is-layout-normal', mode === 'normal');
	setLayoutMode(mode);
	if (prev !== mode) document.dispatchEvent(new CustomEvent('openont-layout-mode', { detail: { mode, prev } }));
	return mode;
}

let bound = false;

/** Apply now and follow window resizes (80 ms debounce, as script.js). */
export function initLayoutShell() {
	applyLayoutShell();
	if (bound) return;
	bound = true;
	let timer: number | undefined;
	window.addEventListener('resize', () => {
		window.clearTimeout(timer);
		timer = window.setTimeout(applyLayoutShell, 80);
	});
}
