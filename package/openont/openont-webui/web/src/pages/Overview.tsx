// Port of luci-mod-openont view/openont/overview.js: profile, rate, host and
// interface cards plus the app-traffic donut and 5-minute rate charts.
// Same DOM ids/classes as the old view (theme.css keys on them), same
// polling (overview 5 s, history 15 s) and chart paint sequence.
import { createResource, createSignal, For, Show } from 'solid-js';
import { rpc, type History, type Iface, type Overview as Ov } from '~/api/openont';
import { drawPie, drawRateCharts, rateParts, resyncHover, useDashCharts, type RatePoint } from '~/charts';
import { t } from '~/i18n';
import { fmtUptime } from '~/lib/format';
import { usePoll } from '~/lib/poll';
import { StatusDot } from './network/view';

const RATE_SPAN = 300;

export default function Overview() {
	// load(): overview + history(30) go out in one tick -> one batched request.
	const [data] = createResource(() => Promise.all([rpc.overview(), rpc.history(30)]));
	return (
		<Show
			when={data()}
			fallback={
				<Show when={data.error} fallback={<p class="spinning">{t('Loading view…')}</p>}>
					<div class="alert-message warning">{String((data.error as Error)?.message ?? data.error)}</div>
				</Show>
			}
		>
			{(d) => <Dash ov={d()[0] || ({} as Ov)} hist={d()[1] || {}} />}
		</Show>
	);
}

