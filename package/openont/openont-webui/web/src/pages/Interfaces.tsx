// Network → Interfaces: the only place that binds ports to lanN / wanN and
// sets their protocol (DHCP pools live on the DHCP page). Behaviour is ported
// from view/openont/network.js. Layout: ports table, then one tab per
// interface plus a "New interface" tab (interfaces.css).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { A } from '@solidjs/router';
import { rpc, type IfaceStatus, type Physical, type Role, type RoleState } from '~/api/openont';
import { net } from '~/api/network';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { usePoll } from '~/lib/poll';
import { alert, confirm } from '~/ui/modal';
import { OAlert, StatusDot, View, hms, useView, type DotTone } from './network/view';
import './network/interfaces.css';

const NEW = '__new';

const protoLabel = (p: string) => (p === 'dhcp' ? t('DHCP client') : p === 'static' ? t('Static address') : 'PPPoE');

function roleTone(st: Partial<RoleState> | undefined): DotTone {
	if (st?.pending) return 'warn';
	return st?.up ? 'ok' : 'err';
}

function roleStateLabel(st: Partial<RoleState> | undefined) {
	if (st?.pending) return t('Connecting');
	return st?.up ? t('Up') : t('Down');
}

function stateText(st: Partial<RoleState> | undefined) {
	st = st || {};
	const parts: string[] = [];
	if (st.ipv4) parts.push('IPv4 ' + st.ipv4);
	if (st.up) parts.push(t('Uptime') + ' ' + hms(parseInt(String(st.uptime), 10) || 0));
	if (st.error) parts.push(t('Error') + ': ' + st.error);
	return parts.join(' · ');
}

const words = (s: unknown) => String(s || '').split(/[\s,]+/).filter(Boolean);
const sameList = (a: string[], b: string[]) => a.slice().sort().join(' ') === b.slice().sort().join(' ');
const freePorts = (data: IfaceStatus) => (data.physical || []).filter((p) => p.free).map((p) => p.netdev);

const input = (id: string, value: string | undefined, placeholder: string, type = 'text') =>
	(<input id={id} class="o-input" type={type} value={value || ''} placeholder={placeholder} />) as HTMLInputElement;

/** Label on the left, control on the right. */
function Field(props: { label: JSX.Element; for?: string; children: JSX.Element }) {
	return (
		<div class="oi-field">
			<label for={props.for}>{props.label}</label>
			<div class="oi-control">{props.children}</div>
		</div>
	);
}

/** Member ports: removable tags plus an "add" dropdown; a WAN has one port, picked from a select. */
function portEditor(id: string, initial: string[], freeInit: string[], single: boolean) {
	const [members, setMembers] = createSignal(initial.slice());
	const [free, setFree] = createSignal(freeInit.slice());
	const avail = () => free().filter((n) => !members().includes(n));

	if (single) {
		const options = [...new Set([...initial, ...freeInit])];
		const node = (
			<select id={id} class="o-input" onChange={(e) => setMembers([e.currentTarget.value])}>
				<For each={options}>{(n) => <option value={n} selected={n === initial[0]}>{n}</option>}</For>
			</select>
		);
		return { node, value: () => members().slice() };
	}

	const removePort = (n: string) => {
		if (members().length < 2) {
			void alert(t('A LAN needs at least one port. Delete the interface instead.'));
			return;
		}
		setMembers(members().filter((m) => m !== n));
		setFree([...free(), n]);
	};

	const node = (
		<div class="oi-ports">
			<For each={members()}>
				{(n) => (
					<span class="oi-port">
						{n}
						<button type="button" title={t('Remove')} aria-label={t('Remove') + ' ' + n} onClick={() => removePort(n)}>
							×
						</button>
					</span>
				)}
			</For>
			<Show when={avail().length > 0}>
				<select
					id={id}
					class="o-input"
					aria-label={t('Add port...')}
					onChange={(e) => {
						const v = e.currentTarget.value;
						e.currentTarget.value = '';
						if (!v) return;
						setMembers([...members(), v]);
						setFree(free().filter((f) => f !== v));
					}}
				>
					<option value="">{t('Add port...')}</option>
					<For each={avail()}>{(n) => <option value={n}>{n}</option>}</For>
				</select>
			</Show>
		</div>
	);
	return { node, value: () => members().slice() };
}

