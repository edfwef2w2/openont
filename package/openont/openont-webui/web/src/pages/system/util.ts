// Small helpers shared by the system pages.

/** LuCI's '%1024.2mB': "512 B", "1.50 KiB", "12.34 MiB". */
export function fmtMiB(n: number): string {
	const units = ['B', 'KiB', 'MiB', 'GiB'];
	let v = Number(n) || 0;
	let i = 0;
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return (i ? v.toFixed(2) : String(v)) + ' ' + units[i];
}

/** Address a factory-reset device comes back on (LuCI uses the same pair). */
export const DEFAULT_HOSTS = ['192.168.1.1', 'openwrt.lan'];
