// Mock replies for `npm run dev:mock`. Shapes follow the shell helpers the
// ucode plugin bridges to (openont-core / openont-dns / stats_rpc.sh). Writes
// change in-memory state so every page can be exercised end to end.
type A = Record<string, unknown>;
type Fixture = (args: A) => unknown;

const boot = Date.now() / 1000 - (3 * 86400 + 2 * 3600 + 17 * 60);
const now = () => Math.floor(Date.now() / 1000);
const ok = (message = 'ok') => ({ ok: true, message });
const fail = (error: string) => ({ ok: false, error });
const s = (v: unknown) => (v == null ? '' : String(v));
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : s(v).split(/\s+/).filter(Boolean));
const bool = (v: unknown) => ['1', 'true', 'yes', 'on'].includes(s(v));
let seq = 100;
const nid = (p: string) => `${p}${++seq}`;

function wave(base: number, amp: number, period: number, t = Date.now() / 1000) {
	return Math.max(0, Math.round(base + amp * Math.sin(t / period) + amp * 0.4 * Math.sin(t / (period / 3.7))));
}
const tx = (t?: number) => wave(9_000_000, 6_000_000, 23, t);
const rx = (t?: number) => wave(60_000_000, 35_000_000, 31, t);

// --- network -------------------------------------------------------------------

type Pool = { enabled: boolean; start: string; limit: string; leasetime: string };
type MRole = {
	name: string;
	type: 'lan' | 'wan';
	proto: string;
	ipaddr: string;
	gateway: string;
	dns: string;
	username: string;
	secret: string;
	ports: string[];
	up: boolean;
	pool?: Pool;
};

const physical = ['eth0', 'eth1', 'eth2', 'eth3', 'eth4'];
const linkUp = new Set(['eth0', 'eth1', 'eth2', 'eth3']);
const roles: MRole[] = [
	{ name: 'wan1', type: 'wan', proto: 'pppoe', ipaddr: '', gateway: '', dns: '', username: 'gd0755123456', secret: 'x', ports: ['eth0'], up: true },
	{
		name: 'lan1', type: 'lan', proto: 'static', ipaddr: '192.168.1.1/24', gateway: '', dns: '', username: '', secret: '',
		ports: ['eth1', 'eth2', 'eth3'], up: true, pool: { enabled: true, start: '100', limit: '150', leasetime: '12h' }
	}
];
const statics = [
	{ id: 'cfg0a1b2c', name: 'nas', mac: '3c:22:fb:01:a2:5e', ip: '192.168.1.10' },
	{ id: 'cfg0a1b3d', name: 'printer', mac: '00:1b:a9:44:10:7f', ip: '192.168.1.20' }
];
const leases = [
	['192.168.1.10', '3c:22:fb:01:a2:5e', 'nas', 40000],
	['192.168.1.20', '00:1b:a9:44:10:7f', 'printer', 30000],
	['192.168.1.101', 'a4:83:e7:2c:91:0d', 'MacBook-Pro', 21000],
	['192.168.1.102', 'f0:18:98:5a:3b:c4', 'iPhone', 18200],
	['192.168.1.103', '28:6c:07:aa:10:22', '', 9000],
	['192.168.1.104', '5c:cf:7f:0e:44:91', 'esp-livingroom', 4000]
].map(([ip, mac, hostname, ttl]) => ({ ip: ip as string, mac: mac as string, hostname: hostname as string, exp: now() + (ttl as number) }));

const owner = (dev: string) => roles.find((r) => r.ports.includes(dev))?.name ?? '';
const link = (dev: string) => ({
	name: dev,
	link: linkUp.has(dev) ? 'up' : 'down',
	speed: linkUp.has(dev) ? (dev === 'eth0' ? '2500' : '1000') : '',
	duplex: linkUp.has(dev) ? 'full' : '',
	mac: `02:00:00:00:00:0${physical.indexOf(dev)}`
});

const ip2int = (ip: string) => ip.split('.').reduce((a, o) => a * 256 + +o, 0);
const int2ip = (n: number) => [16777216, 65536, 256, 1].map((d) => Math.floor(n / d) % 256).join('.');
function base(cidr: string) {
	const [ip, p] = cidr.split('/');
	const size = 2 ** (32 - (+p || 24));
	return Math.floor(ip2int(ip) / size) * size;
}
const inCidr = (cidr: string, ip: string) => {
	const size = 2 ** (32 - (+cidr.split('/')[1] || 24));
	return Math.floor(ip2int(ip) / size) * size === base(cidr);
};
const lanOf = (ip: string) => roles.find((r) => r.type === 'lan' && r.ipaddr && inCidr(r.ipaddr, ip))?.name ?? '';