function RolePanel(props: {
	r: Role;
	data: IfaceStatus;
	state: () => RoleState | undefined;
	hidden: boolean;
	reload: () => unknown;
	refresh: () => unknown;
}) {
	const r = props.r;
	const isLan = r.type === 'lan';
	const id = (f: string) => `oi-${r.name}-${f}`;
	const [notice, setNotice] = createSignal<{ text: string; tone: 'danger' | 'info' } | null>(null);
	const origPorts = (r.ports || []).map((p) => p.name);
	const ports = portEditor(id('ports'), origPorts, freePorts(props.data), !isLan);
	const [proto, setProto] = createSignal(isLan ? 'static' : r.proto || 'dhcp');

	const ipIn = input(id('ip'), r.ipaddr, '192.168.1.1/24');
	const gwIn = input(id('gw'), r.gateway, '10.0.0.1');
	const dnsIn = input(id('dns'), r.dns, t('optional, space separated'));
	const userIn = input(id('user'), r.username, t('PPPoE username'));
	const passIn = input(id('pass'), '', r.has_password ? t('unchanged') : t('PPPoE password'), 'password');

	const fail = (e: unknown) => setNotice({ text: errText(e), tone: 'danger' });

	const save = async () => {
		setNotice(null);
		const steps: Array<() => Promise<unknown>> = [];
		const newPorts = ports.value();
		const p = proto();
		const ip = ipIn.value.trim();
		const gw = gwIn.value.trim();
		const dns = words(dnsIn.value);
		let redirect: string | null = null;

		if (!sameList(newPorts, origPorts)) steps.push(() => rpc.ifacePorts(r.name, newPorts));

		const protoChanged = p !== r.proto;
		if (p === 'static') {
			if (!ip) return fail(t('Enter an IPv4 address such as 192.168.1.1/24'));
			if (protoChanged || ip !== r.ipaddr || gw !== (r.gateway || '') || !sameList(dns, words(r.dns))) {
				const oldIp = (r.ipaddr || '').split('/')[0];
				const newIp = ip.split('/')[0];
				if (isLan && oldIp && newIp !== oldIp && location.hostname === oldIp) {
					const msg = t(
						'This page is served from %s. After saving, the router moves to %s and this page will reload there.',
						oldIp,
						newIp
					);
					if (!(await confirm(msg, { okKind: 'apply' }))) return;
					redirect = newIp;
				}
				steps.push(() => rpc.ifaceProto({ role: r.name, proto: 'static', ipaddr: ip, gateway: gw, dns }));
			}
		} else if (p === 'pppoe') {
			const user = userIn.value.trim();
			if (!user && !r.username) return fail(t('Enter the PPPoE username'));
			if (protoChanged || user !== (r.username || '') || passIn.value)
				steps.push(() => rpc.ifaceProto({ role: r.name, proto: 'pppoe', username: user, password: passIn.value }));
		} else if (protoChanged) {
			steps.push(() => rpc.ifaceProto({ role: r.name, proto: 'dhcp' }));
		}

		if (!steps.length) return;
		try {
			for (const fn of steps) await fn();
		} catch (e) {
			return fail(e);
		}
		if (redirect) {
			const to = redirect;
			window.setTimeout(() => {
				location.href = location.protocol + '//' + to + location.pathname + location.hash;
			}, 5000);
			setNotice({ text: t('Saved. Reconnecting to %s…', to), tone: 'info' });
		} else {
			props.reload();
		}
	};

	const remove = async () => {
		const msg = isLan
			? t('Delete %s? Its DHCP pool and the static leases in its subnet are removed too.', r.name)
			: t('Delete %s?', r.name);
		if (!(await confirm(msg, { ok: t('Delete') }))) return;
		rpc.ifaceDelete(r.name).then(() => props.reload(), fail);
	};

	const d = r.dhcp;
	const pppoeActs: Array<['dial' | 'hangup' | 'redial', string]> = [
		['dial', t('Connect')],
		['hangup', t('Disconnect')],
		['redial', t('Reconnect')]
	];

	return (
		<div
			class="oi-panel"
			role="tabpanel"
			id={'oi-panel-' + r.name}
			aria-labelledby={'oi-tab-' + r.name}
			hidden={props.hidden}
		>
			<div class="oi-panel-head">
				<StatusDot tone={roleTone(props.state())} />
				<span>{roleStateLabel(props.state())}</span>
				<span class="oi-status-text">{stateText(props.state())}</span>
				<button type="button" class="oi-del" onClick={remove}>
					{t('Delete')}
				</button>
			</div>

			<OAlert text={notice()?.text ?? null} tone={notice()?.tone} />
			<Field label={isLan ? t('Ports') : t('Port')} for={id('ports')}>
				{ports.node}
			</Field>

			<Show
				when={isLan}
				fallback={
					<>
						<Field label={t('Protocol')} for={id('proto')}>
							<select id={id('proto')} class="o-input" onChange={(e) => setProto(e.currentTarget.value)}>
								<For each={['dhcp', 'pppoe', 'static']}>
									{(p) => (
										<option value={p} selected={p === proto()}>
											{protoLabel(p)}
										</option>
									)}
								</For>
							</select>
						</Field>
						<div style={proto() === 'static' ? undefined : { display: 'none' }}>
							<Field label={t('IPv4 address')} for={id('ip')}>
								{ipIn}
							</Field>
							<Field label={t('Gateway')} for={id('gw')}>
								{gwIn}
							</Field>
							<Field label={t('DNS servers')} for={id('dns')}>
								{dnsIn}
							</Field>
						</div>
						<div style={proto() === 'pppoe' ? undefined : { display: 'none' }}>
							<Field label={t('Username')} for={id('user')}>
								{userIn}
							</Field>
							<Field label={t('Password')} for={id('pass')}>
								{passIn}
							</Field>
						</div>
					</>
				}
			>
				<Field label={t('IPv4 address')} for={id('ip')}>
					{ipIn}
				</Field>
				<Field label={t('DHCP server')}>
					<div class="oi-inline">
						<StatusDot tone={d?.enabled ? 'ok' : 'off'} />
						<span>{d?.enabled ? t('On') : t('Off')}</span>
						<Show when={d?.enabled}>
							<span class="oi-faint oi-num">{t('%s – %s, %d free', d!.first, d!.last, d!.remaining || 0)}</span>
						</Show>
						<A class="oi-link" href="/admin/network/dhcp">
							{t('Configure')}
						</A>
					</div>
				</Field>
			</Show>

			<div class="oi-foot">
				<button type="button" class="o-btn o-btn-primary" onClick={save}>
					{t('Save')}
				</button>
				<Show when={!isLan && r.proto === 'pppoe'}>
					<For each={pppoeActs}>
						{([act, label]) => (
							<button type="button" class="o-btn" onClick={() => rpc.pppoe(act, r.name).then(() => props.refresh(), fail)}>
								{label}
							</button>
						)}
					</For>
				</Show>
			</div>
		</div>
	);
}

