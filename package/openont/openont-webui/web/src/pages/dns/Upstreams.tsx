// DNS → Upstreams: upstream DNS servers and domain routing rules.
// Loads page_dns (upstreams + domains) and mutates via dns_upstream_set / dns_domain_set / dns_*_del.
import { createResource, Show } from 'solid-js';
import { rpc, type DomainRule, type Upstream } from '~/api/openont';
import { t } from '~/i18n';
import { CrudTable, type CrudField } from '~/ui/CrudTable';
import { notifyError } from '~/ui/notify';

type Data = { upstreams: Upstream[]; domains: DomainRule[] };

const load = (): Promise<Data> =>
	rpc.pageDns().then(
		(d) => ({ upstreams: d?.upstreams?.upstreams ?? [], domains: d?.domains?.domains ?? [] }),
		(e) => {
			notifyError(e);
			return { upstreams: [], domains: [] };
		}
	);

const s = (v: unknown) => (v == null ? '' : String(v));

const MONO = { 'font-family': 'var(--font-mono)', 'font-size': '12.5px' } as const;
const TAG = {
	display: 'inline-block',
	padding: '1px 6px',
	'border-radius': '4px',
	background: 'var(--bw-gray-100)',
	border: '1px solid var(--bw-gray-200)',
	'font-family': 'var(--font-mono)',
	'font-size': '11.5px',
	'font-weight': '500',
	color: 'var(--bw-gray-700)'
} as const;

function protoLabel(p: string | undefined) {
	switch ((p || '').toLowerCase()) {
		case 'udp':
			return 'UDP';
		case 'tcp':
			return 'TCP';
		case 'dot':
			return 'DoT';
		case 'doh':
			return 'DoH';
		default:
			return (p || '—').toUpperCase();
	}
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

export default function Upstreams() {
	const [data, { refetch }] = createResource(load);

	const enField = (): CrudField<unknown> => ({
		key: 'enabled',
		label: t('Enabled'),
		type: 'select',
		options: [
			['1', t('Enabled')],
			['0', t('Disabled')]
		],
		deserialize: (row) => (row.enabled ? '1' : '0')
	});

	return (
		<Show when={data.latest} fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(d) => (
				<div>
					<CrudTable<Upstream, unknown>
						sectionTitle={t('Servers')}
						description={t(
							'DNS servers are queried by group. DoT and DoH addresses must be numeric; the TLS hostname is used for the certificate name.'
						)}
						emptyText={t('No upstream servers.')}
						rows={d().upstreams}
						columns={[
							{
								key: 'name',
								label: t('Name'),
								format: (row) =>
									row.name ? <span style={{ 'font-weight': '500', color: 'var(--bw-gray-900)' }}>{row.name}</span> : null
							},
							{
								key: 'group',
								label: t('Group'),
								format: (row) => (row.group ? <span style={MONO}>{row.group}</span> : null)
							},
							{
								key: 'proto',
								label: t('Protocol'),
								format: (row) => <span style={TAG}>{protoLabel(row.proto)}</span>
							},
							{
								key: 'address',
								label: t('Address'),
								format: (row) =>
									row.address ? (
										<span>
											<span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.address}</span>
											{row.tls_host ? (
												<span style={{ ...MONO, color: 'var(--bw-gray-500)', 'margin-left': '8px', 'font-size': '11.5px' }}>
													{row.tls_host}
												</span>
											) : null}
										</span>
									) : null
							},
							{
								key: 'port',
								label: t('Port'),
								format: (row) =>
									row.port ? <span style={{ ...MONO, 'font-variant-numeric': 'tabular-nums' }}>{row.port}</span> : null
							},
							{ key: 'enabled', label: t('State'), format: (row) => <StatePill on={!!row.enabled} /> }
						]}
						fields={[
							{ key: 'name', label: t('Name'), type: 'text' },
							{ key: 'group', label: t('Group'), type: 'text', placeholder: 'default' },
							{
								key: 'proto',
								label: t('Protocol'),
								type: 'select',
								options: [
									['udp', 'UDP'],
									['tcp', 'TCP'],
									['dot', 'DoT'],
									['doh', 'DoH']
								]
							},
							{ key: 'address', label: t('Address'), type: 'text' },
							{ key: 'port', label: t('Port'), type: 'text' },
							{ key: 'tls_host', label: t('TLS hostname'), type: 'text' },
							{ key: 'doh_path', label: t('DoH path'), type: 'text', placeholder: '/dns-query' },
							enField()
						]}
						defaults={{
							name: '',
							group: 'default',
							proto: 'udp',
							address: '',
							port: '53',
							tls_host: '',
							doh_path: '/dns-query',
							enabled: '1'
						}}
						formTitle={(row) => (row && row.id ? t('Edit upstream') : t('Add upstream'))}
						actions={{
							save: (v, row) =>
								rpc.dnsUpstreamSet({
									id: s(row?.id),
									name: s(v.name),
									group: s(v.group) || 'default',
									proto: s(v.proto) || 'udp',
									address: s(v.address),
									port: s(v.port) || '53',
									tls_host: s(v.tls_host),
									doh_path: s(v.doh_path) || '/dns-query',
									enabled: s(v.enabled) || '1'
								}),
							delete: (row) => rpc.dnsDel('upstream', row.id)
						}}
						rowActions={[
							{ id: 'edit' },
							{ id: 'delete', confirm: (row) => t('Delete upstream %s?', row.name || row.address || '') }
						]}
						reload={refetch}
					/>
					<CrudTable<DomainRule, unknown>
						sectionTitle={t('Domain rules')}
						description={t(
							'Longest suffix wins. The nft set is created in the named table and filled with resolved IPv4 addresses.'
						)}
						emptyText={t('No domain rules. Unmatched names use the default group.')}
						rows={d().domains}
						columns={[
							{
								key: 'pattern',
								label: t('Domain'),
								format: (row) =>
									row.pattern ? <span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.pattern}</span> : null
							},
							{
								key: 'match',
								label: t('Match'),
								format: (row) => (row.match === 'exact' ? t('Exact name') : t('Domain and subdomains'))
							},
							{
								key: 'group',
								label: t('Group'),
								format: (row) => (row.group ? <span style={MONO}>{row.group}</span> : null)
							},
							{
								key: 'nftset',
								label: t('nft set'),
								format: (row) => (row.nftset ? <span style={MONO}>{row.nftset}</span> : null)
							}
						]}
						fields={[
							{ key: 'pattern', label: t('Domain'), type: 'text' },
							{
								key: 'match',
								label: t('Match'),
								type: 'select',
								options: [
									['suffix', t('Domain and subdomains')],
									['exact', t('Exact name')]
								]
							},
							{ key: 'group', label: t('Group'), type: 'text' },
							{ key: 'nftset', label: t('nft set'), type: 'text', placeholder: 'inet/openont/example' }
						]}
						defaults={{ pattern: '', match: 'suffix', group: 'default', nftset: '' }}
						formTitle={(row) => (row && row.id ? t('Edit domain rule') : t('Add domain rule'))}
						actions={{
							save: (v, row) =>
								rpc.dnsDomainSet({
									id: s(row?.id),
									pattern: s(v.pattern),
									match: s(v.match) || 'suffix',
									group: s(v.group) || 'default',
									nftset: s(v.nftset)
								}),
							delete: (row) => rpc.dnsDel('domain', row.id)
						}}
						reload={refetch}
					/>
				</div>
			)}
		</Show>
	);
}
