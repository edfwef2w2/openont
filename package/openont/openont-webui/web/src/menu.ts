// Menu and route tree, laid out like LuCI's menu.d: every node is one path
// segment under /admin, ordered by `order`. Categories (Status, System,
// Network) open as accordion groups in the sidebar; a page with children
// renders them as the #tabmenu tabs (LuCI "firstchild" pages).
//
// Paths follow the old LuCI URLs (admin/network/openont-dns/general, ...)
// because the theme CSS picks sidebar icons by href (header a[href*=...]).
import { lazy, type Component } from 'solid-js';

// Pages load on demand so the first load stays inside the size budget.
const Overview = lazy(() => import('~/pages/Overview'));
const Dpi = lazy(() => import('~/pages/Dpi'));
const Interfaces = lazy(() => import('~/pages/Interfaces'));
const DnsGeneral = lazy(() => import('~/pages/dns/General'));
const DnsUpstreams = lazy(() => import('~/pages/dns/Upstreams'));
const DnsFilter = lazy(() => import('~/pages/dns/Filter'));
const SysSystem = lazy(() => import('~/pages/system/System'));
const SysAdmin = lazy(() => import('~/pages/system/Admin'));
const SysFlash = lazy(() => import('~/pages/system/Flash'));
const SysReboot = lazy(() => import('~/pages/system/Reboot'));
const Syslog = lazy(() => import('~/pages/system/Syslog'));
const Dmesg = lazy(() => import('~/pages/system/Dmesg'));
const DnsAccel = lazy(() => import('~/pages/dns/Accel'));
const DnsLog = lazy(() => import('~/pages/dns/Log'));
const Dhcp = lazy(() => import('~/pages/Dhcp'));
const Offload = lazy(() => import('~/pages/Offload'));
const Sqm = lazy(() => import('~/pages/Sqm'));
const PortMap = lazy(() => import('~/pages/PortMap'));
const Dmz = lazy(() => import('~/pages/Dmz'));
const IpGroups = lazy(() => import('~/pages/IpGroups'));

export type MenuNode = {
	/** Path segment. */
	name: string;
	/** English source string; translated when rendered. */
	title: string;
	order: number;
	/** Old LuCI view this page ports (for phase 2), "stock:" = stock LuCI page. */
	view?: string;
	/** Page component; Placeholder until ported. */
	component?: Component;
	children?: MenuNode[];
	/** Special top-level entry (LuCI admin/logout). */
	action?: 'logout';
};

export const menu: MenuNode = {
	name: 'admin',
	title: 'Administration',
	order: 0,
	children: [
		{
			name: 'status',
			title: 'Status',
			order: 10,
			children: [
				{ name: 'overview', title: 'Overview', order: 1, view: 'openont/overview', component: Overview },
				{
					name: 'logs',
					title: 'System Log',
					order: 4,
					children: [
						{ name: 'syslog', title: 'System Log', order: 1, view: 'stock: status/syslog', component: Syslog },
						{ name: 'dmesg', title: 'Kernel Log', order: 2, view: 'stock: status/dmesg', component: Dmesg }
					]
				},
				{ name: 'openont-dpi', title: 'Application DPI', order: 50, view: 'openont/dpi', component: Dpi }
			]
		},
		{
			name: 'system',
			title: 'System',
			order: 20,
			children: [
				{ name: 'system', title: 'System', order: 1, view: 'stock: system/system', component: SysSystem },
				{ name: 'admin', title: 'Administration', order: 2, view: 'stock: system/password', component: SysAdmin },
				{ name: 'flash', title: 'Backup / Flash Firmware', order: 70, view: 'stock: system/flash', component: SysFlash },
				{ name: 'reboot', title: 'Reboot', order: 90, view: 'stock: system/reboot', component: SysReboot }
			]
		},
		{
			name: 'network',
			title: 'Network',
			order: 50,
			children: [
				{ name: 'network', title: 'Interfaces', order: 5, view: 'openont/network', component: Interfaces },
				{ name: 'dhcp', title: 'DHCP', order: 6, view: 'openont/dhcp', component: Dhcp },
				{ name: 'openont-offload', title: 'Flow Offload', order: 7, view: 'openont/offload', component: Offload },
				{
					name: 'openont-dns',
					title: 'DNS',
					order: 8,
					children: [
						{ name: 'general', title: 'General', order: 1, view: 'openont/dns-general', component: DnsGeneral },
						{ name: 'upstreams', title: 'Upstreams', order: 2, view: 'openont/dns-upstreams', component: DnsUpstreams },
						{ name: 'filter', title: 'Filtering', order: 3, view: 'openont/dns-filter', component: DnsFilter },
						{ name: 'accel', title: 'Web Acceleration', order: 4, view: 'openont/dns-accel', component: DnsAccel },
						{ name: 'log', title: 'Query Log', order: 5, view: 'openont/dns-log', component: DnsLog }
					]
				},
				{ name: 'sqm', title: 'SQM QoS', order: 59, view: 'stock: luci-app-sqm', component: Sqm },
				{ name: 'openont-portmap', title: 'Port Mapping', order: 60, view: 'openont/portmap', component: PortMap },
				{ name: 'openont-dmz', title: 'DMZ Host', order: 61, view: 'openont/dmz', component: Dmz },
				{ name: 'openont-ipgroup', title: 'IP Groups', order: 62, view: 'openont/ipgroup', component: IpGroups }
			]
		},
		{ name: 'logout', title: 'Logout', order: 999, action: 'logout' }
	]
};

export const HOME = '/admin/status/overview';

const cache = new WeakMap<MenuNode, MenuNode[]>();

/** Children in menu order (LuCI ui.menu.getChildren). */
export function childrenOf(node: MenuNode | undefined): MenuNode[] {
	if (!node?.children) return [];
	let c = cache.get(node);
	if (!c) {
		c = [...node.children].sort((a, b) => a.order - b.order);
		cache.set(node, c);
	}
	return c;
}

/** Nodes matched by a path such as ['admin','network','openont-dns','general'], without the root. */
export function resolve(segs: string[]): MenuNode[] {
	const out: MenuNode[] = [];
	if (segs[0] !== menu.name) return out;
	let node: MenuNode | undefined = menu;
	for (const s of segs.slice(1)) {
		node = childrenOf(node).find((c) => c.name === s);
		if (!node) break;
		out.push(node);
	}
	return out;
}

/** First leaf below `node` (LuCI "firstchild"), as a route path. */
export function firstLeaf(node: MenuNode, path: string): string {
	const kids = childrenOf(node);
	return kids.length ? firstLeaf(kids[0], `${path}/${kids[0].name}`) : path;
}
