// Port of openont/chart-pie.js: app-traffic donut with legend on #o-pie-canvas.
import { t } from '~/i18n';
import { uiFont, fitCanvas, fmtBytes, themeColor } from './common';
import { bucketColors, bucketOrder } from './buckets';
import type { ChartState } from './state';

/** Translated label for a DPI bucket name. */
export function appLabel(key: string): string {
	const map: Record<string, string> = {
		http: t('HTTP'),
		video: t('Streaming video'),
		game: t('Online games'),
		download: t('Downloads'),
		file: t('File transfer'),
		im: t('Messaging'),
		common: t('Common protocols'),
		other_app: t('Other apps'),
		speedtest: t('Speed test'),
		unknown: t('Unknown apps')
	};
	return map[key] || key;
}

export function drawPie(view: ChartState, apps: Record<string, number> | null | undefined) {
	const canvas = view.el<HTMLCanvasElement>('o-pie-canvas');
	const fit = fitCanvas(canvas);
	if (!fit) return;
	const { ctx, w, h } = fit;
	view.pieSlices = [];
	view.lastApps = apps || {};

	const muted = themeColor('--bw-gray-500', '#6b7f93');
	const text = themeColor('--bw-gray-900', '#1a2433');
	const colors = bucketColors();

	const parts: { key: string; label: string; value: number; color: string }[] = [];
	for (const k of bucketOrder()) {
		const v = Number((apps && apps[k]) || 0);
		if (v > 0) parts.push({ key: k, label: appLabel(k), value: v, color: colors[k] || '#999' });
	}

	const total = parts.reduce((s, p) => s + p.value, 0);
	if (total <= 0) {
		ctx.fillStyle = muted;
		ctx.font = '13px ' + uiFont();
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(t('No data yet (sampling)'), w / 2, h / 2);
		return;
	}

	const sideLegend = w >= 260;
	const cx = sideLegend ? w * 0.29 : w * 0.5;
	const cy = sideLegend ? h / 2 : h * 0.42;
	const r = Math.min(sideLegend ? w * 0.26 : w * 0.42, sideLegend ? h * 0.42 : h * 0.32) * 0.92;
	const rInner = r * 0.64;
	let a0 = -Math.PI / 2;

	for (const p of parts) {
		const a1 = a0 + (p.value / total) * Math.PI * 2;
		ctx.beginPath();
		ctx.moveTo(cx + Math.cos(a0) * rInner, cy + Math.sin(a0) * rInner);
		ctx.arc(cx, cy, r, a0, a1);
		ctx.arc(cx, cy, rInner, a1, a0, true);
		ctx.closePath();
		ctx.fillStyle = p.color;
		ctx.fill();
		view.pieSlices.push({ a0, a1, cx, cy, r, rInner, label: p.label, value: p.value, color: p.color });
		a0 = a1;
	}

	// 2px gap between neighbouring slices, cut through to whatever is behind the canvas.
	if (parts.length > 1) {
		ctx.save();
		ctx.globalCompositeOperation = 'destination-out';
		ctx.lineWidth = 2;
		ctx.lineCap = 'butt';
		for (const sl of view.pieSlices) {
			ctx.beginPath();
			ctx.moveTo(cx + Math.cos(sl.a0) * (rInner - 1), cy + Math.sin(sl.a0) * (rInner - 1));
			ctx.lineTo(cx + Math.cos(sl.a0) * (r + 1), cy + Math.sin(sl.a0) * (r + 1));
			ctx.stroke();
		}
		ctx.restore();
	}

	ctx.fillStyle = text;
	ctx.font = '600 12px ' + uiFont();
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText(fmtBytes(total), cx, cy - 7);
	ctx.fillStyle = muted;
	ctx.font = '12px ' + uiFont();
	ctx.fillText(t('Total'), cx, cy + 10);

	const rowH = 20;
	let lx: number;
	let ly: number;
	let maxW: number;
	if (sideLegend) {
		lx = w * 0.56;
		ly = Math.max(16, (h - parts.length * rowH) / 2);
		maxW = w - lx - 24;
	} else {
		lx = 12;
		ly = cy + r + 18;
		maxW = w - 32;
	}
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	ctx.font = '12px ' + uiFont();
	parts.forEach((p, i) => {
		const y = ly + i * rowH;
		if (y > h - 6) return;
		const rr = 3;
		ctx.fillStyle = p.color;
		ctx.beginPath();
		ctx.moveTo(lx + rr, y - 5);
		ctx.arcTo(lx + 10, y - 5, lx + 10, y + 5, rr);
		ctx.arcTo(lx + 10, y + 5, lx, y + 5, rr);
		ctx.arcTo(lx, y + 5, lx, y - 5, rr);
		ctx.arcTo(lx, y - 5, lx + 10, y - 5, rr);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = text;
		const pct = ((p.value / total) * 100).toFixed(1);
		let label = p.label + '  ' + pct + '%';
		if (ctx.measureText(label).width > maxW) {
			while (label.length > 4 && ctx.measureText(label + '…').width > maxW) label = label.slice(0, -1);
			label += '…';
		}
		ctx.fillText(label, lx + 16, y);
	});
}