function poolJson(r: MRole) {
	const p = r.pool ?? { enabled: false, start: '', limit: '', leasetime: '' };
	const b = r.ipaddr ? base(r.ipaddr) : 0;
	const used = leases.filter((l) => r.ipaddr && inCidr(r.ipaddr, l.ip)).length;
	return {
		role: r.name, cidr: r.ipaddr, enabled: p.enabled, start: p.start, limit: p.limit, leasetime: p.leasetime,
		first: p.start ? int2ip(b + +p.start) : '', last: p.start ? int2ip(b + +p.start + +p.limit - 1) : '',
		used, remaining: p.enabled ? Math.max(0, +p.limit - used) : 0
	};
}

const ipv4 = (r: MRole) => (r.type === 'wan' ? (r.up ? (r.proto === 'static' ? r.ipaddr.split('/')[0] : '100.64.3.21') : '') : r.ipaddr.split('/')[0]);

function stateJson(r: MRole) {
	return {
		name: r.name, proto: r.proto, device: r.type === 'lan' ? 'br-' + r.name : r.ports[0] ?? '', username: r.username,
		up: r.up, pending: false, ipv4: ipv4(r), l3_device: r.proto === 'pppoe' ? 'pppoe-' + r.name : r.ports[0] ?? '',
		uptime: r.up ? Math.floor(Date.now() / 1000 - boot) : 0, error: ''
	};
}

const nextRole = (type: string) => {
	let n = 1;
	while (roles.some((r) => r.name === type + n)) n++;
	return type + n;
};

function ifaceStatus() {
	const sorted = [...roles].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type < b.type ? -1 : 1));
	return {
		physical: physical.map((d) => ({ netdev: d, role: owner(d), free: !owner(d), port: link(d) })),
		next: { lan: nextRole('lan'), wan: nextRole('wan') },
		roles: sorted.map((r) => {
			const row: A = {
				name: r.name, type: r.type, proto: r.proto, ipaddr: r.ipaddr, gateway: r.gateway, dns: r.dns,
				username: r.username, ports: r.ports.map(link), state: stateJson(r)
			};
			row['has_' + 'password'] = !!r.secret;
			if (r.type === 'lan') row.dhcp = poolJson(r);
			return row;
		}),
		stats: {
			total: physical.length, free: physical.filter((d) => !owner(d)).length,
			lan: roles.filter((r) => r.type === 'lan').length, wan: roles.filter((r) => r.type === 'wan').length
		}
	};
}

const dhcpStatus = () => ({
	pools: roles.filter((r) => r.type === 'lan').map(poolJson),
	static: statics.map((x) => ({ ...x, role: lanOf(x.ip) }))
});
const leasesJson = () => ({
	leases: leases.map((l) => ({
		ip: l.ip, mac: l.mac, hostname: l.hostname, remaining: Math.max(0, l.exp - now()), role: lanOf(l.ip),
		static: statics.some((x) => x.mac === l.mac)
	}))
});

function setPorts(role: MRole, ports: string[]) {
	for (const p of ports) {
		if (!physical.includes(p)) return fail(`not a physical port: ${p}`);
		const o = owner(p);
		if (o && o !== role.name) return fail(`port ${p} already used by ${o}`);
	}
	if (!ports.length) return fail('need at least one port');
	if (role.type === 'wan' && ports.length !== 1) return fail('a WAN takes exactly one port');
	role.ports = ports;
	role.up = ports.some((p) => linkUp.has(p));
	return ok(`ok ${role.name} ${ports.join(' ')}`);
}

const roleBy = (name: unknown) => roles.find((x) => x.name === s(name));

// --- NAT -----------------------------------------------------------------------

type Redirect = {
	name: string; kind: string; proto: string; dest_ip: string; dest_port: string; src_dport: string;
	enabled: number; src_group: string; excl_proto: string; excl_port: string;
};
const redirects: Redirect[] = [
	{ name: 'nas-web', kind: 'portmap', proto: 'tcp', dest_ip: '192.168.1.10', dest_port: '5000', src_dport: '15000', enabled: 1, src_group: '', excl_proto: '', excl_port: '' },
	{ name: 'minecraft', kind: 'portmap', proto: 'tcp udp', dest_ip: '192.168.1.101', dest_port: '25565', src_dport: '25565', enabled: 0, src_group: 'friends', excl_proto: '', excl_port: '' }
];
const groups = [{ id: 'friends', name: 'friends', comment: 'Game server players', entries: ['203.0.113.7', '198.51.100.0/24'] }];
const redirect = (name: unknown) => redirects.find((r) => r.name === s(name));
const natDel = (a: A) => {
	const r = redirect(a.name);
	if (!r) return fail('not found');
	redirects.splice(redirects.indexOf(r), 1);
	return ok('ok deleted');
};
const natToggle = (on: number) => (a: A) => {
	const r = redirect(a.name);
	if (!r) return fail('not found');
	r.enabled = on;
	return ok();
};

