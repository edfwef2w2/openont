// Charts ported from luci-mod-openont (chart-common, chart-pie, chart-rate,
// chart-hover, dash-layout, buckets). See src/ui/README.md for usage.
import { onCleanup, onMount } from 'solid-js';
import { bindChartHover, resyncHover } from './hover';
import { bindChartResize, layoutChartBoxes, updateDashUnit } from './dash-layout';
import { drawPie } from './pie';
import { drawRateCharts } from './rate';
import { ChartState } from './state';

export * from './common';
export * from './buckets';
export * from './state';
export { appLabel, drawPie } from './pie';
export { drawRateCharts, drawLine, sharedRatePads, RATE_UP_ID, RATE_DOWN_ID } from './rate';
export { bindChartHover, resyncHover, hitPie, hitRate } from './hover';
export { updateDashUnit, applySpanLayout, layoutChartBoxes, bindChartResize, directChartBoxes } from './dash-layout';

/**
 * Overview-style dashboard charts for one mounted page: same paint sequence
 * as the old overview.js _paintCharts (dash unit, box heights, pie, rate,
 * hover resync), hover + resize + theme/layout repaint wired on mount and
 * removed on cleanup.
 *
 *   let root!: HTMLDivElement;
 *   const charts = useDashCharts(() => root);
 *   ...charts.state.rateWindow = pts; charts.paint();
 *   <div class="o-overview" ref={root}>…<canvas id="o-pie-canvas" />…</div>
 */
export function useDashCharts(root: () => HTMLElement | undefined) {
	const state = new ChartState(null);

	const paint = () => {
		if (!state.root) return;
		state.painting = true;
		try {
			updateDashUnit(state.root);
			layoutChartBoxes(state.root);
			drawPie(state, state.lastApps);
			drawRateCharts(state);
		} finally {
			state.painting = false;
		}
		resyncHover(state);
	};

	/** Paint after two frames (layout settled), as _scheduleChartPaint. */
	const schedule = () => requestAnimationFrame(() => requestAnimationFrame(paint));

	onMount(() => {
		state.root = root() ?? null;
		const unHover = bindChartHover(state);
		const unResize = bindChartResize(state.root, paint, () => state.painting);
		schedule();
		onCleanup(() => {
			unHover();
			unResize();
		});
	});

	return { state, paint, schedule };
}
