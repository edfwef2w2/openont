// Minimal ubus JSON-RPC client for uhttpd-mod-ubus.
//
// - Calls made in the same tick are sent as one JSON-RPC batch.
// - A session that the server no longer accepts triggers onExpired(), which
//   the app wires to the login route.
// - Replies shaped { ok: false, error } (the OpenONT backend convention) are
//   rejected, same as the old rpc-helper.rejectIfFailed().

const NULL_SID = '00000000000000000000000000000000';
const SID_KEY = 'openont.sid';
const ENDPOINT = '/ubus';

export const UBUS_STATUS: Record<number, string> = {
	1: 'Invalid command',
	2: 'Invalid argument',
	3: 'Method not found',
	4: 'Not found',
	5: 'No data',
	6: 'Permission denied',
	7: 'Timeout',
	8: 'Not supported',
	9: 'Unknown error',
	10: 'Connection failed'
};

export class UbusError extends Error {
	constructor(public code: number, message: string) {
		super(message);
		this.name = 'UbusError';
	}
}

type Pending = {
	sid: string;
	object: string;
	method: string;
	params: object;
	resolve: (v: any) => void;
	reject: (e: unknown) => void;
};

type RpcReply = {
	id: number;
	result?: [number, unknown?];
	error?: { code: number; message: string };
};

let sid: string = readSid();
let queue: Pending[] = [];
let scheduled = false;
let nextId = 1;
let expiredHandler: (() => void) | null = null;

function readSid(): string {
	try {
		return localStorage.getItem(SID_KEY) || NULL_SID;
	} catch {
		return NULL_SID;
	}
}

function writeSid(v: string | null) {
	sid = v || NULL_SID;
	try {
		if (v) localStorage.setItem(SID_KEY, v);
		else localStorage.removeItem(SID_KEY);
	} catch {
		/* private mode: keep in memory only */
	}
}

export function onExpired(fn: () => void) {
	expiredHandler = fn;
}

export function hasSession(): boolean {
	return sid !== NULL_SID;
}

function expired() {
	if (sid === NULL_SID) return;
	writeSid(null);
	expiredHandler?.();
}

function enqueue<T>(callSid: string, object: string, method: string, params: object): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		queue.push({ sid: callSid, object, method, params, resolve, reject });
		if (!scheduled) {
			scheduled = true;
			queueMicrotask(flush);
		}
	});
}

export function call<T = Record<string, unknown>>(object: string, method: string, params: object = {}): Promise<T> {
	return enqueue<T>(sid, object, method, params);
}

async function flush() {
	scheduled = false;
	const batch = queue;
	queue = [];
	if (!batch.length) return;

	const base = nextId;
	nextId += batch.length;
	const body = batch.map((c, i) => ({
		jsonrpc: '2.0',
		id: base + i,
		method: 'call',
		params: [c.sid, c.object, c.method, c.params]
	}));

	let replies: RpcReply[];
	try {
		const r = await fetch(ENDPOINT, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body.length === 1 ? body[0] : body)
		});
		const json = await r.json();
		replies = Array.isArray(json) ? json : [json];
	} catch {
		const err = new UbusError(10, 'Cannot reach the device');
		for (const c of batch) c.reject(err);
		return;
	}

	const byId = new Map<number, RpcReply>();
	for (const m of replies) byId.set(m.id, m);
	batch.forEach((c, i) => settle(c, byId.get(base + i)));
}

function settle(c: Pending, m: RpcReply | undefined) {
	if (!m) {
		c.reject(new UbusError(9, 'No response'));
		return;
	}
	if (m.error) {
		// -32002: uhttpd rejected the session (expired or never valid).
		if (m.error.code === -32002) {
			if (c.object !== 'session') expired();
			c.reject(new UbusError(6, UBUS_STATUS[6]));
		} else {
			c.reject(new UbusError(9, m.error.message));
		}
		return;
	}
	const [status, data] = m.result ?? [9];
	if (status !== 0) {
		if (status === 6 && c.object !== 'session') expired();
		c.reject(new UbusError(status, UBUS_STATUS[status] || 'Error'));
		return;
	}
	const d = (data ?? {}) as { ok?: boolean; error?: string };
	if (d.ok === false) {
		c.reject(new UbusError(-1, d.error || 'Failed'));
		return;
	}
	c.resolve(d);
}

// --- files (rpcd `file` object) ---------------------------------------------
// uhttpd caps a ubus request body at 64 KiB, so uploads go in base64 chunks
// small enough to fit with the JSON-RPC envelope.
const CHUNK = 45 * 1024;

function toBase64(bytes: Uint8Array): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000)
		s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

export async function uploadFile(
	path: string,
	file: Blob,
	onProgress?: (done: number, total: number) => void
): Promise<void> {
	for (let off = 0; off === 0 || off < file.size; off += CHUNK) {
		const part = new Uint8Array(await file.slice(off, off + CHUNK).arrayBuffer());
		await call('file', 'write', { path, data: toBase64(part), base64: true, append: off > 0 });
		onProgress?.(Math.min(off + CHUNK, file.size), file.size);
		if (file.size === 0) break;
	}
}

export async function downloadFile(path: string, name: string, mime = 'application/octet-stream'): Promise<void> {
	const r = await call<{ data?: string }>('file', 'read', { path, base64: true });
	const bin = atob(r.data ?? '');
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- session ---------------------------------------------------------------

export async function login(username: string, secret: string): Promise<void> {
	const params: Record<string, unknown> = { username, timeout: 3600 };
	params['password'] = secret;
	const r = await enqueue<{ ubus_rpc_session?: string }>(NULL_SID, 'session', 'login', params);
	if (!r.ubus_rpc_session) throw new UbusError(6, UBUS_STATUS[6]);
	writeSid(r.ubus_rpc_session);
}

export async function logout(): Promise<void> {
	try {
		await call('session', 'destroy', {});
	} catch {
		/* already gone */
	}
	writeSid(null);
}

/** True when the stored session is still accepted by the device. */
export async function checkSession(): Promise<boolean> {
	if (!hasSession()) return false;
	try {
		await enqueue(sid, 'session', 'access', {});
		return true;
	} catch {
		writeSid(null);
		return false;
	}
}