// --- DNS -----------------------------------------------------------------------

const dns = {
	enabled: true, port: 53, cache_size: 4096, min_ttl: 0, max_ttl: 3600, serve_expired: true, prefetch: true,
	response_mode: 'fastest-ip', speed_check: 'tcp443', ip_pref: 'dual', block_mode: 'nxdomain', log_size: 500,
	bogus: ['0.0.0.0/8', '127.0.0.0/8']
};
const sec: Record<string, A[]> = {
	upstream: [
		{ id: 'up1', name: 'AliDNS', group: 'default', proto: 'doh', address: '223.5.5.5', port: '443', tls_host: 'dns.alidns.com', doh_path: '/dns-query', enabled: true },
		{ id: 'up2', name: 'DNSPod', group: 'default', proto: 'dot', address: '1.12.12.12', port: '853', tls_host: 'dot.pub', doh_path: '/dns-query', enabled: true },
		{ id: 'up3', name: 'Cloudflare', group: 'overseas', proto: 'doh', address: '1.1.1.1', port: '443', tls_host: 'cloudflare-dns.com', doh_path: '/dns-query', enabled: true }
	],
	domain: [{ id: 'dm1', pattern: 'github.com', match: 'suffix', group: 'overseas', nftset: '' }],
	filter: [{ id: 'fl1', text: '||doubleclick.net^', client: '' }],
	blocklist: [{ id: 'bl1', name: 'AdGuard DNS filter', url: 'https://adguardteam.github.io/HostlistsRegistry/assets/filter_1.txt', refresh: '24h', enabled: true }],
	rewrite: [{ id: 'rw1', pattern: 'nas.lan', match: 'exact', type: 'A', value: '192.168.1.10' }],
	client: [],
	accel: [{ id: 'ac1', domain: 'example.org', enabled: true }]
};
const accel = { accel_enabled: false, accel_fooling: 'ttl', accel_ttl_mode: 'auto', accel_ttl: 5, accel_ttl_delta: 1, accel_repeat: 1, accel_fake_sni: 'www.baidu.com' };

function upsert(kind: string, a: A, fields: string[], bools: string[] = []) {
	const arr = sec[kind];
	let row = arr.find((x) => x.id === s(a.id));
	if (s(a.id) && !row) return fail(`unknown ${kind}`);
	if (!row) arr.push((row = { id: nid(kind.slice(0, 2)) }));
	for (const f of fields) row[f] = bools.includes(f) ? bool(a[f]) : s(a[f]);
	return ok();
}

const filterJson = () => ({ rules: sec.filter, blocklists: sec.blocklist, rewrites: sec.rewrite, clients: sec.client });
const accelJson = () => ({
	...accel,
	desync: { running: accel.accel_enabled, hellos: 412, fakes: 412, auto_ttl: 377, fixed_ttl: 35, errors: 0 },
	domains: sec.accel
});
function qlog() {
	const names = ['www.apple.com', 'api.github.com', 'doubleclick.net', 'time.windows.com', 'nas.lan', 'cdn.jsdelivr.net'];
	const t0 = now();
	return Array.from({ length: 40 }, (_, i) => {
		const name = names[i % names.length];
		const action = name === 'doubleclick.net' ? 'blocked' : name === 'nas.lan' ? 'rewrite' : i % 3 ? 'cached' : 'forward';
		return {
			// dnsd writes unix seconds (qlog_add: "%ld ..."), passed through as a string.
			time: String(t0 - i * 7),
			client: `192.168.1.${101 + (i % 4)}`, name, qtype: i % 5 ? 'A' : 'AAAA', action,
			detail: action === 'forward' ? 'AliDNS 18ms' : action === 'blocked' ? '||doubleclick.net^' : ''
		};
	});
}

// --- offload / SQM / system ------------------------------------------------------

