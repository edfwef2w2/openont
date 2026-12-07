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
	const [pieTitle, setPieTitle] = createSignal(t('App traffic (last 30 minutes)'));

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

	const updatePieTitle = (hist: History) => {
		const selected = pieWindow() || 30;
		const eff = hist && hist.effective_window != null ? parseInt(String(hist.effective_window), 10) : selected;
		if (!eff || eff <= 0) return setPieTitle(t('App traffic (sampling…)'));
		if (eff < selected) return setPieTitle(t('App traffic (last %d minutes)', eff));
		const titles: Record<number, string> = {
			30: t('App traffic (last 30 minutes)'),
			60: t('App traffic (last 1 hour)'),
			1440: t('App traffic (last 1 day)')
		};
		setPieTitle(titles[selected] || titles[30]);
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

	return (
		<div class="o-overview" ref={root}>
			<div class="o-section-bar" style={{ 'margin-bottom': '14px' }}>
				<h2 class="o-page-title" style={{ margin: 0 }}>
					{t('Overview')}
				</h2>
				<Show when={hasCpu() || hasMem()}>
					<div
						style={{
							display: 'inline-flex',
							'align-items': 'center',
							gap: '14px',
							'font-size': '12.5px',
							color: 'var(--bw-gray-500)',
							'font-variant-numeric': 'tabular-nums'
						}}
					>
						<Show when={hasCpu()}>
							<span>
								{t('CPU')}{' '}
								<strong style={{ color: 'var(--bw-gray-900)', 'font-weight': 600 }}>
									{Math.round(ov().cpu)}%
								</strong>
							</span>
						</Show>
						<Show when={hasMem()}>
							<span>
								{t('Memory')}{' '}
								<strong style={{ color: 'var(--bw-gray-900)', 'font-weight': 600 }}>
									{Math.round(ov().mem)}%
								</strong>
							</span>
						</Show>
					</div>
				</Show>
			</div>

			<div class="o-row o-dash">
				<div class="o-col" data-span="0.5">
					<div
						class={'o-card o-profile' + (ov().wan_connected ? '' : ' offline')}
						id="o-profile"
						style={{
							display: 'flex',
							'flex-direction': 'column',
							'justify-content': 'space-between',
							gap: '8px'
						}}
					>
						<p class="name" style={{ 'font-weight': 600, 'letter-spacing': '-0.01em' }}>
							{ov().hostname || 'OpenONT'}
						</p>
						<p class="state" style={{ margin: '4px 0' }}>
							<span id="o-wan-state">{ov().wan_connected ? t('Connected') : t('Disconnected')}</span>{' '}
							<small>{t('WAN')}</small>
						</p>
						<p class="uptime" id="o-uptime" style={{ 'font-variant-numeric': 'tabular-nums' }}>
							{t('Uptime') + ': ' + fmtUptime(ov().uptime_sec)}
						</p>
					</div>
				</div>

				<div class="o-col" data-span="0.5">
					<div class="o-card">
						<div class="o-section-bar" style={{ 'margin-bottom': '10px' }}>
							<h3 class="o-section-title" style={{ margin: 0 }}>
								{t('Rate status')}
							</h3>
						</div>
						<div
							class="o-rate-line up"
							style={{
								display: 'flex',
								'align-items': 'baseline',
								'justify-content': 'space-between',
								margin: 0,
								padding: '4px 0 8px',
								'border-bottom': '1px solid var(--bw-gray-100)'
							}}
						>
							<span>
								<span class="val" id="o-tx-val">{tx().v}</span>
								<span class="unit" id="o-tx-unit">{tx().u}</span>
							</span>
							<span class="o-rate-side-lbl" style={{ 'margin-left': '12px' }}>
								{t('Upload')}
							</span>
						</div>
						<div
							class="o-rate-line down"
							style={{
								display: 'flex',
								'align-items': 'baseline',
								'justify-content': 'space-between',
								margin: 0,
								padding: '8px 0 2px'
							}}
						>
							<span>
								<span class="val" id="o-rx-val">{rx().v}</span>
								<span class="unit" id="o-rx-unit">{rx().u}</span>
							</span>
							<span class="o-rate-side-lbl" style={{ 'margin-left': '12px' }}>
								{t('Download')}
							</span>
						</div>
					</div>
				</div>

				<div class="o-col" data-span="1">
					<div class="o-card">
						<div class="o-section-bar" style={{ 'margin-bottom': '10px' }}>
							<h3 class="o-section-title" style={{ margin: 0 }}>
								{t('Physical connections')}
							</h3>
						</div>
						<div class="o-stat-grid">
							<div>
								<div class="num" id="o-hosts">{n(ov().hosts)}</div>
								<div class="lbl">{t('Hosts')}</div>
							</div>
							<div>
								<div class="num" id="o-conns">{n(ov().connections)}</div>
								<div class="lbl">{t('Connections')}</div>
							</div>
							<div>
								<div class="num" id="o-wired">{n(ov().wired)}</div>
								<div class="lbl">{t('Wired')}</div>
							</div>
						</div>
					</div>
				</div>

				<div class="o-col" data-span="1">
					<div class="o-card">
						<div class="o-section-bar" style={{ 'margin-bottom': '12px' }}>
							<h3 class="o-section-title" style={{ margin: 0 }}>
								{t('Interface status')}
							</h3>
						</div>
						<div
							class="o-if-summary"
							style={{
								'padding-bottom': '12px',
								'margin-bottom': '12px',
								'border-bottom': '1px solid var(--bw-gray-100)'
							}}
						>
							<div class="item">
								<div class="num" id="o-wan-n">{n(ov().wan_enabled)}</div>
								<div class="lbl">{t('WAN enabled')}</div>
							</div>
							<div class="item">
								<div class="num" id="o-lan-n">{n(ov().lan_enabled)}</div>
								<div class="lbl">{t('LAN enabled')}</div>
							</div>
							<div class="item">
								<div class="num" id="o-dhcp-rem">{n(ov().dhcp_remaining)}</div>
								<div class="lbl">{t('DHCP pool free')}</div>
							</div>
						</div>
						<ul class="o-if-list" id="o-if-list">
							<For
								each={ov().interfaces || []}
								fallback={
									<li style={{ 'text-align': 'left' }}>
										<div class="name">{t('No binding')}</div>
										<div class="meta">{t('Bind interfaces under Network → Interfaces')}</div>
									</li>
								}
							>
								{(ifc) => <IfaceItem ifc={ifc} />}
							</For>
						</ul>
					</div>
				</div>

				<div class="o-col o-charts-strip" data-span="1">
					<div class="o-charts-pair">
						<div class="o-charts-tile o-charts-pie">
							<div class="o-card">
								<div class="o-section-bar" style={{ 'margin-bottom': '12px', gap: '8px 12px' }}>
									<h3 class="o-section-title" id="o-pie-title" style={{ margin: 0 }}>
										{pieTitle()}
									</h3>
									<select
										class="o-select o-toolbar-select"
										id="o-pie-window"
										style={{ height: '28px', padding: '0 8px', 'font-size': '12px' }}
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
								<div class="o-chart-box" id="o-pie-box">
									<canvas id="o-pie-canvas" width={320} height={260} />
									<div id="o-pie-tip" class="o-chart-tip" />
								</div>
							</div>
						</div>
						<div class="o-charts-tile o-charts-rate">
							<div class="o-card">
								<div class="o-section-bar" style={{ 'margin-bottom': '12px' }}>
									<h3 class="o-section-title" style={{ margin: 0 }}>
										{t('Upload / download rate (last 5 minutes)')}
									</h3>
								</div>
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
					</div>
				</div>
			</div>
		</div>
	);
}

