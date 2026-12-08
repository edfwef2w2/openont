// Port of openont/buckets.js: DPI traffic buckets (ids, names, colours),
// read from the same buckets.json the backend uses.
import data from '~/lib/buckets.json';

export type Bucket = { id: number; name: string; color: string };
export type BucketData = { mark_shift: number; buckets: Bucket[] };

const DATA = data as BucketData;

/** Bucket names in id order (unknown, http, video, ...). */
export function bucketKeys(): string[] {
	return DATA.buckets.map((b) => b.name);
}

/*
 * App-traffic palette (AGENTS.md / dataviz method). Colour follows the bucket, never
 * its rank. The eight app buckets take the validated categorical palette, rotated so
 * the ring starts at aqua: blue and orange land on rarely-large buckets and do not
 * echo the upload (orange) / download (blue) rate series on the same page. The ring
 * order below is the slot order, so every neighbouring pair — wrap-around included —
 * passes the checks (light: CVD ΔE ≥ 11.8, normal ΔE ≥ 20.5; dark: 10.1 / 21.1).
 * "unknown" and "common" are not apps a user acts on: they are drawn in two
 * de-emphasis greys after the coloured slices.
 * buckets.json keeps the backend's ids; its colour field is only a fallback.
 */
const RING = ['video', 'http', 'download', 'game', 'im', 'file', 'other_app', 'speedtest'] as const;
const NEUTRAL = ['unknown', 'common'] as const;

const LIGHT: Record<string, string> = {
	video: '#00b894', // aqua
	http: '#f2a600', // yellow
	download: '#ee7fac', // magenta
	game: '#008a17', // green
	im: '#6a4ce2', // violet
	file: '#ec4647', // red
	other_app: '#257de0', // blue
	speedtest: '#f47230', // orange
	unknown: '#8a94a0',
	common: '#c3cad3'
};

const DARK: Record<string, string> = {
	video: '#00a888',
	http: '#d28e05',
	download: '#e24d8b',
	game: '#0aac23',
	im: '#9887ef',
	file: '#eb6263',
	other_app: '#338ced',
	speedtest: '#e76624',
	unknown: '#7b8591',
	common: '#4a525c'
};

function isDark(): boolean {
	const r = document.documentElement;
	return r.getAttribute('data-darkmode') === 'true' || r.getAttribute('data-theme') === 'dark';
}

/** name -> colour for the current theme. */
export function bucketColors(): Record<string, string> {
	const pal = isDark() ? DARK : LIGHT;
	const m: Record<string, string> = {};
	for (const b of DATA.buckets) m[b.name] = pal[b.name] ?? b.color;
	return m;
}

/** Fixed draw/legend order: coloured app buckets in ring order, then the greys, then anything new. */
export function bucketOrder(): string[] {
	const known = new Set<string>([...RING, ...NEUTRAL]);
	return [...RING, ...NEUTRAL, ...bucketKeys().filter((k) => !known.has(k))];
}

export function bucketData(): BucketData {
	return DATA;
}
