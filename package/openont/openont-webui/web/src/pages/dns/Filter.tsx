// DNS → Filtering: manual rules, blocklist subscriptions, local rewrites, and bypass clients.
// Loads page_dns.filter and mutates via dns_filter_set / dns_blocklist_set / dns_rewrite_set / dns_client_set / dns_*_del.
import { createResource, Show } from 'solid-js';
import { rpc, type Blocklist, type DnsClient, type DnsFilter, type FilterRule, type Rewrite } from '~/api/openont';
import { t } from '~/i18n';
import { CrudTable } from '~/ui/CrudTable';
import { notifyError } from '~/ui/notify';

const empty: DnsFilter = { rules: [], blocklists: [], rewrites: [], clients: [] };

const load = (): Promise<DnsFilter> =>
	rpc.pageDns().then(
		(d) => ({ ...empty, ...(d?.filter ?? {}) }),
		(e) => {
			notifyError(e);
			return empty;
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

export default function Filter() {
	const [data, { refetch }] = createResource(load);

	return (
		<Show when={data.latest} fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(d) => (
				<div>
					<CrudTable<FilterRule, unknown>
						sectionTitle={t('Rules')}
						description={t(
							'Whitelist rules win over an equal or broader block. Supported syntax: ||domain^ (with subdomains), |domain^ (exact), @@ exceptions, 0.0.0.0 host, /regex/, and a plain domain.'
						)}
						emptyText={t('No manual rules.')}
						rows={d().rules ?? []}
						toolbar={{ add: true, search: true, searchKeys: ['text', 'client'] }}
						columns={[
							{
								key: 'text',
								label: t('Rule'),
								format: (row) => (row.text ? <span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.text}</span> : null)
							},
							{
								key: 'client',
								label: t('Client'),
								format: (row) =>
									row.client ? (
										<span style={MONO}>{row.client}</span>
									) : (
										<span style={{ color: 'var(--bw-gray-500)' }}>{t('Any')}</span>
									)
							}
						]}
						fields={[
							{ key: 'text', label: t('Rule'), type: 'text', placeholder: '||ads.example^' },
							{ key: 'client', label: t('Client'), type: 'text', placeholder: t('Optional IP') }
						]}
						defaults={{ text: '', client: '' }}
						formTitle={(row) => (row && row.id ? t('Edit rule') : t('Add rule'))}
						actions={{
							save: (v, row) => rpc.dnsFilterSet({ id: s(row?.id), text: s(v.text), client: s(v.client) }),
							delete: (row) => rpc.dnsDel('filter', row.id)
						}}
						reload={refetch}
					/>
					<CrudTable<Blocklist, unknown>
						sectionTitle={t('Blocklists')}
						description={t('Downloaded lists use the same rule syntax. A failed download keeps the previous copy.')}
						emptyText={t('No blocklists.')}
						rows={d().blocklists ?? []}
						columns={[
							{
								key: 'name',
								label: t('Name'),
								format: (row) =>
									row.name ? <span style={{ 'font-weight': '500', color: 'var(--bw-gray-900)' }}>{row.name}</span> : null
							},
							{
								key: 'url',
								label: t('URL'),
								format: (row) =>
									row.url ? (
										<span
											title={row.url}
											style={{
												...MONO,
												display: 'inline-block',
												'max-width': '340px',
												overflow: 'hidden',
												'text-overflow': 'ellipsis',
												'white-space': 'nowrap',
												'vertical-align': 'bottom'
											}}
										>
											{row.url}
										</span>
									) : null
							},
							{
								key: 'refresh',
								label: t('Refresh'),
								format: (row) =>
									row.refresh ? <span style={{ ...MONO, 'font-variant-numeric': 'tabular-nums' }}>{row.refresh}</span> : null
							},
							{ key: 'enabled', label: t('State'), format: (row) => <StatePill on={!!row.enabled} /> }
						]}
						fields={[
							{ key: 'name', label: t('Name'), type: 'text' },
							{ key: 'url', label: t('URL'), type: 'text' },
							{ key: 'refresh', label: t('Refresh'), type: 'text', placeholder: '24h' },
							{
								key: 'enabled',
								label: t('Enabled'),
								type: 'select',
								options: [
									['1', t('Enabled')],
									['0', t('Disabled')]
								],
								deserialize: (row) => (row.enabled ? '1' : '0')
							}
						]}
						defaults={{ name: '', url: '', refresh: '24h', enabled: '1' }}
						formTitle={(row) => (row && row.id ? t('Edit blocklist') : t('Add blocklist'))}
						actions={{
							save: (v, row) =>
								rpc.dnsBlocklistSet({
									id: s(row?.id),
									name: s(v.name),
									url: s(v.url),
									enabled: s(v.enabled) || '0',
									refresh: s(v.refresh) || '24h'
								}),
							delete: (row) => rpc.dnsDel('blocklist', row.id)
						}}
						reload={refetch}
					/>
					<CrudTable<Rewrite, unknown>
						sectionTitle={t('Rewrites')}
						description={t('A matching rewrite is answered locally and is not filtered.')}
						emptyText={t('No rewrites.')}
						rows={d().rewrites ?? []}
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
								key: 'type',
								label: t('Type'),
								format: (row) => (row.type ? <span style={TAG}>{row.type.toUpperCase()}</span> : null)
							},
							{
								key: 'value',
								label: t('Value'),
								format: (row) => (row.value ? <span style={MONO}>{row.value}</span> : null)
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
							{
								key: 'type',
								label: t('Type'),
								type: 'select',
								options: [
									['A', 'A'],
									['AAAA', 'AAAA'],
									['CNAME', 'CNAME']
								]
							},
							{ key: 'value', label: t('Value'), type: 'text' }
						]}
						defaults={{ pattern: '', match: 'suffix', type: 'A', value: '' }}
						formTitle={(row) => (row && row.id ? t('Edit rewrite') : t('Add rewrite'))}
						actions={{
							save: (v, row) =>
								rpc.dnsRewriteSet({
									id: s(row?.id),
									pattern: s(v.pattern),
									match: s(v.match) || 'suffix',
									type: s(v.type) || 'A',
									value: s(v.value)
								}),
							delete: (row) => rpc.dnsDel('rewrite', row.id)
						}}
						reload={refetch}
					/>
					<CrudTable<DnsClient, unknown>
						sectionTitle={t('Filtering bypass')}
						description={t(
							'These clients still use rewrites, acceleration and upstream groups, but skip block and allow rules.'
						)}
						emptyText={t('No bypass clients.')}
						rows={d().clients ?? []}
						columns={[
							{
								key: 'address',
								label: t('Address'),
								format: (row) =>
									row.address ? <span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.address}</span> : null
							}
						]}
						fields={[{ key: 'address', label: t('Address'), type: 'text' }]}
						defaults={{ address: '' }}
						formTitle={(row) => (row && row.id ? t('Edit client') : t('Add client'))}
						actions={{
							save: (v, row) => rpc.dnsClientSet({ id: s(row?.id), address: s(v.address) }),
							delete: (row) => rpc.dnsDel('client', row.id)
						}}
						reload={refetch}
					/>
				</div>
			)}
		</Show>
	);
}
