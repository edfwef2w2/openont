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

/** name -> colour. */
export function bucketColors(): Record<string, string> {
	const m: Record<string, string> = {};
	for (const b of DATA.buckets) m[b.name] = b.color;
	return m;
}

export function bucketData(): BucketData {
	return DATA;
}
