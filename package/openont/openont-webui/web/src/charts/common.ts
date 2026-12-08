// Port of luci-mod-openont openont/chart-common.js: canvas sizing, axis
// padding, theme colours and the floating .o-chart-tip tooltip.
export { fmtRate, fmtBytes, rateParts, fmtClock } from '~/lib/format';
import { fmtRate } from '~/lib/format';

/** The page's own UI font stack (--font-ui), so canvas text matches the HTML around it. */
export function uiFont(): string {
	const v = getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim();
	return v || 'system-ui, sans-serif';
}

/** A CSS custom property from :root (theme.css --bw-*), or the fallback. */
export function themeColor(name: string, fallback: string): string {
	try {
		const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
		return v || fallback;
	} catch {
		return fallback;
	}
}

export function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v));
}

export type Fit = { ctx: CanvasRenderingContext2D; w: number; h: number; dpr: number };

/** Match the backing store to the CSS box (x devicePixelRatio) and clear it. */
export function fitCanvas(canvas: HTMLCanvasElement | null | undefined): Fit | null {
	if (!canvas) return null;
	const dpr = window.devicePixelRatio || 1;
	const rect = canvas.getBoundingClientRect();
	let cssW = Math.max(1, Math.round(rect.width));
	let cssH = Math.max(1, Math.round(rect.height));
	if (cssW <= 1 && canvas.clientWidth) cssW = canvas.clientWidth;
	if (cssH <= 1 && canvas.clientHeight) cssH = canvas.clientHeight;
	if (cssW <= 1) cssW = parseInt(canvas.getAttribute('width') || '', 10) || 320;
	if (cssH <= 1) cssH = parseInt(canvas.getAttribute('height') || '', 10) || 200;

	const bw = Math.max(1, Math.round(cssW * dpr));
	const bh = Math.max(1, Math.round(cssH * dpr));
	if (canvas.width !== bw || canvas.height !== bh) {
		canvas.width = bw;
		canvas.height = bh;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, cssW, cssH);
	return { ctx, w: cssW, h: cssH, dpr };
}

export type Pads = { L: number; R: number; T: number; B: number };

/** Plot padding; the left pad fits the widest y-axis label when ctx + labels are given. */
export function ratePads(w: number, ctx: CanvasRenderingContext2D | null, tickLabels: string[] | null): Pads {
	const padR = 12;
	const padT = 16;
	const padB = 22;
	const gap = 8;
	const minL = 44;
	const maxL = Math.min(100, Math.max(minL, Math.round(w * 0.32)));
	let padL: number;

	if (ctx && tickLabels && tickLabels.length) {
		ctx.save();
		ctx.font = '12px ' + uiFont();
		let maxW = 0;
		for (const l of tickLabels) {
			const mw = ctx.measureText(String(l)).width;
			if (mw > maxW) maxW = mw;
		}
		ctx.restore();
		padL = Math.ceil(maxW) + gap;
	} else {
		padL = clamp(Math.round(w * 0.12), minL, 72);
	}
	padL = clamp(padL, minL, maxL);
	if (padL + padR + 40 > w) padL = Math.max(minL, w - padR - 40);
	return { L: padL, R: padR, T: padT, B: padB };
}

/** Four y-axis labels, top (max) to bottom (0). */
export function rateAxisTicks(maxV: number): string[] {
	const labels: string[] = [];
	for (let g = 0; g < 4; g++) labels.push(fmtRate(maxV * (1 - g / 3)));
	return labels;
}

/** Tooltips live on <body> so card overflow never clips them. */
export function ensureTipHost<T extends HTMLElement | null | undefined>(tip: T): T {
	if (!tip || !document.body) return tip;
	if (tip.parentNode !== document.body) document.body.appendChild(tip);
	return tip;
}

export function placeChartTip(tip: HTMLElement | null | undefined, clientX: number, clientY: number) {
	if (!tip) return;
	ensureTipHost(tip);
	const pad = 8;
	const gap = 12;
	tip.style.display = 'block';
	tip.style.position = 'fixed';
	tip.style.zIndex = '10050';
	const tw = tip.offsetWidth || 120;
	const th = tip.offsetHeight || 32;
	const vw = window.innerWidth || document.documentElement.clientWidth || 800;
	const vh = window.innerHeight || document.documentElement.clientHeight || 600;
	let left = clientX + gap;
	let top = clientY + gap;
	if (left + tw > vw - pad) left = clientX - tw - gap;
	if (top + th > vh - pad) top = clientY - th - gap;
	if (left < pad) left = pad;
	if (top < pad) top = pad;
	tip.style.left = Math.round(left) + 'px';
	tip.style.top = Math.round(top) + 'px';
}

export function hideTip(tip: HTMLElement | null | undefined) {
	if (tip) tip.style.display = 'none';
}
