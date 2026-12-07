// Per-view chart state. The old modules kept this on the LuCI view object
// (view._pieSlices, view._rateWindow, ...) and looked elements up with
// document.getElementById; here it is one object per mounted page, and
// elements are found inside `root` first (same ids the CSS expects:
// o-pie-canvas, o-rate-up-canvas, o-rate-down-canvas, o-pie-tip,
// o-rate-tip-up, o-rate-tip-down).
import type { Pads } from './common';

export type RatePoint = { t: number; tx: number; rx: number };

export type PieSlice = {
	a0: number;
	a1: number;
	cx: number;
	cy: number;
	r: number;
	rInner: number;
	label: string;
	value: number;
	color: string;
};

export type Pointer =
	| { kind: 'pie'; clientX: number; clientY: number }
	| { kind: 'rate'; canvasId: string; clientX: number; clientY: number };

export type RateGeom = { pads: Pads; maxV?: number };

export class ChartState {
	/** Page root (.o-overview); queried for chart elements and sized by dash-layout. */
	root: HTMLElement | null;
	pieSlices: PieSlice[] = [];
	lastApps: Record<string, number> = {};
	/** Rate samples, oldest first; `tx` / `rx` in bytes per second, `t` unix seconds. */
	rateWindow: RatePoint[] = [];
	hoverIdx = -1;
	pointer: Pointer | null = null;
	geom: { rate: Record<string, RateGeom> & { shared?: RateGeom } } = { rate: {} };
	lastRatePads: Pads | null = null;
	lastRateMaxV = 0;
	painting = false;
	/** Tooltips moved to <body>; removed again on dispose. */
	movedTips: HTMLElement[] = [];

	constructor(root: HTMLElement | null) {
		this.root = root;
	}

	/** Element by id: inside root first, then the document (tips live on body). */
	el<T extends HTMLElement = HTMLElement>(id: string): T | null {
		const inRoot = this.root?.querySelector<T>('#' + id);
		return inRoot ?? (document.getElementById(id) as T | null);
	}
}
