// DNS → Query Log: filterable recent DNS decisions from dns_log with
// search, kind/qtype/limit filters, optional 5s auto-refresh, and hairline table.
import { For, createMemo, createSignal, type JSX } from 'solid-js';
import { rpc, type DnsLogItem } from '~/api/openont';
import { t } from '~/i18n';
import { usePoll } from '~/lib/poll';
import { notifyError } from '~/ui/notify';
import { View, useView } from '../network/view';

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

const pad2 = (n: number) => (n < 10 ? '0' + n : String(n));

function fmtTime(ts: unknown): { short: string; full: string } {
	const n = parseInt(String(ts), 10);
	if (!n) {
		const raw = (ts as string) || '—';
		return { short: raw, full: raw };
	}
	try {
		const d = new Date(n * 1000);
		const now = new Date();
		const hms = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
		const sameDay =
			d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
		return {
			short: sameDay ? hms : `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hms}`,
			full: d.toLocaleString()
		};
	} catch {
		const raw = String(ts);
		return { short: raw, full: raw };
	}
}

function actionMeta(action: string | undefined): { dot: string; dotCls: string; color: string; label: string } {
	const a = (action || '').toLowerCase();
	if (a === 'block' || a === 'blocked')
		return { dot: 'var(--bw-danger)', dotCls: 'oi-dot oi-dot-err', color: 'var(--bw-danger)', label: t('Blocked') };
	if (a === 'accel')
		return { dot: 'var(--bw-blue-500)', dotCls: 'oi-dot', color: 'var(--bw-blue-500)', label: t('Accelerated') };
	if (a === 'rewrite')
		return { dot: 'var(--bw-warn)', dotCls: 'oi-dot oi-dot-warn', color: 'var(--bw-warn)', label: a };
	if (a === 'cache' || a === 'cached')
		return { dot: 'var(--bw-success)', dotCls: 'oi-dot oi-dot-ok', color: 'var(--bw-gray-700)', label: a };
	return { dot: 'var(--bw-gray-300)', dotCls: 'oi-dot', color: 'var(--bw-gray-700)', label: action || '—' };
}

function ActionPill(props: { action: string | undefined }) {
	const m = () => actionMeta(props.action);
	return (
		<span class="o-pill" style={{ color: m().color }}>
			<span
				class={m().dotCls}
				aria-hidden="true"
				style={{
					display: 'inline-block',
					width: '7px',
					height: '7px',
					'border-radius': '50%',
					flex: 'none',
					background: m().dot
				}}
			/>
			{m().label}
		</span>
	);
}

const load = () => rpc.dnsLog(200, 'all').then((d) => (d && d.items) || []);

