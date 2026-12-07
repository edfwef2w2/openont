// Application DPI status view: summary metrics (.o-kv-grid) and detail table
// (.o-table) backed by openont.live_dpi with a manual Refresh button.
import { createSignal, Show, type JSX } from 'solid-js';
import { rpc, type DpiStatus } from '~/api/openont';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';

type Dpi = Partial<DpiStatus> & { classifier?: string };

const num = (v: number | null | undefined) => (v != null && !Number.isNaN(v) ? v : 0);
const fmtCount = (v: number | null | undefined) => num(v).toLocaleString();

function StatusDot(props: { ok: boolean; warn?: boolean }) {
	const color = () => (props.ok ? 'var(--bw-success)' : props.warn ? 'var(--bw-danger)' : 'var(--bw-gray-300)');
	return (
		<span
			aria-hidden="true"
			style={{
				width: '7px',
				height: '7px',
				'border-radius': '50%',
				background: color(),
				'flex-shrink': 0,
				display: 'inline-block'
			}}
		/>
	);
}

function BoolCell(props: { on: boolean; warnOff?: boolean }) {
	return (
		<span class="o-pill" style={{ color: props.on ? 'var(--bw-gray-900)' : 'var(--bw-gray-500)' }}>
			<StatusDot ok={props.on} warn={props.warnOff && !props.on} />
			<span>{props.on ? t('Yes') : t('No')}</span>
		</span>
	);
}

const monoNum = {
	'font-family': 'var(--font-mono)',
	'font-variant-numeric': 'tabular-nums'
} as const;

export default function Dpi() {
	const [dpi, setDpi] = createSignal<Dpi>();
	const [busy, setBusy] = createSignal(false);
	const [err, setErr] = createSignal<string | null>(null);

	const refresh = async () => {
		if (busy()) return;
		setBusy(true);
		try {
			const res = await rpc.liveDpi();
			setDpi(res || {});
			setErr(null);
		} catch (e) {
			setErr(errText(e));
			if (!dpi()) setDpi({});
		} finally {
			setBusy(false);
		}
	};

	void refresh();

	const row = (label: string, value: () => JSX.Element) => (
		<tr>
			<td style={{ width: '240px', color: 'var(--bw-gray-500)' }}>{label}</td>
			<td>{value()}</td>
		</tr>
	);

	return (
		<div class="cbi-map">
			<div class="o-section-bar" style={{ 'margin-bottom': '6px' }}>
				<h2 class="o-page-title" style={{ margin: 0 }} {...{ name: 'content' }}>
					{t('Application DPI')}
				</h2>
				<button
					type="button"
					class={'btn' + (busy() ? ' spinning' : '')}
					disabled={busy()}
					onClick={() => void refresh()}
				>
					{t('Refresh')}
				</button>
			</div>
			<p class="o-page-descr">
				{t(
					'Traffic distribution on the overview uses deep packet inspection (TLS SNI, HTTP Host, L7 signatures) via NFQUEUE. Flow offload may reduce classification coverage for already-offloaded flows.'
				)}
			</p>

			<Show when={err()}>
				{(msg) => <div class="alert-message warning">{msg()}</div>}
			</Show>

			<Show when={dpi()} fallback={<p class="spinning">{t('Loading view…')}</p>}>
				{(d) => {
					const engineMeta = () => [d().engine || d().classifier, d().dpi_mode].filter(Boolean).join(' · ') || '—';
					const drops = () => num(d().queue_drops);
					return (
						<>
							<div class="o-kv-grid">
								<div class="o-kv-item">
									<div class="o-kv-label">{t('DPI running')}</div>
									<div class="o-kv-val">
										<StatusDot ok={!!d().dpi_running} warn />
										<span>{d().dpi_running ? t('Running') : t('Off')}</span>
									</div>
									<div class="o-kv-sub" style={{ 'font-family': 'var(--font-mono)' }}>
										{engineMeta()}
									</div>
								</div>

								<div class="o-kv-item">
									<div class="o-kv-label">{t('Last sample classified')}</div>
									<div class="o-kv-val">{num(d().classified_ratio) + '%'}</div>
									<div class="o-kv-sub" style={{ 'font-variant-numeric': 'tabular-nums' }}>
										{t('Last sample unclassified') + ': ' + num(d().unknown_ratio) + '%'}
									</div>
								</div>

								<div class="o-kv-item">
									<div class="o-kv-label">{t('Flows classified')}</div>
									<div class="o-kv-val">{fmtCount(d().flows_classified)}</div>
									<div class="o-kv-sub" style={{ 'font-variant-numeric': 'tabular-nums' }}>
										{t('Flows seen') + ': ' + fmtCount(d().flows_seen)}
									</div>
								</div>

								<div class="o-kv-item">
									<div class="o-kv-label">{t('Queue packets')}</div>
									<div class="o-kv-val">{fmtCount(d().queue_pkts)}</div>
									<div
										class="o-kv-sub"
										style={{
											'font-variant-numeric': 'tabular-nums',
											color: drops() > 0 ? 'var(--bw-warn)' : undefined
										}}
									>
										{t('Queue drops') + ': ' + fmtCount(d().queue_drops)}
									</div>
								</div>
							</div>

							<section class="cbi-section">
								<h3>{t('Detail')}</h3>
								<table class="o-table">
									<thead>
										<tr>
											<th>{t('Name')}</th>
											<th>{t('Value')}</th>
										</tr>
									</thead>
									<tbody>
										{row(t('DPI engine'), () => (
											<span style={{ 'font-family': 'var(--font-mono)' }}>{d().engine || d().classifier || '—'}</span>
										))}
										{row(t('DPI binary installed'), () => <BoolCell on={!!d().binary_present} warnOff />)}
										{row(t('DPI running'), () => <BoolCell on={!!d().dpi_running} warnOff />)}
										{row(t('DPI mode'), () => (
											<span style={{ 'font-family': 'var(--font-mono)' }}>{d().dpi_mode || '—'}</span>
										))}
										{row(t('DNS classify running'), () => <BoolCell on={!!d().classify_running} />)}
										{row(t('IP class map entries'), () => <span style={monoNum}>{fmtCount(d().map_entries)}</span>)}
										{row(t('DNS log present'), () => <BoolCell on={!!d().dns_log_ok} />)}
										{row(t('Flows seen'), () => <span style={monoNum}>{fmtCount(d().flows_seen)}</span>)}
										{row(t('Flows classified'), () => <span style={monoNum}>{fmtCount(d().flows_classified)}</span>)}
										{row(t('Labeled flow entries'), () => <span style={monoNum}>{fmtCount(d().flow_entries)}</span>)}
										{row(t('Queue packets'), () => <span style={monoNum}>{fmtCount(d().queue_pkts)}</span>)}
										{row(t('Queue drops'), () => (
											<span style={{ ...monoNum, color: drops() > 0 ? 'var(--bw-warn)' : undefined }}>
												{fmtCount(d().queue_drops)}
											</span>
										))}
										{row(t('Last sample classified'), () => <span style={monoNum}>{num(d().classified_ratio) + '%'}</span>)}
										{row(t('Last sample unclassified'), () => <span style={monoNum}>{num(d().unknown_ratio) + '%'}</span>)}
									</tbody>
								</table>
							</section>
						</>
					);
				}}
			</Show>
		</div>
	);
}
