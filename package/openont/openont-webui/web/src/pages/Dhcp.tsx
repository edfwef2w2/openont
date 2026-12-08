// Network → DHCP: per-LAN address pools (tabbed, matching Interfaces), active
// leases table, and static leases (CrudTable). Backend: openont-dhcp (dhcp.sh).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { rpc, type DhcpStatus, type Lease, type Pool, type StaticLease } from '~/api/openont';
import { net } from '~/api/network';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { usePoll } from '~/lib/poll';
import { CrudTable } from '~/ui/CrudTable';
import { alert } from '~/ui/modal';
import { OAlert, StatusDot, View, hms, useView } from './network/view';
import './network/interfaces.css';

type Data = { status: DhcpStatus; leases: Lease[] };

const load = (): Promise<Data> =>
	Promise.all([net.dhcpStatus(), net.dhcpLeases()]).then(([s, l]) => ({
		status: s || ({} as DhcpStatus),
		leases: (l && l.leases) || []
	}));

function fmtRemain(v: unknown): string {
	const sec = parseInt(String(v), 10);
	if (isNaN(sec) || sec < 0) return t('Infinite');
	return hms(sec);
}

const s = (v: unknown) => (v == null ? '' : String(v));

function Field(props: { label: JSX.Element; for?: string; hint?: JSX.Element; children: JSX.Element }) {
	return (
		<div class="oi-field">
			<label for={props.for}>{props.label}</label>
			<div class="oi-control">
				{props.children}
				<Show when={props.hint}>
					<div class="cbi-value-description">{props.hint}</div>
				</Show>
			</div>
		</div>
	);
}

function PoolPanel(props: { p: Pool; hidden: boolean; reload: () => unknown }) {
	const p = props.p;
	const id = (f: string) => `oi-dhcp-${p.role}-${f}`;
	const [err, setErr] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);
	let en!: HTMLInputElement;
	let start!: HTMLInputElement;
	let limit!: HTMLInputElement;
	let lease!: HTMLInputElement;

	const save = () => {
		if (busy()) return;
		setErr(null);
		setBusy(true);
		rpc
			.dhcpPoolSet(p.role, en.checked, start.value, limit.value, lease.value.trim())
			.then(() => props.reload())
			.catch((e) => setErr(errText(e)))
			.finally(() => setBusy(false));
	};

	return (
		<div
			class="oi-panel"
			role="tabpanel"
			id={'oi-dhcp-panel-' + p.role}
			aria-labelledby={'oi-dhcp-tab-' + p.role}
			hidden={props.hidden}
		>
			<div class="oi-panel-head">
				<StatusDot tone={p.enabled ? 'ok' : 'off'} />
				<span>{p.enabled ? t('On') : t('Off')}</span>
				<span class="oi-status-text oi-mono">{p.cidr || t('no address')}</span>
				<Show when={p.enabled}>
					<span class="oi-status-text oi-num">
						{t('%s – %s · %d in use · %d free', p.first, p.last, p.used || 0, p.remaining || 0)}
					</span>
				</Show>
			</div>

			<OAlert text={err()} />

			<Field label={t('Enable DHCP server')} for={id('enabled')}>
				<div class="cbi-checkbox">
					<input id={id('enabled')} ref={en} type="checkbox" checked={!!p.enabled} />
				</div>
			</Field>
			<Field label={t('Start offset')} for={id('start')} hint={t('first address = network + offset')}>
				<input id={id('start')} ref={start} class="o-input" type="number" min="1" value={p.start || 100} />
			</Field>
			<Field label={t('Pool size')} for={id('limit')}>
				<input id={id('limit')} ref={limit} class="o-input" type="number" min="1" value={p.limit || 150} />
			</Field>
			<Field label={t('Lease time')} for={id('lease')} hint={t('e.g. 30m, 12h, 7d, infinite')}>
				<input id={id('lease')} ref={lease} class="o-input" type="text" value={p.leasetime || '12h'} placeholder="12h" />
			</Field>

			<div class="oi-foot">
				<button type="button" class={'o-btn o-btn-primary' + (busy() ? ' spinning' : '')} disabled={busy()} onClick={save}>
					{t('Save')}
				</button>
			</div>
		</div>
	);
}

