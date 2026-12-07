// SPDX-License-Identifier: GPL-2.0-only
// rpcd ucode plugin: the `openont` ubus object used by the web UI.
//
// Three kinds of method:
//   - in-process: status, overview, history, dpi_status, SQM and sys_*.
//     These read /proc, /sys, UCI and ubus directly and do not fork.
//   - bridged: everything else calls the existing OpenONT shell libraries
//     (the same ones the CLI tools use) with one `sh` per call, so behaviour
//     and output match the old plugin exactly.
//   - aggregates: page_* return a whole page in one call, live_* only the
//     fields that change while a page is open.
// Client strings only ever reach the shell as quoted positional arguments.

'use strict';

import * as fs from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';

const STATS_DIR = getenv('OPENONT_STATS_DIR') || '/tmp/openont-stats';
const HIST_FILE = getenv('OPENONT_HIST_FILE') || STATS_DIR + '/history.jsonl';
const MAP_FILE = getenv('OPENONT_IP_CLASS_MAP') || STATS_DIR + '/ip_class.map';
const LIB = '/usr/lib/openont';
const FIRMWARE = '/tmp/firmware.bin';
const BACKUP = '/tmp/backup.tar.gz';            // uploaded for restore
const BACKUP_OUT = '/tmp/openont-backup.tar.gz'; // created for download
const BUCKETS = [ 'http', 'video', 'game', 'download', 'file', 'im', 'common', 'other_app', 'speedtest', 'unknown' ];

const SOURCE =
	'. /usr/share/libubox/jshn.sh 2>/dev/null; ' +
	'for f in common role address dhcp port nat ipgroup offload pppoe stats-paths stats_rpc dns webui-rpc; do ' +
	'[ -f ' + LIB + '/$f.sh ] && . ' + LIB + '/$f.sh; done; ';

// --- small helpers ---------------------------------------------------------

