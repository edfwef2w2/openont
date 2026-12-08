// Port of openont/chart-rate.js: upload / download area charts on
// #o-rate-up-canvas and #o-rate-down-canvas, sharing one left pad.
import { t } from '~/i18n';
import { uiFont, fitCanvas, rateAxisTicks, ratePads, themeColor, type Pads } from './common';
import type { ChartState, RatePoint } from './state';

export const RATE_UP_ID = 'o-rate-up-canvas';
export const RATE_DOWN_ID = 'o-rate-down-canvas';

function seriesMax(pts: RatePoint[], key: 'tx' | 'rx'): number {
	let maxV = 1;
	for (const p of pts || []) if (p[key] > maxV) maxV = p[key];
	return maxV * 1.15;
}

function measureCanvasWidth(view: ChartState): number {
	const canvas = view.el<HTMLCanvasElement>(RATE_UP_ID) || view.el<HTMLCanvasElement>(RATE_DOWN_ID);
	if (!canvas) return 640;
	const rect = canvas.getBoundingClientRect();
	let w = Math.max(1, Math.round(rect.width));
	if (w <= 1 && canvas.clientWidth) w = canvas.clientWidth;
	if (w <= 1) w = parseInt(canvas.getAttribute('width') || '', 10) || 640;
	return w;
}

export function sharedRatePads(view: ChartState, pts: RatePoint[]) {
	const w = measureCanvasWidth(view);
	const probe = document.createElement('canvas').getContext('2d');
	const maxTx = seriesMax(pts, 'tx');
	const maxRx = seriesMax(pts, 'rx');
	const padsUp = ratePads(w, probe, rateAxisTicks(maxTx));
	const padsDn = ratePads(w, probe, rateAxisTicks(maxRx));
	const pads: Pads = { L: Math.max(padsUp.L, padsDn.L), R: padsUp.R, T: padsUp.T, B: padsUp.B };
	view.lastRatePads = pads;
	view.geom.rate.shared = { pads };
	return { pads, maxTx, maxRx };
}

export function drawLine(
	view: ChartState,
	id: string,
	pts: RatePoint[],
	key: 'tx' | 'rx',
	color: string,
	label: string,
	pads?: Pads | null,
	maxV?: number
) {
	const canvas = view.el<HTMLCanvasElement>(id);
	const fit = fitCanvas(canvas);
	if (!fit) return;
	const { ctx, w, h } = fit;

	if (!(maxV && maxV > 0)) maxV = seriesMax(pts, key);
	if (!pads) pads = ratePads(w, ctx, rateAxisTicks(maxV));

	const ticks = rateAxisTicks(maxV);
	view.lastRatePads = pads;
	view.lastRateMaxV = maxV;
	view.geom.rate[id] = { pads, maxV };

	const { L: padL, R: padR, T: padT, B: padB } = pads;
	const plotW = w - padL - padR;
	const plotH = h - padT - padB;
	const grid = themeColor('--bw-gray-200', '#dce6f0');
	const muted = themeColor('--bw-gray-500', '#6b7f93');
	const hoverLine = themeColor('--bw-gray-700', '#3a4a5c');
	const top = maxV;

	ctx.strokeStyle = grid;
	ctx.lineWidth = 1;
	ctx.fillStyle = muted;
	ctx.font = '12px ' + uiFont();
	ctx.textAlign = 'right';
	ctx.textBaseline = 'middle';

	for (let g = 0; g < 4; g++) {
		const y = padT + (plotH * g) / 3;
		ctx.beginPath();
		ctx.moveTo(padL, y);
		ctx.lineTo(w - padR, y);
		ctx.stroke();
		ctx.fillText(ticks[g], padL - 4, y);
	}

	if (!pts || pts.length < 2) {
		ctx.fillStyle = muted;
		ctx.textAlign = 'center';
		ctx.fillText(t('Sampling…'), w / 2, h / 2);
		return;
	}

	const t0 = pts[0].t;
	let t1 = pts[pts.length - 1].t;
	if (t1 <= t0) t1 = t0 + 1;

	const ptXY = (p: RatePoint) => ({
		x: padL + ((p.t - t0) / (t1 - t0)) * plotW,
		y: padT + plotH - (p[key] / top) * plotH
	});

	ctx.beginPath();
	pts.forEach((p, i) => {
		const xy = ptXY(p);
		if (i === 0) ctx.moveTo(xy.x, xy.y);
		else ctx.lineTo(xy.x, xy.y);
	});
	const last = ptXY(pts[pts.length - 1]);
	const first = ptXY(pts[0]);
	ctx.lineTo(last.x, padT + plotH);
	ctx.lineTo(first.x, padT + plotH);
	ctx.closePath();
	ctx.save();
	ctx.globalAlpha = 0.14;
	ctx.fillStyle = color;
	ctx.fill();
	ctx.restore();

	ctx.strokeStyle = color;
	ctx.lineWidth = 2;
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';
	ctx.beginPath();
	pts.forEach((p, i) => {
		const xy = ptXY(p);
		if (i === 0) ctx.moveTo(xy.x, xy.y);
		else ctx.lineTo(xy.x, xy.y);
	});
	ctx.stroke();

	const hi = view.hoverIdx;
	if (hi >= 0 && hi < pts.length) {
		const hxy = ptXY(pts[hi]);
		ctx.strokeStyle = hoverLine;
		ctx.globalAlpha = 0.35;
		ctx.lineWidth = 1;
		ctx.setLineDash([4, 3]);
		ctx.beginPath();
		ctx.moveTo(hxy.x, padT);
		ctx.lineTo(hxy.x, padT + plotH);
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.globalAlpha = 1;
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.arc(hxy.x, hxy.y, 4, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = 1.5;
		ctx.stroke();
	}

	ctx.fillStyle = color;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'alphabetic';
	ctx.font = '600 12px ' + uiFont();
	ctx.fillText(label, padL + 4, padT + 12);
}

export function drawRateCharts(view: ChartState) {
	const pts = view.rateWindow || [];
	const shared = sharedRatePads(view, pts);
	const upColor = themeColor('--bw-warn', '#d97706');
	const downColor = themeColor('--bw-blue-500', '#1a7fd4');
	drawLine(view, RATE_UP_ID, pts, 'tx', upColor, t('Upload'), shared.pads, shared.maxTx);
	drawLine(view, RATE_DOWN_ID, pts, 'rx', downColor, t('Download'), shared.pads, shared.maxRx);
}
