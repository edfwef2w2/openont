// DNS → General: status summary (.o-kv-grid) and aligned service settings form.
// Loads page_dns.status and saves via dns_set.
import { createResource, createSignal, Show, type JSX } from 'solid-js';
import { rpc, type DnsStatus } from '~/api/openont';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { CbiValue, Checkbox } from '~/ui/cbi';
import { notifyError } from '~/ui/notify';

type Tone = 'ok' | 'warn' | 'err' | 'off';

const DOT_COLOR: Record<Tone, string> = {
	ok: 'var(--bw-success)',
	warn: 'var(--bw-warn)',
	err: 'var(--bw-danger)',
	off: 'var(--bw-gray-300)'
};

const yn = (v: unknown) => (v ? t('Yes') : t('No'));

function StatusDot(props: { tone: Tone }) {
	const cls = () =>
		props.tone === 'ok'
			? 'oi-dot oi-dot-ok'
			: props.tone === 'warn'
				? 'oi-dot oi-dot-warn'
				: props.tone === 'err'
					? 'oi-dot oi-dot-err'
					: 'oi-dot';
	return (
		<span
			class={cls()}
			aria-hidden="true"
			style={{
				display: 'inline-block',
				width: '7px',
				height: '7px',
				'border-radius': '50%',
				flex: 'none',
				background: DOT_COLOR[props.tone]
			}}
		/>
	);
}

function modeLabel(v: string | undefined) {
	switch (v) {
		case 'first-response':
			return t('First response');
		case 'fastest-response':
			return t('Fastest response');
		case 'fastest-ip':
			return t('Fastest IP');
		default:
			return v || '—';
	}
}

const load = () =>
	rpc.pageDns().then(
		(d) => (d && d.status) || ({} as DnsStatus),
		(e) => {
			notifyError(e);
			return {} as DnsStatus;
		}
	);

function sel(id: string, value: string, options: [string, string][], ref: (el: HTMLSelectElement) => void) {
	return (
		<select id={id} class="cbi-input-select" ref={ref}>
			{options.map((o) => (
				<option value={o[0]} selected={value === o[0]}>
					{o[1]}
				</option>
			))}
		</select>
	);
}