function q(v) {
	return "'" + replace('' + v, /'/g, () => "'\\''") + "'";
}

// Old plugin read every argument through jsonfilter, i.e. as text.
function str(v) {
	if (v == null) return '';
	if (v === true) return '1';
	if (v === false) return '0';
	if (type(v) == 'array') return join(' ', map(v, str));
	return '' + v;
}

function words(v) {
	let list = type(v) == 'array' ? map(v, str) : split(trim(str(v)), /\s+/);
	return filter(list, (w) => length(w) > 0);
}

function num(v) {
	if (v == null || v === '') return 0;
	let n = +v;
	return n == n ? n : 0;
}

function parse(s) {
	if (s == null) return null;
	s = trim(s);
	if (!length(s)) return null;
	try {
		return json(s);
	} catch (e) {
		return null;
	}
}

function readTrim(path) {
	let s = fs.readfile(path);
	return s == null ? null : trim(s);
}

function fail(msg) {
	return { ok: false, error: msg };
}

function run(cmd, mergeStderr) {
	let p = fs.popen(cmd + (mergeStderr ? ' 2>&1' : ' 2>/dev/null'), 'r');
	if (!p) return { rc: 127, out: '' };
	let out = p.read('all') ?? '';
	let rc = p.close();
	return { rc: rc ?? 1, out: rtrim(out) };
}

function shcall(fn, args, mergeStderr) {
	return run('sh -c ' + q(SOURCE + fn + ' "$@"') + ' openont ' + join(' ', map(args ?? [], q)), mergeStderr);
}

// Same contract as the old rpc_call_wrap: JSON output is passed through,
// plain text becomes { ok, message } / { ok: false, error }.
function wrapped(fn, args) {
	let r = shcall(fn, args, true);
	if (r.rc == 0) {
		if (substr(r.out, 0, 1) == '{') {
			let j = parse(r.out);
			if (type(j) == 'object') return j;
		}
		return { ok: true, message: length(r.out) ? r.out : 'ok' };
	}
	return fail(length(r.out) ? r.out : 'error');
}

// Helpers that print JSON themselves (stderr is discarded, as before).
function direct(fn, args) {
	let r = shcall(fn, args, false);
	let j = parse(r.out);
	if (type(j) == 'object') return j;
	if (type(j) == 'array') return { items: j };
	if (r.rc == 0) return { ok: true, message: length(r.out) ? r.out : 'ok' };
	return fail(length(r.out) ? r.out : 'error');
}

let bus = null;
function ucall(object, method, args) {
	if (!bus) bus = connect();
	if (!bus) return null;
	return bus.call(object, method, args ?? {});
}

function countLines(path) {
	let s = fs.readfile(path);
	if (s == null) return 0;
	let n = 0;
	for (let l in split(s, '\n'))
		if (length(l)) n++;
	return n;
}

function procRunning(name) {
	let want = substr(name, 0, 15); // comm is truncated to 15 chars
	for (let d in (fs.lsdir('/proc') ?? [])) {
		if (!match(d, /^[0-9]+$/)) continue;
		if (readTrim('/proc/' + d + '/comm') == want) return true;
	}
	return false;
}

// --- system readings -------------------------------------------------------

let cpuPrev = null, cpuLast = 0;

function cpuSample() {
	let line = split(fs.readfile('/proc/stat', 512) ?? '', '\n')[0] ?? '';
	let f = split(trim(line), /\s+/);
	let total = 0;
	for (let i = 1; i < length(f) && i <= 10; i++) total += num(f[i]);
	return { idle: num(f[4]), total: total };
}

// Busy share since the previous call; the first call samples 150 ms apart
// like the old plugin did.
function cpuPercent() {
	let a = cpuPrev;
	if (!a) {
		a = cpuSample();
		sleep(150);
	}
	let b = cpuSample();
	cpuPrev = b;
	let dt = b.total - a.total, di = b.idle - a.idle;
	if (dt > 0) cpuLast = int(100 * (dt - di) / dt);
	return cpuLast;
}

function memPercent() {
	let total = 0, avail = 0;
	for (let l in split(fs.readfile('/proc/meminfo') ?? '', '\n')) {
		let m = match(l, /^(MemTotal|MemAvailable):\s+([0-9]+)/);
		if (!m) continue;
		if (m[1] == 'MemTotal') total = num(m[2]);
		else avail = num(m[2]);
	}
	return total > 0 ? 100 - int(100 * avail / total) : 0;
}

function rates() {
	let j = parse(fs.readfile(STATS_DIR + '/rates.json'));
	if (type(j) != 'object') return { rx: 0, tx: 0 };
	return { rx: int(num(j.rx_bps)), tx: int(num(j.tx_bps)) };
}

function hasDefaultRoute() {
	for (let l in split(fs.readfile('/proc/net/route') ?? '', '\n')) {
		let f = split(trim(l), /\s+/);
		if (length(f) > 7 && f[1] == '00000000' && f[7] == '00000000') return true;
	}
	return false;
}

function neighCount() {
	let n = 0, first = true;
	for (let l in split(fs.readfile('/proc/net/arp') ?? '', '\n')) {
		if (first) { first = false; continue; }
		let f = split(trim(l), /\s+/);
		if (length(f) >= 4 && f[2] != '0x0' && f[3] != '00:00:00:00:00:00') n++;
	}
	return n;
}

function uptimeSec() {
	return int(num(split(readTrim('/proc/uptime') ?? '0', ' ')[0]));
}

// --- roles (same rules as /usr/lib/openont/role.sh) ------------------------

function roles(c, want) {
	let out = [];
	c.foreach('network', 'interface', (s) => {
		let m = match(s['.name'], /^(lan|wan)([0-9]+)$/);
		if (!m) return;
		if (want && m[1] != want) return;
		if (substr(s.device ?? '', 0, 1) == '@') return; // legacy wanN6 companion
		push(out, { name: s['.name'], type: m[1], num: num(m[2]), sec: s });
	});
	return sort(out, (a, b) => a.type != b.type ? (a.type < b.type ? -1 : 1) : a.num - b.num);
}

function rolePorts(c, r) {
	let dev = r.sec.device ?? '';
	if (!length(dev) || substr(dev, 0, 1) == '@') return [];
	if (substr(dev, 0, 3) != 'br-') return [ dev ];
	let ports = null;
	c.foreach('network', 'device', (d) => {
		if (d.name == dev) {
			ports = d.ports ?? [];
			return false;
		}
	});
	if (ports == null) return [];
	return type(ports) == 'array' ? ports : words(ports);
}

function physicalDevices() {
	let out = [];
	for (let d in (fs.lsdir('/sys/class/net') ?? [])) {
		if (match(d, /^(lo$|br-|ifb|teql|gre|erspan|sit|tun|tap|veth|docker|virbr|wg|pppoe-|pppoa-|wlan|phy|wifi|ra[0-9]|rai|rax|apcli|wds|p2p|awdl|anpi)/))
			continue;
		let base = '/sys/class/net/' + d;
		if (fs.access(base + '/wireless') || fs.access(base + '/phy80211')) continue;
		if (fs.access(base + '/device') || match(d, /^(eth|en|em|p[0-9])/)) push(out, d);
	}
	return sort(out);
}

// Link state of one socket. carrier is unreadable while the device is
// administratively down; fall back to operstate, and say "unknown" rather
// than guess when neither answers.
function portLink(d) {
	let base = '/sys/class/net/' + d;
	let c = readTrim(base + '/carrier');
	if (c == '1') return 'up';
	if (c == '0') return 'down';
	let o = readTrim(base + '/operstate');
	if (o == 'up') return 'up';
	if (o == 'down' || o == 'lowerlayerdown' || o == 'notpresent') return 'down';
	return 'unknown';
}

// --- overview / status -----------------------------------------------------

let dhcpFree = 0;

function dhcpRemaining() {
	let j = direct('openont_dhcp_status_json', []);
	let n = 0;
	if (type(j.pools) == 'array')
		for (let p in j.pools) n += int(num(p.remaining));
	dhcpFree = n;
	return n;
}

function ifaceRow(c, r) {
	let st = r.st, ip = '';
	if (st && type(st['ipv4-address']) == 'array' && length(st['ipv4-address']))
		ip = st['ipv4-address'][0].address ?? '';
	return {
		name: r.name,
		device: r.sec.device ?? '',
		proto: r.sec.proto ?? '',
		up: !!(st && st.up),
		ip: ip,
		ports: join(' ', rolePorts(c, r))
	};
}

// full=false skips the one fork (DHCP pool sum) and reuses the last value;
// that is what live_overview polls every few seconds.
function overview(full) {
	let c = cursor(), rt = rates();
	let wans = roles(c, 'wan'), lans = roles(c, 'lan');
	let wanOk = false;

	for (let r in wans) {
		r.st = ucall('network.interface.' + r.name, 'status');
		if (r.st && r.st.up) wanOk = true;
	}
	if (!wanOk && hasDefaultRoute()) wanOk = true;
	for (let r in lans) r.st = ucall('network.interface.' + r.name, 'status');

	let hosts = countLines('/tmp/dhcp.leases');
	if (hosts == 0) hosts = neighCount();

	let ifaces = [];
	for (let r in wans) push(ifaces, ifaceRow(c, r));
	for (let r in lans) push(ifaces, ifaceRow(c, r));

	// One row per physical socket, with its own carrier. The interface's
	// up/down says nothing about whether a cable is plugged into a given port.
	let owner = {};
	for (let r in wans) for (let p in rolePorts(c, r)) owner[p] = { role: r.name, kind: 'wan' };
	for (let r in lans) for (let p in rolePorts(c, r)) if (!owner[p]) owner[p] = { role: r.name, kind: 'lan' };
	let ports = [], seen = {};
	for (let d in physicalDevices()) {
		let o = owner[d];
		seen[d] = true;
		push(ports, { port: d, role: o ? o.role : '', kind: o ? o.kind : 'free', link: portLink(d) });
	}
	for (let d in sort(keys(owner)))
		if (!seen[d]) push(ports, { port: d, role: owner[d].role, kind: owner[d].kind, link: portLink(d) });

	return {
		hostname: c.get_first('system', 'system', 'hostname') ?? 'OpenONT',
		wan_connected: wanOk,
		uptime_sec: uptimeSec(),
		rx_bps: rt.rx,
		tx_bps: rt.tx,
		hosts: hosts,
		connections: int(num(readTrim('/proc/sys/net/netfilter/nf_conntrack_count'))),
		wired: hosts,
		wan_enabled: length(wans),
		lan_enabled: length(lans),
		dhcp_remaining: full ? dhcpRemaining() : dhcpFree,
		cpu: cpuPercent(),
		mem: memPercent(),
		interfaces: ifaces,
		ports: ports
	};
}

function status() {
	let rt = rates();
	return { cpu: cpuPercent(), mem: memPercent(), rx_bps: rt.rx, tx_bps: rt.tx };
}

// --- stats history / DPI (same output as stats_rpc.sh) ---------------------

function history(window) {
	let win = int(num(window));
	if (index([ 30, 60, 1440 ], win) < 0) win = 30;
	let now = time(), cut = now - win * 60, rcut = now - 300, oldest = 0;
	let sums = {}, points = [];
	for (let k in BUCKETS) sums[k] = 0;

	let fh = fs.open(HIST_FILE, 'r');
	if (fh) {
		for (let l = fh.read('line'); l != null && length(l); l = fh.read('line')) {
			let j = parse(l);
			if (type(j) != 'object') continue;
			let t = int(num(j.t));
			if (t <= 0) continue;
			if (oldest == 0 || t < oldest) oldest = t;
			if (t < cut) continue;
			for (let k in BUCKETS) sums[k] += int(num(j[k]));
			if (t >= rcut) push(points, { t: t, rx_bps: int(num(j.rx_bps)), tx_bps: int(num(j.tx_bps)) });
		}
		fh.close();
	}

	let avail = oldest > 0 && now > oldest ? now - oldest : 0;
	let eff = 0;
	if (avail > 0) {
		let m = int((avail + 59) / 60);
		eff = m < win ? m : win;
		if (eff < 1) eff = 1;
	}

	let total = 0;
	for (let k in BUCKETS) total += sums[k];
	let cr = 0, ur = 0;
	if (total > 0) {
		cr = int((total - sums.unknown) * 100 / total);
		ur = int(sums.unknown * 100 / total);
		if (cr < 0) cr = 0;
	}

	let meta = { classifier: 'payload-dpi', classified_ratio: cr, unknown_ratio: ur, total_bytes: total };
	let raw = fs.readfile(STATS_DIR + '/dpi_meta.json');
	if (raw != null) meta.dpi_raw = replace(raw, /\n/g, '');

	return {
		window: win, unit: 'bytes', available_sec: avail, oldest_t: oldest,
		effective_window: eff, points: points, apps: sums, meta: meta
	};
}

function lastLine(path) {
	let st = fs.stat(path);
	if (!st || !st.size) return null;
	let fh = fs.open(path, 'r');
	if (!fh) return null;
	if (st.size > 4096) fh.seek(st.size - 4096);
	let s = fh.read('all');
	fh.close();
	let ls = filter(split(s ?? '', '\n'), (x) => length(trim(x)) > 0);
	return length(ls) ? ls[length(ls) - 1] : null;
}

function dpiStatus() {
	let meta = parse(fs.readfile(STATS_DIR + '/dpi_meta.json'));
	if (type(meta) != 'object') meta = {};
	let engine = meta.engine ?? 'payload-dpi';
	let running = meta.running === true || meta.running == 1 || procRunning('openont-dpi');

	let last = parse(lastLine(HIST_FILE));
	let total = 0, unknown = 0;
	if (type(last) == 'object') {
		for (let k in BUCKETS) total += int(num(last[k]));
		unknown = int(num(last.unknown));
	}
	let classified = total - unknown;
	if (classified < 0) classified = 0;

	return {
		classifier: engine,
		engine: engine,
		dpi_running: !!running,
		classify_running: procRunning('openont-classify'),
		dpi_mode: meta.mode ?? 'sample',
		flows_seen: int(num(meta.flows_seen)),
		flows_classified: int(num(meta.flows_classified)),
		queue_pkts: int(num(meta.queue_pkts)),
		queue_drops: int(num(meta.queue_drops)),
		queue_num: meta.queue_num != null ? int(num(meta.queue_num)) : 10,
		flow_entries: countLines(STATS_DIR + '/flow.class'),
		map_entries: countLines(MAP_FILE),
		dns_log_ok: !!fs.access(STATS_DIR + '/dns.log'),
		classified_ratio: total > 0 ? int(classified * 100 / total) : 0,
		unknown_ratio: total > 0 ? int(unknown * 100 / total) : 0,
		last_sample_total: total,
		binary_present: !!fs.access('/usr/sbin/openont-dpi', 'x')
	};
}

// --- SQM (sqm-scripts UCI) -------------------------------------------------

const SQM_QDISC = [ 'cake', 'fq_codel' ];
const SQM_SCRIPT = [ 'piece_of_cake.qos', 'layer_cake.qos', 'simple.qos', 'simplest.qos' ];
const SQM_LINK = [ 'none', 'ethernet', 'atm' ];

function sqmList() {
	let c = cursor(), out = [];
	c.foreach('sqm', 'queue', (s) => {
		push(out, {
			id: s['.name'],
			enabled: s.enabled ?? '0',
			interface: s.interface ?? '',
			download: s.download ?? '0',
			upload: s.upload ?? '0',
			qdisc: s.qdisc ?? 'cake',
			script: s.script ?? 'piece_of_cake.qos',
			linklayer: s.linklayer ?? 'none',
			overhead: s.overhead ?? '0'
		});
	});
	let devs = physicalDevices();
	for (let d in (fs.lsdir('/sys/class/net') ?? []))
		if (match(d, /^pppoe-/)) push(devs, d);
	return { queues: out, devices: devs };
}

function sqmApply(c) {
	c.commit('sqm');
	let r = run('/etc/init.d/sqm restart', true);
	return r.rc == 0 ? { ok: true } : fail(length(r.out) ? r.out : 'sqm restart failed');
}

function sqmSet(a) {
	let iface = str(a.interface), dl = str(a.download), ul = str(a.upload);
	let qdisc = str(a.qdisc) || 'cake', script = str(a.script) || 'piece_of_cake.qos';
	let link = str(a.linklayer) || 'none', oh = str(a.overhead) || '0';
	if (!match(iface, /^[A-Za-z0-9._-]{1,15}$/) || !fs.access('/sys/class/net/' + iface))
		return fail('Unknown interface');
	if (!match(dl, /^[0-9]{1,8}$/) || !match(ul, /^[0-9]{1,8}$/))
		return fail('Speeds must be whole numbers in kbit/s');
	if (index(SQM_QDISC, qdisc) < 0 || index(SQM_SCRIPT, script) < 0 || index(SQM_LINK, link) < 0)
		return fail('Invalid queue setting');
	if (!match(oh, /^[0-9]{1,3}$/) || num(oh) > 256)
		return fail('Overhead must be 0-256 bytes');

	if (!fs.access('/etc/config/sqm')) fs.writefile('/etc/config/sqm', '');
	let c = cursor();
	let id = str(a.id);
	if (!match(id, /^[A-Za-z0-9_]+$/) || c.get('sqm', id) != 'queue') id = c.add('sqm', 'queue');
	if (!id) return fail('Cannot create queue');
	c.set('sqm', id, 'enabled', str(a.enabled) == '1' ? '1' : '0');
	c.set('sqm', id, 'interface', iface);
	c.set('sqm', id, 'download', dl);
	c.set('sqm', id, 'upload', ul);
	c.set('sqm', id, 'qdisc', qdisc);
	c.set('sqm', id, 'script', script);
	c.set('sqm', id, 'linklayer', link);
	c.set('sqm', id, 'overhead', oh);
	let res = sqmApply(c);
	if (res.ok) res.id = id;
	return res;
}

function sqmDel(a) {
	let id = str(a.id), c = cursor();
	if (!match(id, /^[A-Za-z0-9_]+$/) || c.get('sqm', id) != 'queue') return fail('Unknown queue');
	c.delete('sqm', id);
	return sqmApply(c);
}

// --- system ----------------------------------------------------------------

function systemSid(c) {
	let sid = null;
	c.foreach('system', 'system', (s) => {
		sid = s['.name'];
		return false;
	});
	return sid;
}

function sysInfo() {
	let b = ucall('system', 'board') ?? {}, i = ucall('system', 'info') ?? {};
	let c = cursor();
	return {
		hostname: c.get_first('system', 'system', 'hostname') ?? b.hostname ?? 'OpenONT',
		model: b.model ?? '',
		board: b.board_name ?? '',
		system: b.system ?? '',
		kernel: b.kernel ?? '',
		release: b.release ?? {},
		localtime: i.localtime ?? time(),
		uptime: i.uptime ?? uptimeSec(),
		load: i.load ?? [],
		memory: i.memory ?? {},
		root: i.root ?? {},
		tmp: i.tmp ?? {}
	};
}

function timeGet() {
	let c = cursor(), sid = systemSid(c), i = ucall('system', 'info') ?? {};
	let servers = c.get('system', 'ntp', 'server') ?? [];
	return {
		utc: time(),
		localtime: i.localtime ?? time(),
		zonename: (sid && c.get('system', sid, 'zonename')) ?? 'UTC',
		timezone: (sid && c.get('system', sid, 'timezone')) ?? 'UTC0',
		ntp_enabled: c.get('system', 'ntp', 'enabled') ?? '1',
		ntp_servers: type(servers) == 'array' ? servers : [ servers ]
	};
}

function timeSet(a) {
	let zn = str(a.zonename), tz = str(a.timezone), en = str(a.ntp_enabled) == '0' ? '0' : '1';
	let servers = words(a.ntp_servers), t = str(a.time);
	if (!match(zn, /^[A-Za-z0-9_+\/-]{1,64}$/) || !match(tz, /^[A-Za-z0-9<>+,.:\/-]{1,64}$/))
		return fail('Invalid time zone');
	for (let s in servers)
		if (!match(s, /^[A-Za-z0-9.:-]{1,253}$/)) return fail('Invalid NTP server: ' + s);
	if (length(t) && !match(t, /^[0-9]{9,11}$/)) return fail('Invalid time');

	let c = cursor(), sid = systemSid(c);
	if (!sid) return fail('No system section');
	c.set('system', sid, 'zonename', zn);
	c.set('system', sid, 'timezone', tz);
	if (c.get('system', 'ntp') != 'timeserver') c.set('system', 'ntp', 'timeserver');
	c.set('system', 'ntp', 'enabled', en);
	if (length(servers)) c.set('system', 'ntp', 'server', servers);
	else c.delete('system', 'ntp', 'server');
	c.commit('system');

	let cmd = '/etc/init.d/system reload; /etc/init.d/sysntpd restart';
	if (length(t) && en == '0') cmd = 'date -s @' + t + ' >/dev/null; ' + cmd;
	run(cmd, true);
	return { ok: true };
}

function passwordSet(a) {
	let pw = str(a.password);
	if (!length(pw) || length(pw) > 256 || match(pw, /[\r\n]/)) return fail('Invalid password');
	let p = fs.popen('passwd root >/dev/null 2>&1', 'w');
	if (!p) return fail('Cannot run passwd');
	p.write(pw + '\n' + pw + '\n');
	return p.close() == 0 ? { ok: true } : fail('passwd failed');
}

function hostnameSet(a) {
	let h = str(a.hostname);
	if (!match(h, /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/)) return fail('Invalid hostname');
	let c = cursor(), sid = systemSid(c);
	if (!sid) return fail('No system section');
	c.set('system', sid, 'hostname', h);
	c.commit('system');
	run('/etc/init.d/system reload', true);
	return { ok: true };
}

function sysLog(a) {
	let n = int(num(a.lines));
	if (n < 10 || n > 2000) n = 200;
	let r = str(a.kind) == 'kernel' ? run('dmesg | tail -n ' + n, true) : run('logread -l ' + n, true);
	return { log: r.out };
}

function later(cmd) {
	// Detach so the HTTP reply goes out before the device goes down.
	run('(sleep 2; ' + cmd + ') >/dev/null 2>&1 </dev/null &', false);
	return { ok: true };
}

function upgradeCheck() {
	let st = fs.stat(FIRMWARE);
	if (!st) return fail('No firmware image uploaded');
	let r = run('sha256sum ' + FIRMWARE + '; sysupgrade -T ' + FIRMWARE + ' 2>&1; echo "rc=$?"', false);
	let ls = split(r.out, '\n');
	let m = match(ls[length(ls) - 1] ?? '', /^rc=([0-9]+)$/);
	let msg = join('\n', slice(ls, 1, length(ls) - 1));
	return {
		size: st.size,
		sha256: split(ls[0] ?? '', ' ')[0] ?? '',
		valid: !!(m && m[1] == '0'),
		message: msg
	};
}

function upgradeApply(a) {
	if (!fs.stat(FIRMWARE)) return fail('No firmware image uploaded');
	return later('sysupgrade ' + (str(a.keep) == '0' ? '-n ' : '') + FIRMWARE);
}

function backupList() {
	let r = run('sysupgrade -l', false);
	return { files: filter(split(r.out, '\n'), (l) => length(l) > 0) };
}

// Writes the archive the browser then fetches with file.read.
function backupCreate() {
	let r = run('sysupgrade -b ' + BACKUP_OUT, true);
	let st = fs.stat(BACKUP_OUT);
	if (r.rc != 0 || !st) return fail(length(r.out) ? r.out : 'backup failed');
	return { ok: true, path: BACKUP_OUT, size: st.size };
}

function restore() {
	if (!fs.stat(BACKUP)) return fail('No backup file uploaded');
	if (run('tar -tzf ' + BACKUP + ' >/dev/null', false).rc != 0) return fail('Not a valid backup archive');
	return later('sysupgrade -r ' + BACKUP + ' && reboot');
}

// --- method table ----------------------------------------------------------

function M(args, fn) {
	return { args: args, call: (req) => fn(req.args ?? {}) };
}

const S = '';

const methods = {
	// in-process
	status: M({}, () => status()),
	overview: M({}, () => overview(true)),
	history: M({ window: 30 }, (a) => history(a.window)),
	dpi_status: M({}, () => dpiStatus()),

	// interfaces / DHCP
	iface_status: M({}, () => direct('rpc_iface_status', [])),
	iface_create: M({ type: S, ports: [], proto: S }, (a) =>
		wrapped('openont_port_create', [ str(a.type), ...words(a.ports), ...(length(str(a.proto)) ? [ str(a.proto) ] : []) ])),
	iface_ports: M({ role: S, ports: [] }, (a) => wrapped('openont_port_set', [ str(a.role), ...words(a.ports) ])),
	iface_delete: M({ role: S }, (a) => wrapped('openont_port_del', [ str(a.role) ])),
	iface_proto: M({ role: S, proto: S, ipaddr: S, gateway: S, dns: [], username: S, password: S }, (a) =>
		wrapped('rpc_iface_proto', [ str(a.role), str(a.proto), str(a.ipaddr), str(a.gateway),
			join(' ', words(a.dns)), str(a.username), str(a.password) ])),
	dhcp_status: M({}, () => direct('openont_dhcp_status_json', [])),
	dhcp_leases: M({}, () => direct('openont_dhcp_leases_json', [])),
	dhcp_pool_set: M({ role: S, enabled: S, start: S, limit: S, leasetime: S }, (a) =>
		wrapped('openont_dhcp_pool', [ str(a.role), str(a.enabled), str(a.start), str(a.limit), str(a.leasetime) ])),
	dhcp_static_set: M({ id: S, mac: S, ip: S, name: S }, (a) =>
		wrapped('openont_dhcp_static_set', [ str(a.id), str(a.mac), str(a.ip), str(a.name) ])),
	dhcp_static_del: M({ id: S }, (a) => wrapped('openont_dhcp_static_del', [ str(a.id) ])),

	// IP groups / NAT
	ipgroup_list: M({}, () => direct('openont_ipgroup_status_json', [])),
	ipgroup_set: M({ id: S, name: S, comment: S, entries: [] }, (a) =>
		wrapped('openont_ipgroup_set', [ str(a.id), str(a.name), str(a.comment), ...words(a.entries) ])),
	ipgroup_del: M({ id: S }, (a) => wrapped('openont_ipgroup_del', [ str(a.id) ])),
	portmap_list: M({}, () => direct('openont_nat_list_json', [ 'portmap' ])),
	portmap_add: M({ name: S, dest_ip: S, dest_port: S, proto: S, src_dport: S, src_group: S, enabled: S }, (a) =>
		wrapped('openont_nat_portmap_add', [ str(a.name), str(a.dest_ip), str(a.dest_port), str(a.proto),
			str(a.src_dport), str(a.src_group), str(a.enabled) ])),
	portmap_del: M({ name: S }, (a) => wrapped('openont_nat_del', [ str(a.name) ])),
	portmap_enable: M({ name: S }, (a) => wrapped('openont_nat_set_enabled', [ str(a.name), '1' ])),
	portmap_disable: M({ name: S }, (a) => wrapped('openont_nat_set_enabled', [ str(a.name), '0' ])),
	dmz_list: M({}, () => direct('openont_nat_list_json', [ 'dmz' ])),
	dmz_add: M({ name: S, dest_ip: S, enabled: S, excl_proto: S, excl_port: S }, (a) =>
		wrapped('openont_nat_dmz_add', [ str(a.name), str(a.dest_ip), str(a.enabled), str(a.excl_proto), str(a.excl_port) ])),
	dmz_del: M({ name: S }, (a) => wrapped('openont_nat_del', [ str(a.name) ])),
	dmz_enable: M({ name: S }, (a) => wrapped('openont_nat_set_enabled', [ str(a.name), '1' ])),
	dmz_disable: M({ name: S }, (a) => wrapped('openont_nat_set_enabled', [ str(a.name), '0' ])),

	// offload / PPPoE
	offload_detect: M({}, () => direct('openont_offload_detect_json', [])),
	offload_status: M({}, () => direct('openont_offload_detect_json', [])),
	offload_set: M({ mode: S }, (a) => wrapped('openont_offload_set', [ str(a.mode) ])),
	pppoe_dial: M({ iface: S }, (a) => wrapped('openont_pppoe_dial', [ str(a.iface) ])),
	pppoe_hangup: M({ iface: S }, (a) => wrapped('openont_pppoe_hangup', [ str(a.iface) ])),
	pppoe_redial: M({ iface: S }, (a) => wrapped('openont_pppoe_redial', [ str(a.iface) ])),

	// DNS
	dns_status: M({}, () => direct('openont_dns_status_json', [])),
	dns_set: M({ enabled: S, port: S, cache_size: S, min_ttl: S, max_ttl: S, serve_expired: S, prefetch: S,
		response_mode: S, speed_check: S, ip_pref: S, block_mode: S, log_size: S, bogus: S }, (a) =>
		direct('openont_dns_set', map([ 'enabled', 'port', 'cache_size', 'min_ttl', 'max_ttl', 'serve_expired',
			'prefetch', 'response_mode', 'speed_check', 'ip_pref', 'block_mode', 'log_size', 'bogus' ], (k) => str(a[k])))),
	dns_upstream_list: M({}, () => direct('openont_dns_upstream_list_json', [])),
	dns_upstream_set: M({ id: S, name: S, group: S, proto: S, address: S, port: S, tls_host: S, doh_path: S, enabled: S }, (a) =>
		direct('openont_dns_upstream_set', map([ 'id', 'name', 'group', 'proto', 'address', 'port', 'tls_host',
			'doh_path', 'enabled' ], (k) => str(a[k])))),
	dns_domain_list: M({}, () => direct('openont_dns_domain_list_json', [])),
	dns_domain_set: M({ id: S, pattern: S, match: S, group: S, nftset: S }, (a) =>
		direct('openont_dns_domain_set', [ str(a.id), str(a.pattern), str(a.match), str(a.group), str(a.nftset) ])),
	dns_filter_list: M({}, () => direct('openont_dns_filter_list_json', [])),
	dns_filter_set: M({ id: S, text: S, client: S }, (a) =>
		direct('openont_dns_filter_set', [ str(a.id), str(a.text), str(a.client) ])),
	dns_blocklist_list: M({}, () => direct('openont_dns_blocklist_list_json', [])),
	dns_blocklist_set: M({ id: S, name: S, url: S, enabled: S, refresh: S }, (a) =>
		direct('openont_dns_blocklist_set', [ str(a.id), str(a.name), str(a.url), str(a.enabled), str(a.refresh) ])),
	dns_rewrite_list: M({}, () => direct('openont_dns_rewrite_list_json', [])),
	dns_rewrite_set: M({ id: S, pattern: S, match: S, type: S, value: S }, (a) =>
		direct('openont_dns_rewrite_set', [ str(a.id), str(a.pattern), str(a.match), str(a.type), str(a.value) ])),
	dns_client_list: M({}, () => direct('openont_dns_client_list_json', [])),
	dns_client_set: M({ id: S, address: S }, (a) => direct('openont_dns_client_set', [ str(a.id), str(a.address) ])),
	dns_accel_list: M({}, () => direct('openont_dns_accel_list_json', [])),
	dns_accel_set: M({ id: S, domain: S, enabled: S }, (a) =>
		direct('openont_dns_accel_set', [ str(a.id), str(a.domain), str(a.enabled) ])),
	dns_accel_cfg: M({ enabled: S, fooling: S, ttl_mode: S, ttl: S, ttl_delta: S, repeat: S, fake_sni: S }, (a) =>
		direct('openont_dns_accel_cfg', map([ 'enabled', 'fooling', 'ttl_mode', 'ttl', 'ttl_delta', 'repeat', 'fake_sni' ],
			(k) => str(a[k])))),
	dns_log: M({ limit: S, kind: S }, (a) => direct('openont_dns_log_json', [ str(a.limit), str(a.kind) ])),
	// All DNS section deletes share one helper, as in the old plugin.
	dns_upstream_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),
	dns_domain_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),
	dns_filter_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),
	dns_blocklist_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),
	dns_rewrite_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),
	dns_client_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),
	dns_accel_del: M({ id: S }, (a) => direct('openont_dns_section_del', [ str(a.id) ])),

	// SQM
	sqm_list: M({}, () => sqmList()),
	sqm_set: M({ id: S, enabled: S, interface: S, download: S, upload: S, qdisc: S, script: S, linklayer: S, overhead: S },
		(a) => sqmSet(a)),
	sqm_del: M({ id: S }, (a) => sqmDel(a)),

	// system
	sys_info: M({}, () => sysInfo()),
	sys_password_set: M({ password: S }, (a) => passwordSet(a)),
	sys_hostname_set: M({ hostname: S }, (a) => hostnameSet(a)),
	sys_time_get: M({}, () => timeGet()),
	sys_time_set: M({ zonename: S, timezone: S, ntp_enabled: S, ntp_servers: [], time: S }, (a) => timeSet(a)),
	sys_log: M({ lines: 200, kind: S }, (a) => sysLog(a)),
	sys_reboot: M({}, () => later('reboot')),
	sys_reset: M({}, () => later('firstboot -y && reboot')),
	sys_backup: M({}, () => backupCreate()),
	sys_backup_list: M({}, () => backupList()),
	sys_restore: M({}, () => restore()),
	sys_upgrade_check: M({}, () => upgradeCheck()),
	sys_upgrade_apply: M({ keep: S }, (a) => upgradeApply(a)),

	// one call per page / live fields
	page_overview: M({ window: 30 }, (a) => ({ overview: overview(true), history: history(a.window) })),
	live_overview: M({}, () => overview(false)),
	page_dpi: M({ window: 30 }, (a) => ({ status: dpiStatus(), history: history(a.window) })),
	live_dpi: M({}, () => dpiStatus()),
	page_network: M({}, () => direct('webui_page_network', [])),
	page_nat: M({}, () => direct('webui_page_nat', [])),
	page_dns: M({}, () => direct('webui_page_dns', [])),
	page_offload: M({}, () => ({ offload: direct('openont_offload_detect_json', []), sqm: sqmList() })),
	page_system: M({}, () => ({ info: sysInfo(), time: timeGet() }))
};

return { openont: methods };
