// LuCI ui.awaitReconnect(): after a reboot / flash / reset, poll the device
// until it answers again, then reload. Unlike LuCI we first wait to see the
// device go away, so a slow shutdown does not reload into the old system;
// if it never goes away (e.g. the mock server) we reload after 60 s.

const FIRST_DELAY = 5000;
const INTERVAL = 5000;
const NEVER_DOWN = 60000;

async function reachable(origin: string): Promise<boolean> {
	const ac = new AbortController();
	const timer = window.setTimeout(() => ac.abort(), 4000);
	try {
		await fetch(origin + '/?_=' + Date.now(), {
			mode: origin === location.origin ? 'same-origin' : 'no-cors',
			cache: 'no-store',
			signal: ac.signal
		});
		return true;
	} catch {
		return false;
	} finally {
		window.clearTimeout(timer);
	}
}

/**
 * Poll this page's origin plus `hosts` (e.g. '192.168.1.1' after a factory
 * reset) and navigate to the first that answers once the device is back.
 * `onSlow` runs once after 150 s without an answer (LuCI's "Device
 * unreachable!" warning).
 */
export function awaitReconnect(onSlow?: () => void, ...hosts: string[]) {
	const others = hosts.map((h) => location.protocol + '//' + h).filter((o) => o !== location.origin);
	const t0 = Date.now();
	let down = false;
	let slow = false;

	const tick = async () => {
		const own = await reachable(location.origin);
		if (!own) down = true;
		if (own && (down || Date.now() - t0 > NEVER_DOWN)) {
			location.reload();
			return;
		}
		if (down && others.length) {
			const res = await Promise.all(others.map(reachable));
			const i = res.indexOf(true);
			if (i >= 0) {
				location.href = others[i] + '/';
				return;
			}
		}
		if (!slow && Date.now() - t0 > 150000) {
			slow = true;
			onSlow?.();
		}
		window.setTimeout(tick, INTERVAL);
	};
	window.setTimeout(tick, FIRST_DELAY);
}
