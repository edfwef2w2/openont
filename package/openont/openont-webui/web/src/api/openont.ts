// Typed wrappers for the `openont` rpcd object (files/usr/share/rpcd/ucode/
// openont.uc). Argument types must match the plugin's `args` declarations:
// rpcd rejects a call whose argument has a different JSON type, so flags are
// sent as '1' / '0' strings and lists as arrays.
import { call } from './ubus';

export type Ok = { ok?: boolean; message?: string };
const o = <T = Ok>(method: string, params: object = {}) => call<T>('openont', method, params);
const flag = (b: boolean) => (b ? '1' : '0');

// --- status / overview -------------------------------------------------------

export type Iface = { name: string; device: string; proto: string; up: boolean; ip: string; ports: string };

/** One physical socket with its own carrier; `kind: 'free'` when no network owns it. */
export type PortState = { port: string; role: string; kind: 'wan' | 'lan' | 'free'; link: 'up' | 'down' | 'unknown' };

export type Overview = {
	hostname: string;
	wan_connected: boolean;
	uptime_sec: number;
	rx_bps: number;
	tx_bps: number;
	hosts: number;
	connections: number;
	wired: number;
	wan_enabled: number;
	lan_enabled: number;
	dhcp_remaining: number;
	cpu: number;
	mem: number;
	interfaces: Iface[];
	/** Absent on firmware older than this UI. */
	ports?: PortState[];
};

export type HistoryPoint = { t: number; tx_bps: number; rx_bps: number };
export type History = {
	window?: number;
	points?: HistoryPoint[];
	apps?: Record<string, number>;
	effective_window?: number;
	available_sec?: number;
	meta?: { classified_ratio?: number; unknown_ratio?: number; total_bytes?: number };
};

export type Status = { cpu: number; mem: number; rx_bps: number; tx_bps: number };

export type DpiStatus = {
	engine: string;
	dpi_running: boolean;
	classify_running: boolean;
	dpi_mode: string;
	flows_seen: number;
	flows_classified: number;
	queue_pkts: number;
	queue_drops: number;
	queue_num: number;
	flow_entries: number;
	map_entries: number;
	dns_log_ok: boolean;
	classified_ratio: number;
	unknown_ratio: number;
	last_sample_total: number;
	binary_present: boolean;
};

// --- interfaces / DHCP -------------------------------------------------------

export type Link = { name: string; link: 'up' | 'down'; speed: string; duplex: string; mac: string };
export type Physical = { netdev: string; role: string; free: boolean; port: Link };

export type Pool = {
	role: string;
	cidr: string;
	enabled: boolean;
	start: string;
	limit: string;
	leasetime: string;
	first: string;
	last: string;
	used: number;
	remaining: number;
};

export type RoleState = {
	name: string;
	proto: string;
	device: string;
	username: string;
	up: boolean;
	pending: boolean;
	ipv4: string;
	l3_device: string;
	uptime: number;
	error: string;
};

export type Role = {
	name: string;
	type: 'lan' | 'wan';
	proto: string;
	ipaddr: string;
	gateway: string;
	dns: string;
	username: string;
	has_password: boolean;
	ports: Link[];
	dhcp?: Pool;
	state: RoleState;
};

export type IfaceStatus = {
	physical: Physical[];
	next: { lan: string; wan: string };
	roles: Role[];
	stats: { total: number; free: number; lan: number; wan: number };
};

export type StaticLease = { id: string; name: string; mac: string; ip: string; role: string };
export type DhcpStatus = { pools: Pool[]; static: StaticLease[] };
export type Lease = { ip: string; mac: string; hostname: string; remaining: number; role: string; static: boolean };

// --- NAT ---------------------------------------------------------------------

export type NatItem = {
	name: string;
	kind: string;
	proto: string;
	dest_ip: string;
	dest_port: string;
	src_dport: string;
	enabled: number | boolean;
	src_group: string;
	excl_proto: string;
	excl_port: string;
};
export type IpGroup = { id: string; name: string; comment: string; refs: number; entries: string[] };

// --- offload / SQM -------------------------------------------------------------

export type Offload = {
	arch: string;
	software_supported: boolean;
	hardware_supported: boolean;
	current: string;
	recommend: string;
	warnings: string[];
};

export type SqmQueue = {
	id: string;
	enabled: string;
	interface: string;
	download: string;
	upload: string;
	qdisc: string;
	script: string;
	linklayer: string;
	overhead: string;
};
export type SqmList = { queues: SqmQueue[]; devices: string[] };

