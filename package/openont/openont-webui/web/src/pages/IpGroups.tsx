// Network → IP Groups: named IP/CIDR lists used by port mapping access control.
// Loads page_nat.ipgroups (with reference counts) and mutates via ipgroup_set / ipgroup_del.
import { createResource, Show } from 'solid-js';
import { rpc, type IpGroup } from '~/api/openont';
import { t } from '~/i18n';
import { CrudTable } from '~/ui/CrudTable';
import { notifyError } from '~/ui/notify';

const load = (): Promise<IpGroup[]> =>
	rpc.pageNat().then(
		(d) => d?.ipgroups?.groups ?? [],
		(e) => {
			notifyError(e);
			return [];
		}
	);

const s = (v: unknown) => (v == null ? '' : String(v));

const MONO = { 'font-family': 'var(--font-mono)', 'font-size': '12.5px', 'font-variant-numeric': 'tabular-nums' } as const;

export default function IpGroups() {
	const [data, { refetch }] = createResource(load);

	return (
		<Show when={data.latest} fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(groups) => (
				<CrudTable<IpGroup>
					title={t('IP Groups')}
					description={t('Named lists of IP addresses or networks used by port mapping access control.')}
					emptyText={t('No groups yet. Port mapping can use a group to restrict source IPs.')}
					rows={groups()}
					toolbar={{ add: true, search: true, searchKeys: ['id', 'name', 'comment'] }}
					columns={[
						{
							key: 'id',
							label: 'ID',
							format: (row) => (row.id ? <span style={MONO}>{row.id}</span> : null)
						},
						{
							key: 'name',
							label: t('Name'),
							format: (row) =>
								row.name ? <span style={{ 'font-weight': '500', color: 'var(--bw-gray-900)' }}>{row.name}</span> : null
						},
						{
							key: 'entries',
							label: t('Members'),
							format: (row) => {
								const e = row.entries ?? [];
								if (!e.length) return null;
								return (
									<span title={e.join(', ')}>
										<span style={{ color: 'var(--bw-gray-500)', 'font-variant-numeric': 'tabular-nums', 'margin-right': '6px' }}>
											{e.length} ·
										</span>
										<span style={MONO}>{e.slice(0, 3).join(', ')}</span>
										{e.length > 3 ? <span style={{ color: 'var(--bw-gray-500)' }}> +{e.length - 3}</span> : null}
									</span>
								);
							}
						},
						{
							key: 'refs',
							label: t('References'),
							format: (row) => (
								<span
									style={{
										'font-variant-numeric': 'tabular-nums',
										color: row.refs > 0 ? 'var(--bw-gray-900)' : 'var(--bw-gray-500)'
									}}
								>
									{t('%d mapping(s)', row.refs || 0)}
								</span>
							)
						},
						{
							key: 'comment',
							label: t('Comment'),
							format: (row) => (row.comment ? <span style={{ color: 'var(--bw-gray-500)' }}>{row.comment}</span> : null)
						}
					]}
					fields={[
						{ key: 'id', label: 'ID', type: 'text' },
						{ key: 'name', label: t('Name'), type: 'text' },
						{ key: 'comment', label: t('Comment'), type: 'text' },
						{
							key: 'entries',
							label: t('Members'),
							type: 'textarea',
							rows: 6,
							placeholder: t('One IP or CIDR per line'),
							deserialize: (row) => ((row.entries as string[] | undefined) ?? []).join('\n'),
							serialize: (v) => String(v || '').split(/[\s,]+/).filter(Boolean)
						}
					]}
					defaults={{ id: '', name: '', comment: '', entries: [] }}
					formTitle={(row) => (row && row.id ? t('Edit IP group') : t('Add IP group'))}
					actions={{
						save: (v) => {
							const id = s(v.id) || s(v.name);
							return rpc.ipgroupSet({
								id,
								name: s(v.name) || id,
								comment: s(v.comment),
								entries: Array.isArray(v.entries) ? (v.entries as string[]) : []
							});
						},
						delete: (row) => rpc.ipgroupDel(row.id)
					}}
					rowActions={[
						{ id: 'edit' },
						{
							id: 'delete',
							guard: (row) => !(row.refs > 0),
							guardMessage: (row) =>
								t('This group is still referenced by %d port mapping(s). Update those first.', row.refs),
							confirm: (row) => t('Delete group %s?', row.id)
						}
					]}
					reload={refetch}
				/>
			)}
		</Show>
	);
}
