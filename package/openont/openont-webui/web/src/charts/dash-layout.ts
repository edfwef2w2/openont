// Port of openont/dash-layout.js: overview dashboard unit width
// (--o-dash-unit), span packing of .o-col[data-span], chart box heights,
// and the debounced repaint on resize.
import { clamp } from './common';
import { detectLayoutMode, type LayoutMode } from '~/shell/layout';

export function directChartBoxes(card: Element | null): HTMLElement[] {
	if (!card) return [];
	return Array.from(card.children).filter((el): el is HTMLElement => el.classList.contains('o-chart-box'));
}

export type DashUnit = {
	U: number;
	avail: number;
	mode: LayoutMode;
	packCapacity: number;
	winW: number;
	screenW: number;
	ratio: number;
};

export function updateDashUnit(root: HTMLElement | null): DashUnit | null {
	if (!root) return null;

	const BASE = 1100;
	let screenW = 1920;
	try {
		if (window.screen) screenW = window.screen.availWidth || window.screen.width || screenW;
	} catch {
		/* ignore */
	}
	if (!screenW || screenW < 1) screenW = 1920;

	let winW = window.innerWidth || document.documentElement.clientWidth || screenW;
	if (winW < 1) winW = screenW;
	const ratio = winW / screenW;

	let mode = document.documentElement.getAttribute('data-layout-mode') as LayoutMode | null;
	if (mode !== 'narrow' && mode !== 'normal' && mode !== 'wide2x') mode = detectLayoutMode();

	let avail = 0;
	const main = document.getElementById('maincontent');
	if (main && main.clientWidth > 0) avail = main.clientWidth;
	else if (root.parentElement && root.parentElement.clientWidth > 0) avail = root.parentElement.clientWidth;
	else avail = winW;

	if (main) {
		const mcs = getComputedStyle(main);
		const pl = parseFloat(mcs.paddingLeft) || 0;
		const pr = parseFloat(mcs.paddingRight) || 0;
		if (pl + pr > 0 && avail > pl + pr) avail = avail - pl - pr;
	}
	if (avail < 1) avail = winW;

	let U: number;
	if (mode === 'narrow') U = Math.max(1, avail);
	else if (mode === 'wide2x') U = Math.min(avail, BASE * 2);
	else U = Math.min(avail, BASE);

	const packCapacity = mode === 'wide2x' ? 2 : 1;

	root.style.maxWidth = U + 'px';
	root.style.setProperty('--o-dash-unit', U + 'px');
	root.style.setProperty('--o-pack-capacity', String(packCapacity));
	root.classList.toggle('is-narrow', mode === 'narrow');
	root.classList.toggle('is-wide2x', mode === 'wide2x');
	root.setAttribute('data-dash-mode', mode);
	root.setAttribute('data-pack-capacity', String(packCapacity));
	root.setAttribute('data-win-ratio', (Math.round(ratio * 1000) / 1000).toFixed(3));

	applySpanLayout(root, mode, packCapacity);

	return { U, avail, mode, packCapacity, winW, screenW, ratio };
}

export function applySpanLayout(root: HTMLElement | null, mode: LayoutMode, packCapacity: number) {
	if (!root) return;
	const cols = root.querySelectorAll<HTMLElement>('.o-dash > .o-col[data-span]');

	if (mode === 'narrow') {
		cols.forEach((c) => {
			c.style.flex = '0 0 100%';
			c.style.width = '100%';
			c.style.maxWidth = '100%';
			c.style.minWidth = '0';
		});
		return;
	}

	const cap = packCapacity > 0 ? packCapacity : 1;
	cols.forEach((col) => {
		let span = parseFloat(col.getAttribute('data-span') || '');
		if (!(span > 0)) span = 1;
		const isStrip = col.classList.contains('o-charts-strip');
		const pct = isStrip ? 100 : (span / cap) * 100;
		const grow = isStrip ? 0 : span >= 1 ? 1 : 0;
		col.style.flex = (grow ? '1' : '0') + ' 0 ' + pct + '%';
		col.style.width = pct + '%';
		col.style.maxWidth = grow ? '100%' : pct + '%';
		col.style.minWidth = '0';
	});
}

/** Equalise chart box heights across the cards of .o-charts-pair (pie vs. stacked rate boxes). */
export function layoutChartBoxes(root: HTMLElement | null) {
	if (!root) return;

	const MIN_PIE = 200;
	const MAX_PIE = 340;
	const MIN_SM = 100;
	const MAX_SM = 180;
	const GAP = 8;

	const setH = (el: HTMLElement, px: number) => {
		const next = px + 'px';
		if (el.style.height !== next) el.style.height = next;
	};

	const pair = root.querySelector('.o-charts-pair');
	const cards = pair ? pair.querySelectorAll('.o-card') : root.querySelectorAll('.o-dash .o-card');
	const groups: { boxes: HTMLElement[]; n: number; contentW: number }[] = [];

	cards.forEach((card) => {
		const boxes = directChartBoxes(card);
		if (!boxes.length) return;
		const cs = getComputedStyle(card);
		const pl = parseFloat(cs.paddingLeft) || 0;
		const pr = parseFloat(cs.paddingRight) || 0;
		let contentW = Math.max(1, card.clientWidth - pl - pr);
		if (boxes[0].clientWidth > 1) contentW = boxes[0].clientWidth;
		groups.push({ boxes, n: boxes.length, contentW });
	});

	if (!groups.length) return;

	let targetBody = 0;
	for (const g of groups) {
		let body: number;
		if (g.n === 1) body = clamp(Math.round(g.contentW * 0.9), MIN_PIE, MAX_PIE);
		else body = clamp(Math.round(g.contentW * 0.24), MIN_SM, MAX_SM) * g.n + GAP * (g.n - 1);
		if (body > targetBody) targetBody = body;
	}

	for (const g of groups) {
		if (g.n === 1) setH(g.boxes[0], targetBody);
		else {
			const hEach = Math.max(MIN_SM, Math.floor((targetBody - GAP * (g.n - 1)) / g.n));
			for (const b of g.boxes) setH(b, hEach);
		}
	}
}

/**
 * Repaint (80 ms debounced) on window resize, on a root ResizeObserver, on
 * `openont-layout-mode` and on `openont-theme-change`. Returns a teardown.
 * `isPainting` stops a repaint triggered by the paint itself.
 */
export function bindChartResize(root: HTMLElement | null, paint: () => void, isPainting: () => boolean = () => false): () => void {
	let timer: number | undefined;
	const schedule = () => {
		if (isPainting()) return;
		window.clearTimeout(timer);
		timer = window.setTimeout(paint, 80);
	};
	const nextFrames = () => requestAnimationFrame(() => requestAnimationFrame(paint));

	window.addEventListener('resize', schedule);
	document.addEventListener('openont-layout-mode', nextFrames);
	document.addEventListener('openont-theme-change', nextFrames);

	let ro: ResizeObserver | null = null;
	const raf = requestAnimationFrame(() => {
		if (typeof ResizeObserver === 'undefined' || !root) return;
		ro = new ResizeObserver(schedule);
		ro.observe(root);
	});

	return () => {
		window.clearTimeout(timer);
		cancelAnimationFrame(raf);
		ro?.disconnect();
		window.removeEventListener('resize', schedule);
		document.removeEventListener('openont-layout-mode', nextFrames);
		document.removeEventListener('openont-theme-change', nextFrames);
	};
}