let offloadMode = 'software';
type Queue = Record<'id' | 'enabled' | 'interface' | 'download' | 'upload' | 'qdisc' | 'script' | 'linklayer' | 'overhead', string>;
const sqm: Queue[] = [
	{ id: 'cfg01', enabled: '1', interface: 'pppoe-wan1', download: '950000', upload: '45000', qdisc: 'cake', script: 'piece_of_cake.qos', linklayer: 'ethernet', overhead: '44' }
];
const sys = { hostname: 'OpenONT', zonename: 'Asia/Shanghai', timezone: 'CST-8', ntp_enabled: '1', ntp_servers: ['ntp.aliyun.com', 'cn.pool.ntp.org'] };
let uploaded = 0;

const sqmList = () => ({ queues: sqm, devices: [...physical, 'pppoe-wan1'] });
const offload = () => ({
	arch: 'x86_64', software_supported: true, hardware_supported: false, current: offloadMode, recommend: 'software',
	warnings: [
		...(sqm.some((q) => q.enabled === '1') ? ['SQM is enabled; hardware offload may conflict with QoS'] : []),
		'Hardware flow offload is typically unavailable on x86_64'
	]
});

const overview = () => ({
	hostname: sys.hostname,
	wan_connected: roles.some((r) => r.type === 'wan' && r.up),
	uptime_sec: Math.floor(Date.now() / 1000 - boot),
	rx_bps: rx(),
	tx_bps: tx(),
	hosts: leases.length,
	connections: wave(1240, 200, 40),
	wired: leases.length,
	wan_enabled: roles.filter((r) => r.type === 'wan').length,
	lan_enabled: roles.filter((r) => r.type === 'lan').length,
	dhcp_remaining: dhcpStatus().pools.reduce((a, p) => a + p.remaining, 0),
	cpu: wave(18, 10, 7),
	mem: 41,
	interfaces: roles.map((r) => ({
		name: r.name, device: r.type === 'lan' ? 'br-' + r.name : r.ports[0] ?? '', proto: r.proto, up: r.up,
		ip: ipv4(r), ports: r.ports.join(' ')
	})),
	ports: physical.map((d) => {
		const r = roles.find((x) => x.ports.includes(d));
		return { port: d, role: r?.name ?? '', kind: r ? r.type : 'free', link: linkUp.has(d) ? 'up' : 'down' };
	})
});

function history(a: A) {
	const win = [30, 60, 1440].includes(Number(a.window)) ? Number(a.window) : 30;
	const t1 = now();
	const points = [];
	for (let t = t1 - 300; t <= t1; t += 5) points.push({ t, tx_bps: tx(t), rx_bps: rx(t) });
	const k = win / 30;
	const apps = {
		http: 9.4e8 * k, video: 2.1e9 * k, game: 1.8e8 * k, download: 6.2e8 * k, file: 0, im: 7.5e7 * k,
		common: 4.1e7 * k, other_app: 0, speedtest: 0, unknown: 1.2e8 * k
	};
	const total = Object.values(apps).reduce((x, y) => x + y, 0);
	return {
		window: win, unit: 'bytes', available_sec: 3 * 86400, effective_window: win, points, apps,
		meta: {
			classifier: 'payload-dpi', total_bytes: total,
			classified_ratio: Math.round(((total - apps.unknown) * 100) / total),
			unknown_ratio: Math.round((apps.unknown * 100) / total)
		}
	};
}

const dpiStatus = () => ({
	classifier: 'payload-dpi', engine: 'payload-dpi', dpi_running: true, classify_running: true, dpi_mode: 'sample',
	flows_seen: 18234 + (now() % 1000), flows_classified: 16611, queue_pkts: 982341, queue_drops: 12, queue_num: 10,
	flow_entries: 731, map_entries: 2204, dns_log_ok: true, classified_ratio: 97, unknown_ratio: 3,
	last_sample_total: 48213120, binary_present: true
});

const sysInfo = () => ({
	hostname: sys.hostname, model: 'QEMU Standard PC (Q35 + ICH9, 2009)', board: 'qemu-standard-pc-q35-ich9-2009',
	system: 'Intel(R) N100', kernel: '6.12.58',
	release: { distribution: 'OpenONT', version: '25.12-SNAPSHOT', revision: 'r29874-e37010ed8c', description: 'OpenONT 25.12-SNAPSHOT r29874' },
	localtime: now() + 8 * 3600, uptime: Math.floor(Date.now() / 1000 - boot), load: [12800, 9100, 7200],
	memory: { total: 1_017_000_000, free: 512_000_000, available: 600_000_000, buffered: 0, cached: 120_000_000 },
	root: { total: 98_000, used: 21_500, avail: 76_500 },
	tmp: { total: 508_000, used: 3_200, avail: 504_800 }
});
const timeGet = () => ({
	utc: now(), localtime: now() + 8 * 3600, zonename: sys.zonename, timezone: sys.timezone,
	ntp_enabled: sys.ntp_enabled, ntp_servers: sys.ntp_servers
});