function CreatePanel(props: { data: IfaceStatus; hidden: boolean; onCreated: (name: string) => unknown }) {
	const [err, setErr] = createSignal<string | null>(null);
	const free = freePorts(props.data);
	const next = props.data.next || ({} as IfaceStatus['next']);
	const [type, setType] = createSignal<'lan' | 'wan'>('lan');
	const [picked, setPicked] = createSignal<string[]>([]);

	const toggle = (n: string, on: boolean) => {
		if (type() === 'wan') setPicked(on ? [n] : []);
		else setPicked(on ? [...picked(), n] : picked().filter((p) => p !== n));
	};

	const create = () => {
		const sel = picked();
		if (!sel.length) {
			setErr(t('Select at least one port'));
			return;
		}
		const name = next[type()] || '';
		rpc.ifaceCreate(type(), sel, '').then(
			() => props.onCreated(name),
			(e) => setErr(errText(e))
		);
	};

	return (
		<div class="oi-panel" role="tabpanel" id={'oi-panel-' + NEW} aria-labelledby={'oi-tab-' + NEW} hidden={props.hidden}>
			<Show
				when={free.length}
				fallback={<p class="oi-empty">{t('All ports are in use. Remove a port from an interface first.')}</p>}
			>
				<OAlert text={err()} />
				<Field label={t('Type')} for="oi-new-type">
					<select
						id="oi-new-type"
						class="o-input"
						onChange={(e) => {
							const v = e.currentTarget.value as 'lan' | 'wan';
							setType(v);
							if (v === 'wan') setPicked(picked().slice(0, 1));
						}}
					>
						<option value="lan">{t('LAN (bridge, one or more ports)')}</option>
						<option value="wan">{t('WAN (one port)')}</option>
					</select>
				</Field>
				<Field label={t('Ports')}>
					<div class="oi-ports" role="group" aria-label={t('Ports')}>
						<For each={free}>
							{(n) => (
								<label class="oi-pick">
									<input
										type={type() === 'wan' ? 'radio' : 'checkbox'}
										name="oi-new-port"
										value={n}
										checked={picked().includes(n)}
										onChange={(e) => toggle(n, e.currentTarget.checked)}
									/>
									<span>{n}</span>
								</label>
							)}
						</For>
					</div>
				</Field>
				<div class="oi-foot">
					<button type="button" class="o-btn o-btn-primary" onClick={create}>
						{t('Create %s', next[type()] || '')}
					</button>
				</div>
			</Show>
		</div>
	);
}