// --- DNS -----------------------------------------------------------------------

export type DnsStatus = {
	enabled: boolean;
	port: number;
	cache_size: number;
	min_ttl: number;
	max_ttl: number;
	serve_expired: boolean;
	prefetch: boolean;
	response_mode: string;
	speed_check: string;
	ip_pref: string;
	block_mode: string;
	log_size: number;
	accel_enabled: boolean;
	running: boolean;
	listen_ok: boolean;
	dnsmasq_yielded: boolean;
	lan_ip: string;
	bogus: string[];
};

export type Upstream = {
	id: string;
	name: string;
	group: string;
	proto: string;
	address: string;
	port: string;
	tls_host: string;
	doh_path: string;
	enabled: boolean;
};
export type DomainRule = { id: string; pattern: string; match: string; group: string; nftset: string };
export type FilterRule = { id: string; text: string; client: string };
export type Blocklist = { id: string; name: string; url: string; refresh: string; enabled: boolean };
export type Rewrite = { id: string; pattern: string; match: string; type: string; value: string };
export type DnsClient = { id: string; address: string };
export type DnsFilter = { rules: FilterRule[]; blocklists: Blocklist[]; rewrites: Rewrite[]; clients: DnsClient[] };

export type Accel = {
	accel_enabled: boolean;
	accel_fooling: string;
	accel_ttl_mode: string;
	accel_ttl: number;
	accel_ttl_delta: number;
	accel_repeat: number;
	accel_fake_sni: string;
	desync: { running: boolean; hellos: number; fakes: number; auto_ttl: number; fixed_ttl: number; errors: number };
	domains: { id: string; domain: string; enabled: boolean }[];
};

export type DnsLogItem = { time: string; client: string; name: string; qtype: string; action: string; detail: string };

export type DnsPage = {
	status: DnsStatus;
	upstreams: { upstreams: Upstream[] };
	domains: { domains: DomainRule[] };
	filter: DnsFilter;
	accel: Accel;
};

// --- system --------------------------------------------------------------------

export type SysInfo = {
	hostname: string;
	model: string;
	board: string;
	system: string;
	kernel: string;
	release: { distribution?: string; version?: string; revision?: string; description?: string };
	localtime: number;
	uptime: number;
	load: number[];
	memory: { total?: number; free?: number; available?: number; buffered?: number; cached?: number };
	root: { total?: number; used?: number; avail?: number };
	tmp: { total?: number; used?: number; avail?: number };
};

export type SysTime = {
	utc: number;
	localtime: number;
	zonename: string;
	timezone: string;
	ntp_enabled: string;
	ntp_servers: string[];
};

export type UpgradeCheck = { size: number; sha256: string; valid: boolean; message: string };

// --- calls ---------------------------------------------------------------------

