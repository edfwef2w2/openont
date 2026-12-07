// Port of openont/chart-hover.js: pointer hit-testing for the donut and the
// rate charts, the dashed hover guide, and the .o-chart-tip tooltips.
import { t } from '~/i18n';
import { ensureTipHost, fmtBytes, fmtClock, fmtRate, hideTip, placeChartTip, ratePads, type Pads } from './common';
import { drawRateCharts, RATE_DOWN_ID, RATE_UP_ID } from './rate';
import type { ChartState, PieSlice, RatePoint } from './state';

const PIE_ID = 'o-pie-canvas';
const TIP_IDS = ['o-pie-tip', 'o-rate-tip-up', 'o-rate-tip-down'];

/** Move the page's .o-chart-tip elements to <body> (kept in view.movedTips for cleanup). */
export function moveTipsToBody(view: ChartState) {
	let tips: HTMLElement[] = view.root ? Array.from(view.root.querySelectorAll<HTMLElement>('.o-chart-tip')) : [];
	if (!tips.length) tips = TIP_IDS.map((id) => document.getElementById(id)).filter((x): x is HTMLElement => !!x);
	for (const el of tips) {
		ensureTipHost(el);
		if (!view.movedTips.includes(el)) view.movedTips.push(el);
	}
}

function localXY(canvas: HTMLElement, clientX: number, clientY: number) {
	const rect = canvas.getBoundingClientRect();
	return { x: clientX - rect.left, y: clientY - rect.top, rect };
}

export function hitPie(view: ChartState, clientX: number, clientY: number): PieSlice | null {
	const canvas = view.el(PIE_ID);
	if (!canvas) return null;
	const loc = localXY(canvas, clientX, clientY);
	const twoPi = Math.PI * 2;
	for (const s of view.pieSlices) {
		const dx = loc.x - s.cx;
		const dy = loc.y - s.cy;
		const dist = Math.sqrt(dx * dx + dy * dy);
		if (dist > s.r || dist < (s.rInner || 0)) continue;
		let ang = Math.atan2(dy, dx);
		while (ang < s.a0) ang += twoPi;
		while (ang >= s.a0 + twoPi) ang -= twoPi;
		if (ang <= s.a1 + 1e-9) return s;
	}
	return null;
}

function sharedPads(view: ChartState, width: number): Pads {
	if (view.geom.rate.shared?.pads) return view.geom.rate.shared.pads;
	if (view.lastRatePads) return view.lastRatePads;
	return ratePads(width || 640, null, null);
}

export function hitRate(view: ChartState, canvas: HTMLElement, clientX: number, clientY: number): { idx: number; pt: RatePoint } | null {
	const pts = view.rateWindow;
	if (!canvas || pts.length < 1) return null;
	const loc = localXY(canvas, clientX, clientY);
	const pads = sharedPads(view, loc.rect.width);
	const plotW = Math.max(1, loc.rect.width - pads.L - pads.R);
	const ratio = Math.min(1, Math.max(0, (loc.x - pads.L) / plotW));
	const t0 = pts[0].t;
	let t1 = pts[pts.length - 1].t;
	if (t1 <= t0) t1 = t0 + 1;
	const tt = t0 + ratio * (t1 - t0);
	let best = 0;
	let bestD = Infinity;
	pts.forEach((p, i) => {
		const d = Math.abs(p.t - tt);
		if (d < bestD) {
			bestD = d;
			best = i;
		}
	});
	return { idx: best, pt: pts[best] };
}

type XY = { clientX: number; clientY: number };

function showPieTip(view: ChartState, ev: XY, slice: PieSlice) {
	const tip = view.el('o-pie-tip');
	if (!tip) return;
	tip.textContent = slice.label + '：' + fmtBytes(slice.value);
	placeChartTip(tip, ev.clientX, ev.clientY);
}

