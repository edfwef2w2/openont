// Network → Port Mapping: CRUD table of NAT port forwards with IP-group access control.
// Loads page_nat (portmap + ipgroups) and mutates via portmap_add / portmap_del / portmap_enable|disable.
import { A } from '@solidjs/router';
import { createResource, createSignal, onCleanup, Show } from 'solid-js';
import { rpc, type IpGroup, type NatItem } from '~/api/openont';
import { t } from '~/i18n';
import { CrudTable, type Widget } from '~/ui/CrudTable';
import { notifyError } from '~/ui/notify';

type Ctx = { groups: IpGroup[] };
type Data = { items: NatItem[]; groups: IpGroup[] };

const load = (): Promise<Data> =>
	rpc.pageNat().then(
		(d) => ({ items: d?.portmap?.items ?? [], groups: d?.ipgroups?.groups ?? [] }),
		(e) => {
			notifyError(e);
			return { items: [], groups: [] };
		}
	);

const s = (v: unknown) => (v == null ? '' : String(v));

const NUM = { 'font-variant-numeric': 'tabular-nums' } as const;
const MONO = { 'font-family': 'var(--font-mono)', 'font-size': '12px', 'font-variant-numeric': 'tabular-nums' } as const;
const TAG = {
	display: 'inline-block',
	padding: '1px 6px',
	'border-radius': 'var(--radius-sm)',
	background: 'var(--bw-gray-100)',
	border: '1px solid var(--bw-gray-200)',
	'font-size': '12px',
	'font-weight': '500',
	color: 'var(--bw-gray-700)'
} as const;

function protoText(v: unknown) {
	return s(v || 'tcp')
		.replace(/\s+/g, '+')
		.toUpperCase();
}

function StatePill(props: { on: boolean }) {
	return (
		<span class="o-pill" style={{ color: props.on ? 'var(--bw-gray-900)' : 'var(--bw-gray-500)' }}>
			<span
				class={'oi-dot' + (props.on ? ' oi-dot-ok' : '')}
				aria-hidden="true"
				style={{
					display: 'inline-block',
					width: '7px',
					height: '7px',
					'border-radius': '50%',
					flex: 'none',
					background: props.on ? 'var(--bw-success)' : 'var(--bw-gray-300)'
				}}
			/>
			{props.on ? t('Enabled') : t('Disabled')}
		</span>
	);
}

function wanCell(v: unknown) {
	if (!v || v === 'all') return <span style={{ color: 'var(--bw-gray-500)' }}>{t('All WAN')}</span>;
	return <span>{s(v)}</span>;
}

function groupCell(id: string, groups: IpGroup[]) {
	if (!id) return <span style={{ color: 'var(--bw-gray-500)' }}>{t('Any')}</span>;
	return groups.find((g) => g.id === id)?.name ?? <span>{id}</span>;
}

/** Aligned member preview and link beneath the Allow-access IP select. */
function GroupPreview(p: { sel?: Widget; groups: IpGroup[] }) {
	const [id, setId] = createSignal(p.sel ? p.sel.value : '');
	const onChange = () => setId(p.sel!.value);
	p.sel?.addEventListener('change', onChange);
	onCleanup(() => p.sel?.removeEventListener('change', onChange));

	const selected = () => p.groups.find((x) => x.id === id());

	return (
		<div class="cbi-value">
			<span class="cbi-value-title" aria-hidden="true" />
			<div class="cbi-value-field">
				<div class="cbi-value-description" style={{ 'margin-top': '0' }}>
					<Show when={selected()} fallback={t('No source IP restriction')}>
						{(g) => (
							<span>
								{t('Members')}:{' '}
								<span style={{ 'font-family': 'var(--font-mono)', 'font-size': '12px' }}>
									{(g().entries ?? []).join(', ') || '—'}
								</span>
							</span>
						)}
					</Show>
				</div>
				<div class="cbi-value-description">
					<A href="/admin/network/openont-ipgroup" style={{ color: 'var(--bw-blue-600)' }}>
						{t('Manage IP groups')}
					</A>
				</div>
			</div>
		</div>
	);
}