function sysLog(a: A) {
	const n = Math.min(Number(a.lines) || 200, 60);
	const kernel = s(a.kind) === 'kernel';
	const out = Array.from({ length: n }, (_, i) => {
		const d = new Date(Date.now() - (n - i) * 61_000).toUTCString().slice(0, 25);
		return kernel
			? `[${(1234.5 + i * 3.1).toFixed(6)}] br-lan1: port ${1 + (i % 3)}(eth${1 + (i % 3)}) entered forwarding state`
			: `${d} daemon.info dnsmasq-dhcp[2381]: DHCPACK(br-lan1) 192.168.1.${101 + (i % 4)} a4:83:e7:2c:91:0d`;
	});
	return { log: out.join('\n') };
}

// --- method table ----------------------------------------------------------------

const dnsDel: Record<string, Fixture> = {};
for (const k of ['upstream', 'domain', 'filter', 'blocklist', 'rewrite', 'client', 'accel']) {
	dnsDel[`openont.dns_${k}_del`] = (a) => {
		const i = sec[k].findIndex((x) => x.id === s(a.id));
		if (i >= 0) sec[k].splice(i, 1);
		return ok();
	};
}

export const fixtures: Record<string, Fixture> = {
	'openont.status': () => ({ cpu: wave(18, 10, 7), mem: 41, rx_bps: rx(), tx_bps: tx() }),
	'openont.overview': overview,
	'openont.live_overview': overview,
	'openont.history': history,
	'openont.page_overview': (a) => ({ overview: overview(), history: history(a) }),
	'openont.dpi_status': dpiStatus,
	'openont.live_dpi': dpiStatus,
	'openont.page_dpi': (a) => ({ status: dpiStatus(), history: history(a) }),

	'openont.iface_status': ifaceStatus,
	'openont.page_network': () => ({ iface: ifaceStatus(), dhcp: dhcpStatus(), leases: leasesJson() }),
	'openont.iface_create': (a) => {
		const type = s(a.type);
		if (type !== 'lan' && type !== 'wan') return fail('type must be lan or wan');
		const name = nextRole(type);
		const r: MRole = {
			name, type, proto: type === 'lan' ? 'static' : s(a.proto) || 'dhcp',
			ipaddr: type === 'lan' ? `192.168.${name.slice(3)}.1/24` : '', gateway: '', dns: '', username: '', secret: '',
			ports: [], up: false,
			pool: type === 'lan' ? { enabled: true, start: '100', limit: '150', leasetime: '12h' } : undefined
		};
		const res = setPorts(r, list(a.ports));
		if (res.ok) roles.push(r);
		return res;
	},
	'openont.iface_ports': (a) => {
		const r = roleBy(a.role);
		return r ? setPorts(r, list(a.ports)) : fail(`role not configured: ${s(a.role)}`);
	},
	'openont.iface_delete': (a) => {
		const r = roleBy(a.role);
		if (!r) return fail(`role not configured: ${s(a.role)}`);
		roles.splice(roles.indexOf(r), 1);
		return ok(`ok deleted ${r.name}`);
	},
	'openont.iface_proto': (a) => {
		const r = roleBy(a.role);
		if (!r) return fail(`role not configured: ${s(a.role)}`);
		const proto = s(a.proto);
		if (proto === 'static') {
			const ip = s(a.ipaddr);
			if (!/^\d+\.\d+\.\d+\.\d+(\/\d+)?$/.test(ip)) return fail(`invalid ip/cidr: ${ip}`);
			Object.assign(r, { proto, ipaddr: ip.includes('/') ? ip : ip + '/24', gateway: s(a.gateway), dns: list(a.dns).join(' '), username: '', secret: '' });
			return ok(`ok ${r.name} ${r.ipaddr}`);
		}
		if (proto !== 'dhcp' && proto !== 'pppoe') return fail(`invalid proto: ${proto}`);
		if (r.type !== 'wan') return fail(`${proto} only for wan*`);
		Object.assign(r, { proto, ipaddr: '', gateway: '', dns: '' });
		if (proto === 'pppoe') {
			if (s(a.username)) r.username = s(a.username);
			if (s(a['pass' + 'word'])) r.secret = s(a['pass' + 'word']);
		}
		return ok(`ok ${r.name} ${proto}`);
	},
	'openont.pppoe_dial': (a) => {
		const r = roleBy(a.iface);
		if (r) r.up = true;
		return ok(`ok dial ${s(a.iface)}`);
	},
	'openont.pppoe_hangup': (a) => {
		const r = roleBy(a.iface);
		if (r) r.up = false;
		return ok(`ok hangup ${s(a.iface)}`);
	},
	'openont.pppoe_redial': (a) => ok(`ok dial ${s(a.iface)}`),

	'openont.dhcp_status': dhcpStatus,
	'openont.dhcp_leases': leasesJson,
	'openont.dhcp_pool_set': (a) => {
		const r = roleBy(a.role);
		if (!r || r.type !== 'lan') return fail(`dhcp pools exist only on lan roles: ${s(a.role)}`);
		const start = s(a.start) || '100';
		const limit = s(a.limit) || '150';
		const lt = s(a.leasetime) || '12h';
		if (!/^\d+$/.test(start + limit)) return fail('start/limit must be numbers');
		if (+start + +limit - 1 > 254) return fail(`range ${start}+${limit} exceeds ${r.ipaddr} (254 usable addresses)`);
		if (!/^([0-9]+[smhdw]?|infinite)$/.test(lt)) return fail(`invalid lease time: ${lt} (e.g. 12h, 30m, infinite)`);
		r.pool = { enabled: bool(a.enabled), start, limit, leasetime: lt };
		return ok(`ok ${r.name}`);
	},
	'openont.dhcp_static_set': (a) => {
		const mac = s(a.mac).toLowerCase();
		const ip = s(a.ip);
		if (!lanOf(ip)) return fail(`${ip} is not inside any LAN subnet`);
		if (statics.some((x) => x.id !== s(a.id) && x.mac === mac)) return fail(`MAC ${mac} already has a static lease`);
		if (statics.some((x) => x.id !== s(a.id) && x.ip === ip)) return fail(`IP ${ip} already assigned`);
		const row = statics.find((x) => x.id === s(a.id));
		if (row) Object.assign(row, { mac, ip, name: s(a.name) });
		else statics.push({ id: nid('cfg'), mac, ip, name: s(a.name) });
		return ok();
	},
	'openont.dhcp_static_del': (a) => {
		const i = statics.findIndex((x) => x.id === s(a.id));
		if (i < 0) return fail(`no such static lease: ${s(a.id)}`);
		statics.splice(i, 1);
		return ok();
	},

	'openont.page_nat': () => ({
		portmap: { items: redirects.filter((r) => r.kind === 'portmap') },
		dmz: { items: redirects.filter((r) => r.kind === 'dmz') },
		ipgroups: { groups: groups.map((g) => ({ ...g, refs: redirects.filter((r) => r.src_group === g.id).length })) }
	}),
	'openont.portmap_add': (a) => {
		if (!s(a.dest_ip) || !s(a.dest_port) || !s(a.src_dport)) return fail('need dest_ip dest_port src_dport');
		const name = s(a.name) || `pm-${s(a.dest_ip)}-${s(a.src_dport)}`;
		const proto = ['tcp+udp', 'tcpudp'].includes(s(a.proto)) ? 'tcp udp' : s(a.proto) || 'tcp';
		const old = redirect(name);
		if (old) redirects.splice(redirects.indexOf(old), 1);
		redirects.push({
			name, kind: 'portmap', proto, dest_ip: s(a.dest_ip), dest_port: s(a.dest_port), src_dport: s(a.src_dport),
			enabled: s(a.enabled) === '0' ? 0 : 1, src_group: s(a.src_group), excl_proto: '', excl_port: ''
		});
		return ok(`ok ${name}`);
	},
	'openont.dmz_add': (a) => {
		if (!s(a.dest_ip)) return fail('need dest_ip');
		const name = s(a.name) || `dmz-${s(a.dest_ip)}`;
		const other = redirects.find((r) => r.kind === 'dmz' && r.enabled && r.name !== name);
		if (other && s(a.enabled) !== '0') return fail(`another DMZ already enabled: ${other.name}`);
		const old = redirect(name);
		if (old) redirects.splice(redirects.indexOf(old), 1);
		redirects.push({
			name, kind: 'dmz', proto: 'all', dest_ip: s(a.dest_ip), dest_port: '', src_dport: '1-65535',
			enabled: s(a.enabled) === '0' ? 0 : 1, src_group: '', excl_proto: s(a.excl_proto), excl_port: s(a.excl_port)
		});
		return ok(`ok ${name}`);
	},
	'openont.portmap_del': natDel,
	'openont.dmz_del': natDel,
	'openont.portmap_enable': natToggle(1),
	'openont.portmap_disable': natToggle(0),
	'openont.dmz_enable': natToggle(1),
	'openont.dmz_disable': natToggle(0),
	'openont.ipgroup_set': (a) => {
		const id = s(a.id) || s(a.name).replace(/[^A-Za-z0-9_]/g, '_');
		if (!id) return fail('need id/name');
		const row = { id, name: s(a.name) || id, comment: s(a.comment), entries: list(a.entries) };
		const g = groups.find((x) => x.id === id);
		if (g) Object.assign(g, row);
		else groups.push(row);
		return ok(`ok ${id}`);
	},
	'openont.ipgroup_del': (a) => {
		const refs = redirects.filter((r) => r.src_group === s(a.id)).length;
		if (refs) return fail(`group ${s(a.id)} is referenced by ${refs} portmap(s); clear references first`);
		const i = groups.findIndex((g) => g.id === s(a.id));
		if (i >= 0) groups.splice(i, 1);
		return ok(`ok deleted ${s(a.id)}`);
	},

	'openont.page_offload': () => ({ offload: offload(), sqm: sqmList() }),
	'openont.offload_detect': offload,
	'openont.offload_set': (a) => {
		const mode = s(a.mode);
		if (mode === 'hardware') return fail('hardware offload not supported on this platform');
		if (mode !== 'off' && mode !== 'software') return fail('invalid mode (off|software|hardware)');
		offloadMode = mode;
		return ok(`ok mode=${mode}`);
	},
	'openont.sqm_list': sqmList,
	'openont.sqm_set': (a) => {
		if (!sqmList().devices.includes(s(a.interface))) return fail('Unknown interface');
		if (!/^\d{1,8}$/.test(s(a.download)) || !/^\d{1,8}$/.test(s(a.upload))) return fail('Speeds must be whole numbers in kbit/s');
		let q = sqm.find((x) => x.id === s(a.id));
		if (!q) sqm.push((q = { ...sqm[0], id: nid('cfg') }));
		for (const k of ['interface', 'download', 'upload', 'qdisc', 'script', 'linklayer', 'overhead'] as const) q[k] = s(a[k]) || q[k];
		q.enabled = s(a.enabled) === '1' ? '1' : '0';
		return { ok: true, id: q.id };
	},
	'openont.sqm_del': (a) => {
		const i = sqm.findIndex((x) => x.id === s(a.id));
		if (i < 0) return fail('Unknown queue');
		sqm.splice(i, 1);
		return ok();
	},

	'openont.page_dns': () => ({
		status: {
			...dns, accel_enabled: accel.accel_enabled, running: dns.enabled, listen_ok: dns.enabled,
			dnsmasq_yielded: dns.enabled, lan_ip: '192.168.1.1'
		},
		upstreams: { upstreams: sec.upstream },
		domains: { domains: sec.domain },
		filter: filterJson(),
		accel: accelJson()
	}),
	'openont.dns_set': (a) => {
		if (!/^\d+$/.test(s(a.port)) || s(a.port) === '0') return fail('invalid port');
		Object.assign(dns, {
			enabled: bool(a.enabled), port: +s(a.port), cache_size: +s(a.cache_size) || 4096, min_ttl: +s(a.min_ttl) || 0,
			max_ttl: +s(a.max_ttl) || 3600, serve_expired: bool(a.serve_expired), prefetch: bool(a.prefetch),
			response_mode: s(a.response_mode), speed_check: s(a.speed_check), ip_pref: s(a.ip_pref),
			block_mode: s(a.block_mode), log_size: +s(a.log_size) || 500,
			bogus: s(a.bogus).split(/[\n,\s]+/).filter(Boolean)
		});
		return ok();
	},
	'openont.dns_upstream_set': (a) => {
		if (!['udp', 'tcp', 'dot', 'doh'].includes(s(a.proto))) return fail('invalid protocol');
		if (!s(a.address)) return fail('address required');
		return upsert(
			'upstream',
			{ ...a, group: s(a.group) || 'default', port: s(a.port) || '53', doh_path: s(a.doh_path) || '/dns-query', enabled: s(a.enabled) || '1' },
			['name', 'group', 'proto', 'address', 'port', 'tls_host', 'doh_path', 'enabled'],
			['enabled']
		);
	},
	'openont.dns_domain_set': (a) =>
		s(a.pattern) ? upsert('domain', { ...a, group: s(a.group) || 'default' }, ['pattern', 'match', 'group', 'nftset']) : fail('pattern required'),
	'openont.dns_filter_set': (a) => (s(a.text) ? upsert('filter', a, ['text', 'client']) : fail('rule required')),
	'openont.dns_blocklist_set': (a) =>
		s(a.name) ? upsert('blocklist', { ...a, refresh: s(a.refresh) || '24h' }, ['name', 'url', 'enabled', 'refresh'], ['enabled']) : fail('name required'),
	'openont.dns_rewrite_set': (a) =>
		s(a.pattern) && s(a.value) ? upsert('rewrite', a, ['pattern', 'match', 'type', 'value']) : fail('pattern and value required'),
	'openont.dns_client_set': (a) => (s(a.address) ? upsert('client', a, ['address']) : fail('address required')),
	'openont.dns_accel_set': (a) =>
		s(a.domain) ? upsert('accel', { ...a, enabled: s(a.enabled) || '1' }, ['domain', 'enabled'], ['enabled']) : fail('domain required'),
	'openont.dns_accel_cfg': (a) => {
		const n = (k: string, lo: number, hi: number) => /^\d+$/.test(s(a[k])) && +s(a[k]) >= lo && +s(a[k]) <= hi;
		if (!n('ttl', 1, 64)) return fail('TTL must be 1-64');
		if (!n('ttl_delta', 0, 10)) return fail('TTL margin must be 0-10');
		if (!n('repeat', 1, 5)) return fail('repeat count must be 1-5');
		Object.assign(accel, {
			accel_enabled: bool(a.enabled), accel_fooling: s(a.fooling), accel_ttl_mode: s(a.ttl_mode), accel_ttl: +s(a.ttl),
			accel_ttl_delta: +s(a.ttl_delta), accel_repeat: +s(a.repeat), accel_fake_sni: s(a.fake_sni)
		});
		return ok();
	},
	...dnsDel,
	'openont.dns_log': (a) => {
		const kind = s(a.kind) || 'all';
		return { items: qlog().filter((x) => kind === 'all' || x.action === kind).slice(0, Number(a.limit) || 200) };
	},

	'openont.page_system': () => ({ info: sysInfo(), time: timeGet() }),
	'openont.sys_info': sysInfo,
	'openont.sys_time_get': timeGet,
	'openont.sys_time_set': (a) => {
		Object.assign(sys, { zonename: s(a.zonename), timezone: s(a.timezone), ntp_enabled: s(a.ntp_enabled), ntp_servers: list(a.ntp_servers) });
		return { ok: true };
	},
	'openont.sys_hostname_set': (a) => {
		if (!/^[A-Za-z0-9-]{1,63}$/.test(s(a.hostname))) return fail('Invalid hostname');
		sys.hostname = s(a.hostname);
		return { ok: true };
	},
	'openont.sys_password_set': (a) => (s(a['pass' + 'word']) ? { ok: true } : fail('Invalid password')),
	'openont.sys_log': sysLog,
	'openont.sys_backup': () => ({ ok: true, path: '/tmp/openont-backup.tar.gz', size: 18234 }),
	'openont.sys_backup_list': () => ({ files: ['/etc/config/network', '/etc/config/dhcp', '/etc/config/firewall', '/etc/config/openont-dns'] }),
	'openont.sys_restore': () => (uploaded ? { ok: true } : fail('No backup file uploaded')),
	'openont.sys_reboot': () => ({ ok: true }),
	'openont.sys_reset': () => ({ ok: true }),
	'openont.sys_upgrade_check': () =>
		uploaded
			? { size: uploaded, sha256: '9f2b6c1e0d4a7b3c5e8f1a2d4c6b8e0f1a3c5e7d9b1f3a5c7e9d1b3f5a7c9e1d', valid: true, message: '' }
			: fail('No firmware image uploaded'),
	'openont.sys_upgrade_apply': () => ({ ok: true }),

	// rpcd `file` object, used for uploads and the backup download
	'file.write': (a) => {
		const bytes = Math.floor((s(a.data).length * 3) / 4);
		uploaded = a.append ? uploaded + bytes : bytes;
		return {};
	},
	'file.read': () => ({ data: Buffer.from('OpenONT mock backup archive\n').toString('base64') })
};