export const rpc = {
	status: () => o<Status>('status'),
	overview: () => o<Overview>('overview'),
	history: (window: number) => o<History>('history', { window }),
	pageOverview: (window: number) => o<{ overview: Overview; history: History }>('page_overview', { window }),
	liveOverview: () => o<Overview>('live_overview'),
	pageDpi: (window: number) => o<{ status: DpiStatus; history: History }>('page_dpi', { window }),
	liveDpi: () => o<DpiStatus>('live_dpi'),

	pageNetwork: () =>
		o<{ iface: IfaceStatus; dhcp: DhcpStatus; leases: { leases: Lease[] } }>('page_network'),
	ifaceCreate: (type: 'lan' | 'wan', ports: string[], proto = '') => o('iface_create', { type, ports, proto }),
	ifacePorts: (role: string, ports: string[]) => o('iface_ports', { role, ports }),
	ifaceDelete: (role: string) => o('iface_delete', { role }),
	ifaceProto: (p: {
		role: string;
		proto: string;
		ipaddr?: string;
		gateway?: string;
		dns?: string[];
		username?: string;
		password?: string;
	}) =>
		o('iface_proto', {
			role: p.role,
			proto: p.proto,
			ipaddr: p.ipaddr ?? '',
			gateway: p.gateway ?? '',
			dns: p.dns ?? [],
			username: p.username ?? '',
			password: p.password ?? ''
		}),
	pppoe: (action: 'dial' | 'hangup' | 'redial', iface: string) => o('pppoe_' + action, { iface }),

	dhcpPoolSet: (role: string, enabled: boolean, start: string, limit: string, leasetime: string) =>
		o('dhcp_pool_set', { role, enabled: flag(enabled), start, limit, leasetime }),
	dhcpStaticSet: (p: { id: string; mac: string; ip: string; name: string }) => o('dhcp_static_set', p),
	dhcpStaticDel: (id: string) => o('dhcp_static_del', { id }),

	pageNat: () =>
		o<{ portmap: { items: NatItem[] }; dmz: { items: NatItem[] }; ipgroups: { groups: IpGroup[] } }>('page_nat'),
	portmapAdd: (p: {
		name: string;
		dest_ip: string;
		dest_port: string;
		proto: string;
		src_dport: string;
		src_group: string;
		enabled: boolean;
	}) => o('portmap_add', { ...p, enabled: flag(p.enabled) }),
	portmapDel: (name: string) => o('portmap_del', { name }),
	portmapToggle: (name: string, on: boolean) => o(on ? 'portmap_enable' : 'portmap_disable', { name }),
	dmzAdd: (p: { name: string; dest_ip: string; enabled: boolean; excl_proto: string; excl_port: string }) =>
		o('dmz_add', { ...p, enabled: flag(p.enabled) }),
	dmzDel: (name: string) => o('dmz_del', { name }),
	dmzToggle: (name: string, on: boolean) => o(on ? 'dmz_enable' : 'dmz_disable', { name }),
	ipgroupSet: (p: { id: string; name: string; comment: string; entries: string[] }) => o('ipgroup_set', p),
	ipgroupDel: (id: string) => o('ipgroup_del', { id }),

	pageOffload: () => o<{ offload: Offload; sqm: SqmList }>('page_offload'),
	offloadSet: (mode: string) => o('offload_set', { mode }),
	sqmSet: (q: SqmQueue) => o<Ok & { id?: string }>('sqm_set', q),
	sqmDel: (id: string) => o('sqm_del', { id }),

	pageDns: () => o<DnsPage>('page_dns'),
	dnsSet: (p: Record<string, string>) => o('dns_set', p),
	dnsUpstreamSet: (p: Record<string, string>) => o('dns_upstream_set', p),
	dnsDomainSet: (p: Record<string, string>) => o('dns_domain_set', p),
	dnsFilterSet: (p: Record<string, string>) => o('dns_filter_set', p),
	dnsBlocklistSet: (p: Record<string, string>) => o('dns_blocklist_set', p),
	dnsRewriteSet: (p: Record<string, string>) => o('dns_rewrite_set', p),
	dnsClientSet: (p: Record<string, string>) => o('dns_client_set', p),
	dnsAccelSet: (p: Record<string, string>) => o('dns_accel_set', p),
	dnsAccelCfg: (p: Record<string, string>) => o('dns_accel_cfg', p),
	dnsDel: (kind: 'upstream' | 'domain' | 'filter' | 'blocklist' | 'rewrite' | 'client' | 'accel', id: string) =>
		o(`dns_${kind}_del`, { id }),
	dnsLog: (limit: number, kind: string) => o<{ items: DnsLogItem[] }>('dns_log', { limit: String(limit), kind }),

	pageSystem: () => o<{ info: SysInfo; time: SysTime }>('page_system'),
	sysHostname: (hostname: string) => o('sys_hostname_set', { hostname }),
	sysPassword: (password: string) => o('sys_password_set', { password }),
	sysTimeSet: (p: { zonename: string; timezone: string; ntp_enabled: boolean; ntp_servers: string[]; time?: number }) =>
		o('sys_time_set', {
			zonename: p.zonename,
			timezone: p.timezone,
			ntp_enabled: flag(p.ntp_enabled),
			ntp_servers: p.ntp_servers,
			time: p.time ? String(Math.floor(p.time)) : ''
		}),
	sysLog: (lines: number, kind: 'system' | 'kernel') => o<{ log: string }>('sys_log', { lines, kind }),
	sysBackup: () => o<Ok & { path: string; size: number }>('sys_backup'),
	sysRestore: () => o('sys_restore'),
	sysReboot: () => o('sys_reboot'),
	sysReset: () => o('sys_reset'),
	sysUpgradeCheck: () => o<UpgradeCheck>('sys_upgrade_check'),
	sysUpgradeApply: (keep: boolean) => o('sys_upgrade_apply', { keep: flag(keep) })
};