function Page(props: { initial: DnsLogItem[] }): JSX.Element {
	const [rows, setRows] = createSignal(props.initial);
	const [kind, setKind] = createSignal('all');
	const [limit, setLimit] = createSignal(200);
	const [qtype, setQtype] = createSignal('');
	const [query, setQuery] = createSignal('');
	const [live, setLive] = createSignal(false);
	const [busy, setBusy] = createSignal(false);

	const refresh = (silent = false) => {
		if (!silent) setBusy(true);
		return rpc
			.dnsLog(limit(), kind())
			.then(
				(res) => setRows((res && res.items) || []),
				(e) => {
					if (!silent) notifyError(e);
				}
			)
			.finally(() => {
				if (!silent) setBusy(false);
			});
	};

	usePoll(() => {
		if (live()) return refresh(true);
	}, 5);

	const qtypes = createMemo(() => {
		const set = new Set<string>();
		for (const r of rows()) if (r.qtype) set.add(r.qtype);
		return Array.from(set).sort();
	});

	const visible = createMemo(() => {
		const q = query().trim().toLowerCase();
		const qt = qtype();
		return rows().filter((r) => {
			if (qt && r.qtype !== qt) return false;
			if (!q) return true;
			return (
				(r.name || '').toLowerCase().includes(q) ||
				(r.client || '').toLowerCase().includes(q) ||
				(r.detail || '').toLowerCase().includes(q) ||
				(r.action || '').toLowerCase().includes(q)
			);
		});
	});

	return (
		<div class="cbi-map">
			<div class="cbi-map-descr">
				{t('Recent decisions from the DNS service. Blocked names are not written into the application class map.')}
			</div>

			<div class="cbi-section">
				<div class="o-log-toolbar">
					<div class="o-crud-toolbar">
						<input
							type="text"
							class="o-toolbar-search"
							placeholder={t('Search…')}
							value={query()}
							onInput={(e) => setQuery(e.currentTarget.value)}
						/>
						<select
							class="o-toolbar-select"
							aria-label={t('Action')}
							value={kind()}
							onChange={(e) => {
								setKind(e.currentTarget.value);
								void refresh();
							}}
						>
							<option value="all">{t('All')}</option>
							<option value="block">{t('Blocked')}</option>
							<option value="accel">{t('Accelerated')}</option>
						</select>
						<select
							class="o-toolbar-select"
							aria-label={t('Type')}
							value={qtype()}
							onChange={(e) => setQtype(e.currentTarget.value)}
						>
							<option value="">{t('Type')}: {t('All')}</option>
							<For each={qtypes()}>{(qt) => <option value={qt}>{qt}</option>}</For>
						</select>
						<select
							class="o-toolbar-select"
							aria-label={t('Query log size')}
							value={String(limit())}
							onChange={(e) => {
								setLimit(parseInt(e.currentTarget.value, 10) || 200);
								void refresh();
							}}
						>
							<option value="100">100</option>
							<option value="200">200</option>
							<option value="500">500</option>
						</select>
					</div>

					<div class="o-crud-toolbar">
						<span
							style={{
								'font-size': '12px',
								color: 'var(--bw-gray-500)',
								'font-variant-numeric': 'tabular-nums'
							}}
						>
							{visible().length === rows().length ? String(rows().length) : `${visible().length} / ${rows().length}`}
						</span>
						<button
							type="button"
							class="btn"
							aria-pressed={live() ? 'true' : 'false'}
							onClick={() => setLive((v) => !v)}
						>
							<span
								class={'oi-dot' + (live() ? ' oi-dot-ok' : '')}
								aria-hidden="true"
								style={{
									display: 'inline-block',
									width: '7px',
									height: '7px',
									'border-radius': '50%',
									flex: 'none',
									background: live() ? 'var(--bw-success)' : 'var(--bw-gray-300)'
								}}
							/>
							{t('Auto refresh 5s')}
						</button>
						<button
							type="button"
							class={'btn' + (busy() ? ' spinning' : '')}
							disabled={busy()}
							onClick={() => void refresh()}
						>
							{t('Refresh')}
						</button>
					</div>
				</div>

				<div class="cbi-section-node">
					<table class="o-table">
						<thead>
							<tr>
								<th>{t('Time')}</th>
								<th>{t('Client')}</th>
								<th>{t('Name')}</th>
								<th>{t('Type')}</th>
								<th>{t('Action')}</th>
								<th>{t('Detail')}</th>
							</tr>
						</thead>
						<tbody>
							<For
								each={visible()}
								fallback={
									<tr>
										<td class="cbi-empty" colSpan={6}>
											{t('No queries yet.')}
										</td>
									</tr>
								}
							>
								{(row) => {
									const ts = fmtTime(row.time);
									return (
										<tr>
											<td
												title={ts.full}
												style={{
													...MONO,
													'font-variant-numeric': 'tabular-nums',
													'white-space': 'nowrap',
													color: 'var(--bw-gray-500)'
												}}
											>
												{ts.short}
											</td>
											<td style={{ ...MONO, 'font-variant-numeric': 'tabular-nums', 'white-space': 'nowrap' }}>
												{row.client || '—'}
											</td>
											<td style={{ ...MONO, color: 'var(--bw-gray-900)', 'min-width': '160px', 'word-break': 'break-all' }}>
												{row.name || '—'}
											</td>
											<td>{row.qtype ? <span style={TAG}>{row.qtype}</span> : '—'}</td>
											<td style={{ 'white-space': 'nowrap' }}>
												<ActionPill action={row.action} />
											</td>
											<td
												style={{
													...MONO,
													'font-variant-numeric': 'tabular-nums',
													'white-space': 'nowrap',
													color: 'var(--bw-gray-500)'
												}}
											>
												{row.detail || '—'}
											</td>
										</tr>
									);
								}}
							</For>
						</tbody>
					</table>
				</div>
			</div>
		</div>
	);
}

export default function Log(): JSX.Element {
	const [data] = useView(load);
	return <View data={data()}>{(d) => <Page initial={d} />}</View>;
}