function showRateTip(view: ChartState, ev: XY, pt: RatePoint) {
	const tipUp = view.el('o-rate-tip-up');
	if (!tipUp) return;
	tipUp.textContent =
		fmtClock(pt.t) + '  ' + t('Upload') + '：' + fmtRate(pt.tx) + '  ' + t('Download') + '：' + fmtRate(pt.rx);
	placeChartTip(tipUp, ev.clientX, ev.clientY);
	hideTip(view.el('o-rate-tip-down'));
}

function hideAllTips(view: ChartState) {
	for (const id of TIP_IDS) hideTip(view.el(id));
}

function onPointerMove(view: ChartState, ev: XY & { target: EventTarget | null }) {
	const target = ev.target as HTMLElement | null;
	if (!target || !target.id) return;

	if (target.id === PIE_ID) {
		view.pointer = { kind: 'pie', clientX: ev.clientX, clientY: ev.clientY };
		const s = hitPie(view, ev.clientX, ev.clientY);
		if (!s) {
			hideTip(view.el('o-pie-tip'));
			return;
		}
		showPieTip(view, ev, s);
		return;
	}

	if (target.id === RATE_UP_ID || target.id === RATE_DOWN_ID) {
		view.pointer = { kind: 'rate', canvasId: target.id, clientX: ev.clientX, clientY: ev.clientY };
		const hit = hitRate(view, target, ev.clientX, ev.clientY);
		if (!hit) {
			hideAllTips(view);
			return;
		}
		if (view.hoverIdx !== hit.idx) {
			view.hoverIdx = hit.idx;
			drawRateCharts(view);
		}
		showRateTip(view, ev, hit.pt);
	}
}

function onPointerLeave(view: ChartState, ev: PointerEvent) {
	const target = ev.target as HTMLElement | null;
	if (!target || !target.id) return;
	if (target.id === PIE_ID || target.id === RATE_UP_ID || target.id === RATE_DOWN_ID) {
		view.pointer = null;
		view.hoverIdx = -1;
		if (target.id !== PIE_ID) drawRateCharts(view);
		hideAllTips(view);
	}
}

/**
 * Wire hover on the `.o-charts-strip` inside view.root (or root itself).
 * Returns a teardown that removes listeners and the tooltips moved to <body>.
 */
export function bindChartHover(view: ChartState): () => void {
	moveTipsToBody(view);
	view.hoverIdx = -1;
	view.pointer = null;

	const root = view.root;
	const strip = root ? root.querySelector<HTMLElement>('.o-charts-strip') || root : null;
	if (!strip) return () => undefined;

	const move = (ev: PointerEvent) => onPointerMove(view, ev);
	const leaveStrip = (ev: PointerEvent) => {
		if (ev.target === strip) {
			view.pointer = null;
			view.hoverIdx = -1;
			drawRateCharts(view);
			hideAllTips(view);
		}
	};
	const leaveCanvas = (ev: PointerEvent) => onPointerLeave(view, ev);
	strip.addEventListener('pointermove', move);
	strip.addEventListener('pointerleave', leaveStrip);

	const canvases = new Set<HTMLElement>();
	const attach = () => {
		for (const id of [PIE_ID, RATE_UP_ID, RATE_DOWN_ID]) {
			const c = view.el(id);
			if (!c || canvases.has(c)) continue;
			canvases.add(c);
			c.addEventListener('pointerleave', leaveCanvas);
		}
		moveTipsToBody(view);
	};
	attach();
	const raf = requestAnimationFrame(attach);

	return () => {
		cancelAnimationFrame(raf);
		strip.removeEventListener('pointermove', move);
		strip.removeEventListener('pointerleave', leaveStrip);
		for (const c of canvases) c.removeEventListener('pointerleave', leaveCanvas);
		for (const tip of view.movedTips) tip.remove();
		view.movedTips = [];
	};
}

/** Re-run hover at the last pointer position after a repaint. */
export function resyncHover(view: ChartState) {
	const p = view.pointer;
	if (!p || view.painting) return;
	const id = p.kind === 'pie' ? PIE_ID : p.canvasId;
	const target = view.el(id);
	if (target) onPointerMove(view, { clientX: p.clientX, clientY: p.clientY, target });
}