function LeasesSection(props: { leases: Lease[]; statics: StaticLease[]; reload: () => unknown }) {
	const [list, setList] = createSignal(props.leases);
	const known: Record<string, boolean> = {};
	for (const st of props.statics || []) known[String(st.mac).toLowerCase()] = true;

	usePoll(() => net.dhcpLeases().then((d) => setList((d && d.leases) || [])), 5);

	const makeStatic = (l: Lease) => {
		rpc
			.dhcpStaticSet({ id: '', mac: l.mac, ip: l.ip, name: l.hostname || '' })
			.then(() => props.reload())
			.catch((e) => alert(errText(e)));
	};

	return (
		<section class="oi-section">
			<div class="o-section-bar">
				<h3 class="oi-h">{t('Active leases')}</h3>
				<Show when={list().length > 0}>
					<span class="oi-faint oi-num">{list().length}</span>
				</Show>
			</div>
			<table class="oi-table">
				<thead>
					<tr>
						<th>{t('Hostname')}</th>
						<th>IPv4</th>
						<th>MAC</th>
						<th>{t('Interface')}</th>
						<th>{t('Remaining')}</th>
						<th class="o-crud-th-act">{t('Actions')}</th>
					</tr>
				</thead>
				<tbody>
					<For
						each={list()}
						fallback={
							<tr>
								<td colSpan={6} class="cbi-empty">
									{t('No active leases.')}
								</td>
							</tr>
						}
					>
						{(l) => (
							<tr>
								<td>{l.hostname || <span class="oi-faint">—</span>}</td>
								<td class="oi-mono">{l.ip}</td>
								<td class="oi-mono oi-faint">{l.mac}</td>
								<td>{l.role || <span class="oi-faint">—</span>}</td>
								<td class="oi-num">{fmtRemain(l.remaining)}</td>
								<td class="o-crud-td-act">
									{l.static || known[String(l.mac).toLowerCase()] ? (
										<span class="o-pill oi-faint">
											<StatusDot tone="ok" />
											{t('Static')}
										</span>
									) : (
										<button type="button" class="o-act-btn" onClick={() => makeStatic(l)}>
											{t('Make static')}
										</button>
									)}
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</section>
	);
}

export default function Dhcp(): JSX.Element {
	const [data, reload] = useView(load);
	const [selected, setSelected] = createSignal('');

	return (
		<View data={data()}>
			{(d) => {
				const pools = d.status.pools || [];
				const current = createMemo(() => {
					const sel = selected();
					if (pools.some((p) => p.role === sel)) return sel;
					return pools[0]?.role ?? '';
				});
				const order = pools.map((p) => p.role);
				const select = (role: string, focus = false) => {
					setSelected(role);
					if (focus) document.getElementById('oi-dhcp-tab-' + role)?.focus();
				};
				const onKey = (e: KeyboardEvent) => {
					const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
					if (!step || !order.length) return;
					e.preventDefault();
					const i = order.indexOf(current());
					select(order[(i + step + order.length) % order.length], true);
				};

				return (
					<div class="oi-page">
						<h2 class="oi-title">{t('DHCP')}</h2>
						<p class="o-page-descr">{t('Hand out addresses on each LAN and reserve fixed addresses for known devices.')}</p>

						<section class="oi-section">
							<h3 class="oi-h">{t('Address pools')}</h3>
							<Show
								when={pools.length > 0}
								fallback={<p class="oi-empty">{t('No LAN interface yet. Create one under Network → Interfaces.')}</p>}
							>
								<div class="oi-tabs" role="tablist" aria-label={t('Address pools')} onKeyDown={onKey}>
									<For each={pools}>
										{(p) => (
											<button
												type="button"
												class="oi-tab"
												role="tab"
												id={'oi-dhcp-tab-' + p.role}
												aria-controls={'oi-dhcp-panel-' + p.role}
												aria-selected={current() === p.role}
												tabIndex={current() === p.role ? 0 : -1}
												onClick={() => select(p.role)}
											>
												<StatusDot tone={p.enabled ? 'ok' : 'off'} />
												<span class="oi-tab-name">{p.role}</span>
												<span class="oi-tab-type oi-num">{p.cidr || t('no address')}</span>
											</button>
										)}
									</For>
								</div>
								<For each={pools}>{(p) => <PoolPanel p={p} hidden={current() !== p.role} reload={reload} />}</For>
							</Show>
						</section>

						<LeasesSection leases={d.leases} statics={d.status.static || []} reload={reload} />

						<section class="oi-section">
							<CrudTable<StaticLease, unknown>
								sectionTitle={t('Static leases')}
								emptyText={t('No static leases.')}
								rows={d.status.static || []}
								columns={[
									{ key: 'name', label: t('Hostname') },
									{ key: 'mac', label: 'MAC', format: (r) => <span class="oi-mono">{r.mac}</span> },
									{ key: 'ip', label: 'IPv4', format: (r) => <span class="oi-mono">{r.ip}</span> },
									{ key: 'role', label: t('Interface'), format: (r) => (r.role ? <span>{r.role}</span> : '') }
								]}
								fields={[
									{
										key: 'name',
										label: t('Hostname'),
										type: 'text',
										placeholder: t('optional')
									},
									{
										key: 'mac',
										label: 'MAC',
										type: 'text',
										placeholder: 'aa:bb:cc:dd:ee:ff'
									},
									{
										key: 'ip',
										label: 'IPv4',
										type: 'text',
										placeholder: '192.168.1.50'
									}
								]}
								defaults={{ id: '', name: '', mac: '', ip: '' }}
								formTitle={(r) => (r && r.id ? t('Edit static lease') : t('Add static lease'))}
								actions={{
									save: (v, r) =>
										rpc.dhcpStaticSet({
											id: s(r?.id),
											mac: s(v.mac),
											ip: s(v.ip),
											name: s(v.name)
										}),
									delete: (r) => rpc.dhcpStaticDel(r.id)
								}}
								rowActions={[
									{ id: 'edit' },
									{
										id: 'delete',
										confirm: (r) => t('Delete static lease %s?', r.ip)
									}
								]}
								reload={reload}
							/>
						</section>
					</div>
				);
			}}
		</View>
	);
}
