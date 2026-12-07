// LuCI ui.js tooltips: any element with `data-tooltip` (and optional
// `data-tooltip-style`, e.g. 'error') shows one shared body-level
// `div.cbi-tooltip` below it on hover / focus, or above it ("▼") when there
// is no room below. Validation messages from cbi.tsx inputs use this.
let tip: HTMLDivElement | null = null;

function show(ev: Event) {
	const target = (ev.target as Element | null)?.closest?.('[data-tooltip]') as HTMLElement | null;
	if (!target || !tip) return;
	if (target.hasAttribute('readonly') || target.hasAttribute('disabled')) return;

	const rect = target.getBoundingClientRect();
	const x = rect.left + window.pageXOffset;
	let y = rect.top + rect.height + window.pageYOffset;
	const text = target.getAttribute('data-tooltip') ?? '';

	tip.className = 'cbi-tooltip';
	tip.textContent = '▲ ' + text;
	const style = target.getAttribute('data-tooltip-style');
	if (style) tip.classList.add(style);

	if (y + tip.offsetHeight > window.innerHeight + window.pageYOffset) {
		y -= tip.offsetHeight + target.offsetHeight;
		tip.textContent = '▼ ' + text;
	}

	tip.style.top = y + 'px';
	tip.style.left = x + 'px';
	tip.style.opacity = '1';
}

function hide(ev: Event) {
	if (!tip) return;
	const e = ev as MouseEvent;
	if (e.target === tip || e.relatedTarget === tip || (e.relatedTarget instanceof Node && tip.contains(e.relatedTarget))) return;
	tip.removeAttribute('style');
	tip.className = 'cbi-tooltip';
}

/** Install once at start-up (LuCI does this in ui.js init). */
export function initTooltips() {
	if (tip) return;
	tip = document.createElement('div');
	tip.className = 'cbi-tooltip';
	document.body.appendChild(tip);
	document.addEventListener('mouseover', show, true);
	document.addEventListener('mouseout', hide, true);
	document.addEventListener('focus', show, true);
	document.addEventListener('blur', hide, true);
}
