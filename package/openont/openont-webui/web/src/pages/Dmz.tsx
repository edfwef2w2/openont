// Network → DMZ Host: CRUD table of DMZ hosts.
// Loads page_nat.dmz and mutates via dmz_add / dmz_del / dmz_enable|disable.
import { createResource, Show } from 'solid-js';
import { rpc, type NatItem } from '~/api/openont';
import { t } from '~/i18n';
import { CrudTable } from '~/ui/CrudTable';
import { notifyError } from '~/ui/notify';

const load = (): Promise<NatItem[]> =>
	rpc.pageNat().then(
		(d) => d?.dmz?.items ?? [],
		(e) => {
			notifyError(e);
			return [];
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

export default function Dmz() {
	const [data, { refetch }] = createResource(load);

	return (
		<Show when={data.latest} fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(items) => (
				<CrudTable<NatItem>
					title={t('DMZ Host')}
					description={t('Expose an internal host on WAN. Only one enabled DMZ host is recommended.')}
					emptyText={t('No DMZ hosts configured.')}
					rows={items()}
					columns={[
						{
							key: 'src_wan',
							label: t('External address'),
							format: (row) => wanCell((row as Record<string, unknown>).src_wan)
						},
						{
							key: 'dest_ip',
							label: t('Internal address'),
							format: (row) => (row.dest_ip ? <span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.dest_ip}</span> : null)
						},
						{
							key: 'excl_proto',
							label: t('Exclude protocol'),
							format: (row) =>
								row.excl_proto ? (
									<span style={TAG}>{s(row.excl_proto).replace(/\s+/g, '+').toUpperCase()}</span>
								) : (
									<span style={{ color: 'var(--bw-gray-500)' }}>{t('None')}</span>
								)
						},
						{
							key: 'excl_port',
							label: t('Exclude ports'),
							format: (row) => (row.excl_port ? <span style={NUM}>{row.excl_port}</span> : null)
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
						{ key: 'src_wan_static', label: t('External address'), type: 'static', value: t('All WAN') },
						{ key: 'dest_ip', label: t('Internal address'), type: 'text' },
						{
							key: 'excl_proto',
							label: t('Exclude protocol'),
							type: 'select',
							options: [
								['', t('None')],
								['tcp', 'TCP'],
								['udp', 'UDP'],
								['tcp+udp', 'TCP+UDP']
							]
						},
						{ key: 'excl_port', label: t('Exclude ports'), type: 'text', placeholder: t('e.g. 22,80') }
					]}
					defaults={{ name: '', dest_ip: '', enabled: 1, excl_proto: '', excl_port: '' }}
					formTitle={() => t('DMZ Host')}
					actions={{
						save: (v) =>
							rpc.dmzAdd({
								name: s(v.name) || `dmz-${s(v.dest_ip)}`,
								dest_ip: s(v.dest_ip),
								enabled: true,
								excl_proto: s(v.excl_proto),
								excl_port: s(v.excl_port)
							}),
						delete: (row) => rpc.dmzDel(row.name),
						enable: (row) => rpc.dmzToggle(row.name, true),
						disable: (row) => rpc.dmzToggle(row.name, false)
					}}
					rowActions={[{ id: 'edit' }, { id: 'toggle' }, { id: 'delete', confirm: (row) => t('Delete %s?', row.name) }]}
					reload={refetch}
				/>
			)}
		</Show>
	);
}