function Dash(props: { ov: Ov; hist: History }) {
	let root!: HTMLDivElement;
	const charts = useDashCharts(() => root);
	const st = charts.state;

	const [ov, setOv] = createSignal<Ov>(props.ov);
	const [pieWindow, setPieWindow] = createSignal(30);
	const [pieNote, setPieNote] = createSignal('');

	const applyHistory = (hist: History) => {
		if (hist && hist.apps) st.lastApps = hist.apps;
		if (hist && hist.points && hist.points.length) {
			const cutoff = Date.now() / 1000 - RATE_SPAN;
			const pts = hist.points.filter((p) => p.t >= cutoff);
			if (pts.length) {
				st.rateWindow = pts.map((p): RatePoint => ({ t: p.t, tx: p.tx_bps || 0, rx: p.rx_bps || 0 }));
				drawRateCharts(st);
			}
		}
	};

	/** Title stays "App traffic"; the note only says when fewer minutes than selected were sampled. */
	const updatePieTitle = (hist: History) => {
		const selected = pieWindow() || 30;
		const eff = hist && hist.effective_window != null ? parseInt(String(hist.effective_window), 10) : selected;
		if (!eff || eff <= 0) return setPieNote(t('Sampling…'));
		setPieNote(eff < selected ? t('%d min sampled', eff) : '');
	};

	const refreshHistory = async () => {
		const h = (await rpc.history(pieWindow() || 30)) || {};
		applyHistory(h);
		st.lastApps = h.apps || {};
		drawPie(st, st.lastApps);
		updatePieTitle(h);
		resyncHover(st);
	};

	const pushRate = (tx: number, rx: number) => {
		const now = Date.now() / 1000;
		st.rateWindow.push({ t: now, tx, rx });
		const cutoff = now - RATE_SPAN;
		st.rateWindow = st.rateWindow.filter((p) => p.t >= cutoff);
	};

	// render(): initial state; useDashCharts paints after mount (two frames).
	st.rateWindow = [];
	st.lastApps = (props.hist && props.hist.apps) || {};
	applyHistory(props.hist);
	updatePieTitle(props.hist);

	usePoll(async () => {
		const o = ((await rpc.overview()) || {}) as Ov;
		setOv(o);
		pushRate(o.tx_bps || 0, o.rx_bps || 0);
		drawRateCharts(st);
		resyncHover(st);
	}, 5);
	usePoll(refreshHistory, 15);

	const tx = () => rateParts(ov().tx_bps);
	const rx = () => rateParts(ov().rx_bps);
	const n = (v: number | undefined) => String(v || 0);
	const hasCpu = () => typeof ov().cpu === 'number' && !Number.isNaN(ov().cpu);
	const hasMem = () => typeof ov().mem === 'number' && !Number.isNaN(ov().mem);

	const wanUp = () => !!ov().wan_connected;

	return (
		<div class="cbi-map o-ov" ref={root}>
			<div class="o-section-bar o-page-head">
				<h2 class="o-page-title" {...{ name: 'content' }}>
					{t('Overview')}
				</h2>
				<Show when={hasCpu() || hasMem()}>
					<div class="o-sys-meters">
						<Show when={hasCpu()}>
							<Meter label={t('CPU')} value={ov().cpu} />
						</Show>
						<Show when={hasMem()}>
							<Meter label={t('Memory')} value={ov().mem} />
						</Show>
					</div>
				</Show>
			</div>
			<div class="cbi-map-descr">{t('Live status of the WAN link, clients, interfaces and traffic.')}</div>

			{/* Tier 1: the only raised card on the page — link state and live rates */}
			<div class={'o-hero' + (wanUp() ? '' : ' is-down')} id="o-profile">
				<div class="o-hero-cell o-hero-status">
					<div class="o-hero-lbl">{t('WAN')}</div>
					<div class="o-hero-state">
						<StatusDot tone={wanUp() ? 'ok' : 'err'} />
						<span id="o-wan-state">{wanUp() ? t('Connected') : t('Disconnected')}</span>
					</div>
					<div class="o-hero-sub" id="o-uptime">
						{(ov().hostname || 'OpenONT') + ' · ' + t('Uptime') + ' ' + fmtUptime(ov().uptime_sec)}
					</div>
				</div>
				<div class="o-hero-cell o-rate-line up">
					<div class="o-hero-lbl">
						<i class="o-key" aria-hidden="true" />
						{t('Upload')}
					</div>
					<div class="o-hero-num">
						<span id="o-tx-val">{tx().v}</span>
						<span class="o-hero-unit" id="o-tx-unit">
							{tx().u}
						</span>
					</div>
				</div>
				<div class="o-hero-cell o-rate-line down">
					<div class="o-hero-lbl">
						<i class="o-key" aria-hidden="true" />
						{t('Download')}
					</div>
					<div class="o-hero-num">
						<span id="o-rx-val">{rx().v}</span>
						<span class="o-hero-unit" id="o-rx-unit">
							{rx().u}
						</span>
					</div>
				</div>
			</div>

			{/* Tier 2: live rate history, full width */}
			<div class="cbi-section o-ov-rates">
				<h3>{t('Upload / download rate (last 5 minutes)')}</h3>
				<div class="o-rate-pair">
					<div class="o-chart-box sm">
						<canvas id="o-rate-up-canvas" width={640} height={140} />
						<div id="o-rate-tip-up" class="o-chart-tip" />
					</div>
					<div class="o-chart-box sm">
						<canvas id="o-rate-down-canvas" width={640} height={120} />
						<div id="o-rate-tip-down" class="o-chart-tip" />
					</div>
				</div>
			</div>

			{/* Tier 3: supporting detail, kept quiet */}
			<div class="cbi-section">
				<div class="o-ov-detail">
					<div class="o-ov-col">
						<h3>{t('Interface status')}</h3>
						<dl class="o-inline-stats">
							<div>
								<dt>{t('Hosts')}</dt>
								<dd id="o-hosts">{n(ov().hosts)}</dd>
							</div>
							<div>
								<dt>{t('Wired')}</dt>
								<dd id="o-wired">{n(ov().wired)}</dd>
							</div>
							<div>
								<dt>{t('Connections')}</dt>
								<dd id="o-conns">{n(ov().connections)}</dd>
							</div>
							<div>
								<dt>{t('DHCP pool free')}</dt>
								<dd id="o-dhcp-rem">{n(ov().dhcp_remaining)}</dd>
							</div>
						</dl>
						<table class="oi-table" id="o-if-list">
							<thead>
								<tr>
									<th>{t('Interface')}</th>
									<th>{t('Protocol')}</th>
									<th>{t('IP address')}</th>
									<th>{t('Ports')}</th>
								</tr>
							</thead>
							<tbody>
								<For
									each={ov().interfaces || []}
									fallback={
										<tr>
											<td colSpan={4} class="oi-faint">
												{t('Bind interfaces under Network → Interfaces')}
											</td>
										</tr>
									}
								>
									{(ifc) => <IfaceRow ifc={ifc} />}
								</For>
							</tbody>
						</table>
					</div>
					<div class="o-ov-col">
						<div class="o-section-bar">
							<h3 id="o-pie-title">
								{t('App traffic')}
								<Show when={pieNote()}>
									<span class="o-title-note">{pieNote()}</span>
								</Show>
							</h3>
							<select
								class="o-select o-toolbar-select o-select-compact"
								id="o-pie-window"
								aria-label={t('Time range')}
								onChange={(e) => {
									setPieWindow(parseInt(e.currentTarget.value, 10) || 30);
									void refreshHistory();
								}}
							>
								<option value="30" selected={pieWindow() === 30}>
									{t('Last 30 minutes')}
								</option>
								<option value="60" selected={pieWindow() === 60}>
									{t('Last 1 hour')}
								</option>
								<option value="1440" selected={pieWindow() === 1440}>
									{t('Last 1 day')}
								</option>
							</select>
						</div>
						<div class="o-chart-box o-pie-box" id="o-pie-box">
							<canvas id="o-pie-canvas" width={320} height={260} />
							<div id="o-pie-tip" class="o-chart-tip" />
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

function Meter(props: { label: string; value: number }) {
	const pct = () => Math.max(0, Math.min(100, Math.round(props.value)));
	return (
		<div class="o-meter" title={`${props.label} ${pct()}%`}>
			<span class="o-meter-lbl">{props.label}</span>
			<span class="o-meter-bar" aria-hidden="true">
				<span style={{ width: pct() + '%' }} classList={{ hot: pct() >= 85 }} />
			</span>
			<strong>{pct()}%</strong>
		</div>
	);
}

function IfaceRow(props: { ifc: Iface }) {
	const ifc = () => props.ifc;
	const up = () => !!(ifc().up || (ifc() as Iface & { link?: string }).link === 'up');
	return (
		<tr>
			<td>
				<span class="o-if-name" title={up() ? t('Connected') : t('Disconnected')}>
					<StatusDot tone={up() ? 'ok' : 'err'} />
					{ifc().name || '?'}
				</span>
			</td>
			<td>{ifc().proto || '—'}</td>
			<td>{ifc().ip ? <span class="o-mono">{ifc().ip}</span> : '—'}</td>
			<td>{ifc().ports || ifc().device || '—'}</td>
		</tr>
	);
}