function IfaceItem(props: { ifc: Iface }) {
	const ifc = () => props.ifc;
	const up = () => !!(ifc().up || (ifc() as Iface & { link?: string }).link === 'up');
	const state = () => (up() ? t('Connected') : t('Disconnected'));
	return (
		<li class={up() ? 'up' : 'down'} style={{ 'text-align': 'left' }}>
			<div class="name" style={{ display: 'inline-flex', 'align-items': 'center', gap: '6px' }}>
				<span
					aria-hidden="true"
					style={{
						width: '6px',
						height: '6px',
						'border-radius': '50%',
						background: up() ? 'var(--bw-success)' : 'var(--bw-danger)',
						'flex-shrink': 0
					}}
				/>
				<span>{ifc().name || '?'}</span>
			</div>
			<div class="meta" style={{ 'font-family': 'var(--font-mono)' }}>
				{(ifc().ports || ifc().device || '') + ' · ' + state()}
			</div>
			<div class="o-popover">
				<dl>
					<dt>{t('Role')}</dt>
					<dd>{ifc().name || ''}</dd>
				</dl>
				<dl>
					<dt>{t('Device')}</dt>
					<dd style={{ 'font-family': 'var(--font-mono)' }}>{ifc().device || '—'}</dd>
				</dl>
				<dl>
					<dt>{t('Bound eth')}</dt>
					<dd style={{ 'font-family': 'var(--font-mono)' }}>{ifc().ports || ifc().device || '—'}</dd>
				</dl>
				<dl>
					<dt>{t('Link')}</dt>
					<dd>
						<span class={up() ? 'colorG' : 'colorR'}>{state()}</span>
					</dd>
				</dl>
				<dl>
					<dt>{t('Protocol')}</dt>
					<dd>{ifc().proto || '—'}</dd>
				</dl>
				<dl>
					<dt>IP</dt>
					<dd style={{ 'font-family': 'var(--font-mono)' }}>{ifc().ip || '—'}</dd>
				</dl>
			</div>
		</li>
	);
}