export default function PortMap() {
	const [data, { refetch }] = createResource(load);

	return (
		<Show when={data.latest} fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(d) => (
				<CrudTable<NatItem, Ctx>
					title={t('Port Mapping')}
					description={t('Forward external ports to internal hosts. Use IP groups to restrict source addresses.')}
					emptyText={t('No port mappings.')}
					rows={d().items}
					ctx={{ groups: d().groups }}
					toolbar={{
						add: true,
						filterEnabled: true,
						search: true,
						searchKeys: ['dest_ip', 'dest_port', 'src_dport', 'name', 'proto']
					}}
					columns={[
						{
							key: 'dest_ip',
							label: t('Internal address'),
							format: (row) => (row.dest_ip ? <span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.dest_ip}</span> : null)
						},
						{
							key: 'dest_port',
							label: t('Internal port'),
							format: (row) => (row.dest_port ? <span style={NUM}>{row.dest_port}</span> : null)
						},
						{
							key: 'proto',
							label: t('Protocol'),
							format: (row) => <span style={TAG}>{protoText(row.proto)}</span>
						},
						{
							key: 'src_wan',
							label: t('External address'),
							format: (row) => wanCell((row as Record<string, unknown>).src_wan)
						},
						{
							key: 'src_dport',
							label: t('External port'),
							format: (row) => (row.src_dport ? <span style={NUM}>{row.src_dport}</span> : null)
						},
						{
							key: 'src_group',
							label: t('Allow-access IP'),
							format: (row, ctx) => groupCell(row.src_group, ctx.groups ?? [])
						},
						{
							key: 'name',
							label: t('Comment'),
							format: (row) => (row.name ? <span style={{ color: 'var(--bw-gray-700)' }}>{row.name}</span> : null)
						},
						{
							key: 'enabled',
							label: t('State'),
							format: (row) => <StatePill on={!!row.enabled} />
						}
					]}
					fields={[
						{ key: 'name', label: t('Comment / name'), type: 'text' },
						{ key: 'dest_ip', label: t('Internal address'), type: 'text' },
						{ key: 'dest_port', label: t('Internal port'), type: 'text' },
						{
							key: 'proto',
							label: t('Protocol'),
							type: 'select',
							options: [
								['tcp', 'TCP'],
								['udp', 'UDP'],
								['tcp+udp', 'TCP+UDP']
							],
							normalizeValue: (v) => String(v || 'tcp').replace(/ /g, '+')
						},
						{ key: 'src_wan_static', label: t('External address'), type: 'static', value: t('All WAN') },
						{ key: 'src_dport', label: t('External port'), type: 'text' },
						{
							key: 'src_group',
							label: t('Allow-access IP'),
							type: 'select',
							optionsFrom: 'groups',
							optionValue: 'id',
							optionLabel: 'name',
							emptyLabel: t('Any')
						}
					]}
					defaults={{ name: '', dest_ip: '', dest_port: '', proto: 'tcp', src_dport: '', src_group: '', enabled: 1 }}
					formTitle={(row) => (row && row.name ? t('Edit port mapping') : t('Add port mapping'))}
					afterFields={(widgets, api) => <GroupPreview sel={widgets.src_group} groups={api.ctx.groups ?? []} />}
					actions={{
						save: (v) =>
							rpc.portmapAdd({
								name: s(v.name) || `pm-${s(v.dest_ip)}-${s(v.src_dport)}`,
								dest_ip: s(v.dest_ip),
								dest_port: s(v.dest_port),
								proto: s(v.proto) || 'tcp',
								src_dport: s(v.src_dport),
								src_group: s(v.src_group),
								enabled: true
							}),
						delete: (row) => rpc.portmapDel(row.name),
						enable: (row) => rpc.portmapToggle(row.name, true),
						disable: (row) => rpc.portmapToggle(row.name, false)
					}}
					rowActions={[
						{ id: 'edit' },
						{ id: 'copy', transform: (row) => ({ ...row, name: (row.name || 'pm') + '-copy' }) },
						{ id: 'toggle' },
						{ id: 'delete', confirm: (row) => t('Delete %s?', row.name) }
					]}
					reload={refetch}
				/>
			)}
		</Show>
	);
}