export default function General(): JSX.Element {
	const [data, { refetch }] = createResource(load);

	return (
		// keyed: each reload rebuilds the form from fresh data, like location.reload().
		<Show when={data.latest} keyed fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(st) => {
				const [err, setErr] = createSignal('');
				const [busy, setBusy] = createSignal(false);
				const [enabled, setEnabled] = createSignal(!!st.enabled);
				const [serve, setServe] = createSignal(!!st.serve_expired);
				const [prefetch, setPrefetch] = createSignal(!!st.prefetch);
				let port!: HTMLInputElement;
				let cache!: HTMLInputElement;
				let minTtl!: HTMLInputElement;
				let maxTtl!: HTMLInputElement;
				let mode!: HTMLSelectElement;
				let speed!: HTMLSelectElement;
				let pref!: HTMLSelectElement;
				let block!: HTMLSelectElement;
				let logsz!: HTMLInputElement;
				let bogusBox!: HTMLTextAreaElement;

				const serviceTone = (): Tone => {
					if (!st.enabled) return 'off';
					if (st.running && st.listen_ok) return 'ok';
					if (st.running) return 'warn';
					return 'err';
				};

				const serviceText = () => {
					if (!st.enabled) return t('Disabled');
					return st.running ? t('Running') : t('Off');
				};

				const apply = () => {
					setErr('');
					setBusy(true);
					rpc
						.dnsSet({
							enabled: enabled() ? '1' : '0',
							port: port.value,
							cache_size: cache.value,
							min_ttl: minTtl.value,
							max_ttl: maxTtl.value,
							serve_expired: serve() ? '1' : '0',
							prefetch: prefetch() ? '1' : '0',
							response_mode: mode.value,
							speed_check: speed.value,
							ip_pref: pref.value,
							block_mode: block.value,
							log_size: logsz.value,
							bogus: bogusBox.value
						})
						.then(
							() => refetch(),
							(e) => setErr(errText(e) || t('Failed'))
						)
						.finally(() => setBusy(false));
				};

				return (
					<div class="cbi-map">
						<div class="cbi-map-descr">
							{t(
								'Forward LAN DNS through upstream groups. DHCP keeps using the existing server, which stops listening on port 53 while this service is enabled.'
							)}
						</div>

						<div class="alert-message warning" style={err() ? undefined : { display: 'none' }}>
							{err()}
						</div>

						<div class="o-kv-grid">
							<div class="o-kv-item">
								<div class="o-kv-label">{t('Status')}</div>
								<div class="o-kv-val">
									<StatusDot tone={serviceTone()} />
									<span>{serviceText()}</span>
								</div>
								<div class="o-kv-sub">
									{t('Listening')}: {yn(st.listen_ok)}
								</div>
							</div>
							<div class="o-kv-item">
								<div class="o-kv-label">{t('LAN address')}</div>
								<div class="o-kv-val" style={{ 'font-family': 'var(--font-mono)' }}>
									{st.lan_ip || '—'}
								</div>
								<div class="o-kv-sub">
									{t('Listen port')}: <span style={{ 'font-family': 'var(--font-mono)' }}>{st.port || 53}</span>
								</div>
							</div>
							<div class="o-kv-item">
								<div class="o-kv-label">{t('DHCP DNS handed over')}</div>
								<div class="o-kv-val">
									<StatusDot tone={st.dnsmasq_yielded ? 'ok' : 'off'} />
									<span>{yn(st.dnsmasq_yielded)}</span>
								</div>
								<div class="o-kv-sub">
									{t('Web Acceleration')}: {st.accel_enabled ? t('Enabled') : t('Disabled')}
								</div>
							</div>
							<div class="o-kv-item">
								<div class="o-kv-label">{t('Response mode')}</div>
								<div class="o-kv-val">{modeLabel(st.response_mode)}</div>
								<div class="o-kv-sub">
									{t('Cache size')}: {st.cache_size || 4096}
								</div>
							</div>
						</div>

						<div class="cbi-section">
							<h3>{t('Settings')}</h3>
							<div class="cbi-section-node">
								<CbiValue label={t('Enabled')} for="dns-enabled">
									<Checkbox id="dns-enabled" checked={enabled()} onChange={setEnabled} />
								</CbiValue>
								<CbiValue label={t('Listen port')} for="dns-port">
									<input
										id="dns-port"
										type="number"
										class="cbi-input-text"
										style={{ 'font-family': 'var(--font-mono)' }}
										value={String(st.port || 53)}
										ref={port}
									/>
								</CbiValue>
								<CbiValue label={t('Cache size')} for="dns-cache">
									<input
										id="dns-cache"
										type="number"
										class="cbi-input-text"
										value={String(st.cache_size || 4096)}
										ref={cache}
									/>
								</CbiValue>
								<CbiValue label={t('Minimum TTL')} for="dns-min">
									<input
										id="dns-min"
										type="number"
										class="cbi-input-text"
										value={String(st.min_ttl || 0)}
										ref={minTtl}
									/>
								</CbiValue>
								<CbiValue label={t('Maximum TTL')} for="dns-max">
									<input
										id="dns-max"
										type="number"
										class="cbi-input-text"
										value={String(st.max_ttl || 3600)}
										ref={maxTtl}
									/>
								</CbiValue>
								<CbiValue label={t('Serve expired replies')} for="dns-serve">
									<Checkbox id="dns-serve" checked={serve()} onChange={setServe} />
								</CbiValue>
								<CbiValue label={t('Prefetch')} for="dns-prefetch">
									<Checkbox id="dns-prefetch" checked={prefetch()} onChange={setPrefetch} />
								</CbiValue>
								<CbiValue label={t('Response mode')} for="dns-mode">
									{sel(
										'dns-mode',
										st.response_mode || 'fastest-ip',
										[
											['first-response', t('First response')],
											['fastest-response', t('Fastest response')],
											['fastest-ip', t('Fastest IP')]
										],
										(el) => (mode = el)
									)}
								</CbiValue>
								<CbiValue label={t('Speed check')} for="dns-speed">
									{sel(
										'dns-speed',
										st.speed_check || 'tcp443',
										[
											['off', t('Off')],
											['icmp', t('ICMP')],
											['tcp443', t('TCP 443')]
										],
										(el) => (speed = el)
									)}
								</CbiValue>
								<CbiValue label={t('Address preference')} for="dns-pref">
									{sel(
										'dns-pref',
										st.ip_pref || 'dual',
										[
											['dual', t('Dual stack')],
											['v4', t('Prefer IPv4')],
											['v6', t('Prefer IPv6')]
										],
										(el) => (pref = el)
									)}
								</CbiValue>
								<CbiValue label={t('Block answer')} for="dns-block">
									{sel(
										'dns-block',
										st.block_mode || 'nxdomain',
										[
											['nxdomain', t('NXDOMAIN')],
											['refused', t('REFUSED')],
											['zero', t('Zero address')]
										],
										(el) => (block = el)
									)}
								</CbiValue>
								<CbiValue label={t('Query log size')} for="dns-logsz">
									<input
										id="dns-logsz"
										type="number"
										class="cbi-input-text"
										value={String(st.log_size || 500)}
										ref={logsz}
									/>
								</CbiValue>
								<CbiValue
									label={t('Bogus prefixes')}
									for="dns-bogus"
									description={t('One CIDR per line. Answers inside these prefixes are dropped before an address is chosen.')}
								>
									<textarea id="dns-bogus" rows={5} ref={bogusBox}>
										{(st.bogus || []).join('\n')}
									</textarea>
								</CbiValue>
							</div>
							<div class="cbi-page-actions">
								<button
									type="button"
									class={'cbi-button cbi-button-apply' + (busy() ? ' spinning' : '')}
									disabled={busy()}
									onClick={apply}
								>
									{t('Save & Apply')}
								</button>
								<button type="button" class="cbi-button cbi-button-reset" disabled={busy()} onClick={() => void refetch()}>
									{t('Reset')}
								</button>
							</div>
						</div>
					</div>
				);
			}}
		</Show>
	);
}
