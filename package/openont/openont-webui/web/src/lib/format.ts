// Number / time formatting, same output as the old LuCI views
// (openont/chart-common.js and view/openont/overview.js).
import { t } from '~/i18n';

const RATE_UNITS = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

function scale(n: number, units: string[]): { v: string; u: string } {
	let i = 0;
	let v = Number(n);
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return { v: v >= 10 || i === 0 ? v.toFixed(0) : v.toFixed(2), u: units[i] };
}

/** Bytes per second: "512 B/s", "1.50 MB/s" (1024 based). */
export function fmtRate(bps: number | null | undefined): string {
	if (bps == null || isNaN(bps)) return '0 B/s';
	const p = scale(bps, RATE_UNITS);
	return p.v + ' ' + p.u;
}

/** Byte count: "0 B", "12 MB", "1.25 GB" (1024 based). */
export function fmtBytes(n: number | null | undefined): string {
	if (n == null || isNaN(n) || n <= 0) return '0 B';
	const p = scale(n, BYTE_UNITS);
	return p.v + ' ' + p.u;
}

/** fmtRate split into value and unit, for `.val` / `.unit` spans. */
export function rateParts(bps: number | null | undefined): { v: string; u: string } {
	if (bps == null || isNaN(bps)) return { v: '0', u: 'B/s' };
	return scale(bps, RATE_UNITS);
}

/** Unix seconds -> local "HH:MM:SS" ("--:--:--" when invalid). */
export function fmtClock(ts: number | null | undefined): string {
	const d = new Date((ts || 0) * 1000);
	if (isNaN(d.getTime())) return '--:--:--';
	const z = (n: number) => (n < 10 ? '0' + n : String(n));
	return z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
}

/** Uptime as in the old overview: "%d day(s) %d hour(s) %d min" / "%d hour(s) %d min". */
export function fmtUptime(sec: number | string | null | undefined): string {
	const s = parseInt(String(sec ?? 0), 10) || 0;
	const d = Math.floor(s / 86400);
	const h = Math.floor((s % 86400) / 3600);
	const m = Math.floor((s % 3600) / 60);
	if (d > 0) return t('%d day(s) %d hour(s) %d min', d, h, m);
	return t('%d hour(s) %d min', h, m);
}
