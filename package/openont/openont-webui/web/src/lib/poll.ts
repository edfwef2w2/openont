import { onCleanup } from 'solid-js';

/**
 * Run fn every `seconds` while the owning component is mounted. Skips ticks
 * while the tab is hidden or the previous call is still running, so a slow
 * device never piles up requests.
 */
export function usePoll(fn: () => unknown, seconds: number) {
	let timer: number | undefined;
	let busy = false;
	let stopped = false;

	const tick = async () => {
		if (stopped) return;
		if (!document.hidden && !busy) {
			busy = true;
			try {
				await fn();
			} catch {
				/* next tick retries */
			} finally {
				busy = false;
			}
		}
		if (!stopped) timer = window.setTimeout(tick, seconds * 1000);
	};

	timer = window.setTimeout(tick, seconds * 1000);
	onCleanup(() => {
		stopped = true;
		window.clearTimeout(timer);
	});
}
