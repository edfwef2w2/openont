// Dev-only /ubus endpoint for `npm run dev:mock`. Speaks the same JSON-RPC
// dialect as uhttpd-mod-ubus, including batches and -32002 for bad sessions.
// Any non-empty secret except "wrong" signs in as root.
import type { Plugin } from 'vite';
import { fixtures } from './fixtures';

type Req = { id: number; method: string; params: [string, string, string, Record<string, unknown>] };

const NULL_SID = '00000000000000000000000000000000';
const sessions = new Set<string>();

function handle(r: Req) {
	const [sid, object, method, args] = r.params;
	if (object === 'session' && method === 'login') {
		const pw = String(args['password'] ?? '');
		if (args.username !== 'root' || !pw || pw === 'wrong')
			return { jsonrpc: '2.0', id: r.id, result: [6] };
		const s = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
		sessions.add(s);
		return { jsonrpc: '2.0', id: r.id, result: [0, { ubus_rpc_session: s, timeout: 3600 }] };
	}
	if (sid === NULL_SID || !sessions.has(sid))
		return { jsonrpc: '2.0', id: r.id, error: { code: -32002, message: 'Access denied' } };
	if (object === 'session' && method === 'destroy') {
		sessions.delete(sid);
		return { jsonrpc: '2.0', id: r.id, result: [0] };
	}
	if (object === 'session' && method === 'access')
		return { jsonrpc: '2.0', id: r.id, result: [0, { access: true }] };

	const fn = fixtures[`${object}.${method}`];
	if (!fn) return { jsonrpc: '2.0', id: r.id, result: [3] };
	return { jsonrpc: '2.0', id: r.id, result: [0, fn(args || {})] };
}

export function ubusMock(): Plugin {
	return {
		name: 'openont-ubus-mock',
		configureServer(server) {
			server.middlewares.use('/ubus', (req, res) => {
				let body = '';
				req.on('data', (c) => (body += c));
				req.on('end', () => {
					const msg = JSON.parse(body || '{}');
					const out = (Array.isArray(msg) ? msg : [msg]).map(handle);
					res.setHeader('Content-Type', 'application/json');
					setTimeout(() => res.end(JSON.stringify(Array.isArray(msg) ? out : out[0])), 60);
				});
			});
		}
	};
}