function PortsTable(props: { data: IfaceStatus; onRole: (name: string) => void }) {
	return (
		<table class="oi-table">
			<thead>
				<tr>
					<th>{t('Port')}</th>
					<th>{t('Interface')}</th>
					<th>{t('Link')}</th>
					<th>{t('Speed')}</th>
					<th>MAC</th>
				</tr>
			</thead>
			<tbody>
				<For
					each={props.data.physical || []}
					fallback={
						<tr>
							<td colSpan={5} class="oi-faint">
								{t('No network adapters found.')}
							</td>
						</tr>
					}
				>
					{(p) => {
						const l = p.port || ({} as Physical['port']);
						const up = l.link === 'up';
						return (
							<tr>
								<td>{p.netdev}</td>
								<td>
									<Show when={p.role} fallback={<span class="oi-faint">—</span>}>
										<button type="button" class="oi-link-btn" onClick={() => props.onRole(p.role!)}>
											{p.role}
										</button>
									</Show>
								</td>
								<td>
									<span class="oi-link-state">
										<StatusDot tone={up ? 'ok' : 'off'} />
										{up ? t('Connected') : t('Disconnected')}
									</span>
								</td>
								<td class="oi-num">
									{l.speed ? l.speed + ' Mbps' + (l.duplex === 'half' ? ' · half' : '') : <span class="oi-faint">—</span>}
								</td>
								<td class="oi-mono oi-faint">{l.mac || '—'}</td>
							</tr>
						);
					}}
				</For>
			</tbody>
		</table>
	);
}

export default function Interfaces(): JSX.Element {
	const [data, reload] = useView(net.ifaceStatus);
	// Every 5 s only each interface's state (tab dot, status line) is refreshed.
	const [states, setStates] = createSignal<Record<string, RoleState>>({});
	const refresh = () =>
		net.ifaceStatus().then((d) => {
			const m: Record<string, RoleState> = {};
			for (const r of d.roles || []) m[r.name] = r.state;
			setStates(m);
		});
	usePoll(refresh, 5);
	const doReload = () => {
		setStates({});
		return reload();
	};

	// Selected tab survives reloads; falls back to the first interface.
	const [selected, setSelected] = createSignal('');

	return (
		<View data={data()}>
			{(d) => {
				const roles = d.roles || [];
				const stateOf = (r: Role) => states()[r.name] ?? r.state;
				const current = createMemo(() => {
					const s = selected();
					if (s === NEW || roles.some((r) => r.name === s)) return s;
					return roles[0]?.name ?? NEW;
				});
				const order = [...roles.map((r) => r.name), NEW];
				const select = (name: string, focus = false) => {
					setSelected(name);
					if (focus) document.getElementById('oi-tab-' + name)?.focus();
				};
				const onKey = (e: KeyboardEvent) => {
					const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
					if (!step) return;
					e.preventDefault();
					const i = order.indexOf(current());
					select(order[(i + step + order.length) % order.length], true);
				};
				const tabProps = (name: string) => ({
					role: 'tab' as const,
					id: 'oi-tab-' + name,
					'aria-controls': 'oi-panel-' + name,
					'aria-selected': current() === name,
					tabIndex: current() === name ? 0 : -1,
					onClick: () => select(name)
				});

				return (
					<div class="oi-page">
						<h2 class="oi-title">{t('Interfaces')}</h2>
						<p class="o-page-descr">{t('Assign physical ports to WAN and LAN interfaces and set their addressing.')}</p>

						<section class="oi-section">
							<h3 class="oi-h">{t('Physical ports')}</h3>
							<PortsTable
								data={d}
								onRole={(name) => {
									select(name);
									document.getElementById('oi-tab-' + name)?.scrollIntoView({ block: 'nearest' });
								}}
							/>
						</section>

						<section class="oi-section">
							<div class="oi-tabs" role="tablist" aria-label={t('Interfaces')} onKeyDown={onKey}>
								<For each={roles}>
									{(r) => (
										<button type="button" class="oi-tab" {...tabProps(r.name)}>
											<StatusDot tone={roleTone(stateOf(r))} />
											<span class="oi-tab-name">{r.name}</span>
											<span class="oi-tab-type">{r.type === 'lan' ? 'LAN' : 'WAN'}</span>
										</button>
									)}
								</For>
								<button type="button" class="oi-tab oi-tab-new" {...tabProps(NEW)}>
									{t('Add')}
								</button>
							</div>

							<For each={roles}>
								{(r) => (
									<RolePanel
										r={r}
										data={d}
										state={() => stateOf(r)}
										hidden={current() !== r.name}
										reload={doReload}
										refresh={refresh}
									/>
								)}
							</For>
							<CreatePanel
								data={d}
								hidden={current() !== NEW}
								onCreated={(name) => {
									if (name) setSelected(name);
									return doReload();
								}}
							/>
						</section>
					</div>
				);
			}}
		</View>
	);
}
