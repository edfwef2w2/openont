// DNS → Web Acceleration: decoy-ClientHello status metrics, settings form
// (dns_accel_cfg), and accelerated domains table (dns_accel_set / dns_accel_del).
import { createSignal, type JSX } from 'solid-js';
import { rpc, type Accel as AccelData } from '~/api/openont';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { Checkbox } from '~/ui/cbi';
import { CrudTable } from '~/ui/CrudTable';
import { View, useView } from '../network/view';

type Domain = AccelData['domains'][number];
type Tone = 'ok' | 'warn' | 'err' | 'off';

const DOT_COLOR: Record<Tone, string> = {
	ok: 'var(--bw-success)',
	warn: 'var(--bw-warn)',
	err: 'var(--bw-danger)',
	off: 'var(--bw-gray-300)'
};

const MONO = { 'font-family': 'var(--font-mono)', 'font-size': '12.5px' } as const;

const load = (): Promise<AccelData> => rpc.pageDns().then((d) => d?.accel ?? ({} as AccelData));
const s = (v: unknown) => (v == null ? '' : String(v));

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

function StatePill(props: { on: boolean }) {
	return (
		<span class="o-pill" style={{ color: props.on ? 'var(--bw-gray-900)' : 'var(--bw-gray-500)' }}>
			<StatusDot tone={props.on ? 'ok' : 'off'} />
			{props.on ? t('Enabled') : t('Disabled')}
		</span>
	);
}

function foolingLabel(v: string | undefined) {
	switch (v) {
		case 'badsum':
			return t('Bad TCP checksum');
		case 'both':
			return t('Low TTL and bad TCP checksum');
		default:
			return t('Low TTL');
	}
}

function Row(props: { label: JSX.Element; for?: string; description?: JSX.Element; display?: string; children: JSX.Element }) {
	return (
		<div class="cbi-value" style={props.display ? { display: props.display } : undefined}>
			<label class="cbi-value-title" for={props.for}>
				{props.label}
			</label>
			<div class="cbi-value-field">
				{props.children}
				{props.description ? <div class="cbi-value-description">{props.description}</div> : ''}
			</div>
		</div>
	);
}

function Page(props: { st: AccelData; reload: () => unknown }): JSX.Element {
	const st = props.st;
	const ds = st.desync || ({} as AccelData['desync']);
	const [err, setErr] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);
	const [enabled, setEnabled] = createSignal(!!st.accel_enabled);
	const [fooling, setFooling] = createSignal(st.accel_fooling || 'ttl');
	const [ttlMode, setTtlMode] = createSignal(st.accel_ttl_mode || 'auto');
	let ttl!: HTMLInputElement;
	let delta!: HTMLInputElement;
	let repeat!: HTMLInputElement;
	let fakeSni!: HTMLInputElement;

	const useTtl = () => fooling() !== 'badsum';
	const hide = (show: boolean) => (show ? '' : 'none');

	const statusTone = (): Tone => {
		if (!st.accel_enabled) return 'off';
		return ds.running ? 'ok' : 'warn';
	};

	const statusTitle = () => {
		if (!st.accel_enabled) return t('Disabled');
		return ds.running ? t('Running') : t('Off');
	};

	const statusSub = () => {
		if (!st.accel_enabled) return t('Off');
		return ds.running ? foolingLabel(st.accel_fooling) : t('Not running. Traffic passes unchanged.');
	};

	const save = () => {
		setErr(null);
		setBusy(true);
		rpc
			.dnsAccelCfg({
				enabled: enabled() ? '1' : '0',
				fooling: fooling(),
				ttl_mode: ttlMode(),
				ttl: String(ttl.value || ''),
				ttl_delta: String(delta.value || ''),
				repeat: String(repeat.value || ''),
				fake_sni: (fakeSni.value || '').trim()
			})
			.then(
				() => props.reload(),
				(e) => setErr(errText(e) || t('Failed'))
			)
			.finally(() => setBusy(false));
	};

	const opt = (value: string, label: string, current: string) => (
		<option value={value} selected={value === current}>
			{label}
		</option>
	);

	return (
		<div>
			<div class="cbi-map o-crud-block">
				<div class="cbi-map-descr">
					{t(
						'Before a client sends its TLS handshake to a listed site, the gateway sends a decoy handshake for another name. The decoy is built to be seen on the way out but dropped before it reaches the server. The real handshake then leaves unchanged. DNS answers are not altered and no certificate is needed on clients.'
					)}
				</div>

				<div class="alert-message warning" style={err() == null ? { display: 'none' } : undefined}>
					{err() ?? ''}
				</div>

				<div class="o-kv-grid">
					<div class="o-kv-item">
						<div class="o-kv-label">{t('Service status')}</div>
						<div class="o-kv-val">
							<StatusDot tone={statusTone()} />
							<span>{statusTitle()}</span>
						</div>
						<div class="o-kv-sub">{statusSub()}</div>
					</div>
					<div class="o-kv-item">
						<div class="o-kv-label">{t('Handshakes')}</div>
						<div class="o-kv-val">{ds.hellos || 0}</div>
						<div class="o-kv-sub">
							{t('TTL mode')}: {st.accel_ttl_mode === 'manual' ? t('Manual') : t('Automatic')}
						</div>
					</div>
					<div class="o-kv-item">
						<div class="o-kv-label">{t('Decoys sent')}</div>
						<div class="o-kv-val">{ds.fakes || 0}</div>
						<div class="o-kv-sub">
							{t('Automatic')} {ds.auto_ttl || 0} · {t('Manual')} {ds.fixed_ttl || 0}
						</div>
					</div>
					<div class="o-kv-item">
						<div class="o-kv-label">{t('Error')}</div>
						<div class="o-kv-val">
							{(ds.errors || 0) > 0 ? <StatusDot tone="err" /> : null}
							<span>{ds.errors || 0}</span>
						</div>
						<div class="o-kv-sub">
							{t('Repeat')}: {st.accel_repeat || 1}
						</div>
					</div>
				</div>

				<div class="cbi-section">
					<h3>{t('Settings')}</h3>
					<div class="cbi-section-node">
						<Row label={t('Enabled')} for="accel-en">
							<Checkbox id="accel-en" checked={enabled()} onChange={setEnabled} />
						</Row>
						<Row
							label={t('Decoy drop method')}
							for="accel-fooling"
							description={t(
								'Low TTL lets the decoy expire on the way to the server. A bad checksum makes the server discard it. Using both is safer, but some networks drop bad-checksum packets before inspection.'
							)}
						>
							<select id="accel-fooling" class="cbi-input-select" onChange={(e) => setFooling(e.currentTarget.value)}>
								{opt('ttl', t('Low TTL'), st.accel_fooling || 'ttl')}
								{opt('badsum', t('Bad TCP checksum'), st.accel_fooling)}
								{opt('both', t('Low TTL and bad TCP checksum'), st.accel_fooling)}
							</select>
						</Row>
						<Row
							display={hide(useTtl())}
							label={t('TTL mode')}
							for="accel-ttl-mode"
							description={t(
								'Automatic reads the hop count from the server reply and sets the decoy to expire that many hops short of the server. Manual always uses the TTL below.'
							)}
						>
							<select id="accel-ttl-mode" class="cbi-input-select" onChange={(e) => setTtlMode(e.currentTarget.value)}>
								{opt('auto', t('Automatic'), st.accel_ttl_mode || 'auto')}
								{opt('manual', t('Manual'), st.accel_ttl_mode)}
							</select>
						</Row>
						<Row
							display={hide(useTtl())}
							label={t('TTL')}
							for="accel-ttl"
							description={t('Manual value, and the fallback when the hop count is unknown.')}
						>
							<input
								ref={ttl}
								type="number"
								class="cbi-input-text"
								min="1"
								max="64"
								id="accel-ttl"
								value={st.accel_ttl || 5}
							/>
						</Row>
						<Row
							display={hide(useTtl() && ttlMode() === 'auto')}
							label={t('TTL margin')}
							for="accel-ttl-delta"
							description={t('Automatic mode: how many hops before the server the decoy expires.')}
						>
							<input
								ref={delta}
								type="number"
								class="cbi-input-text"
								min="0"
								max="10"
								id="accel-ttl-delta"
								value={st.accel_ttl_delta != null ? st.accel_ttl_delta : 1}
							/>
						</Row>
						<Row label={t('Repeat')} for="accel-repeat" description={t('Decoys sent per handshake.')}>
							<input
								ref={repeat}
								type="number"
								class="cbi-input-text"
								min="1"
								max="5"
								id="accel-repeat"
								value={st.accel_repeat || 1}
							/>
						</Row>
						<Row label={t('Decoy name')} for="accel-fake-sni" description={t('Server name carried in the decoy handshake.')}>
							<input
								ref={fakeSni}
								type="text"
								class="cbi-input-text"
								style={{ 'font-family': 'var(--font-mono)' }}
								id="accel-fake-sni"
								value={st.accel_fake_sni || 'www.baidu.com'}
							/>
						</Row>
					</div>
					<div class="cbi-page-actions">
						<button
							type="button"
							class={'cbi-button cbi-button-apply' + (busy() ? ' spinning' : '')}
							disabled={busy()}
							onClick={save}
						>
							{t('Save & Apply')}
						</button>
					</div>
				</div>
			</div>
			<CrudTable<Domain, unknown>
				sectionTitle={t('Accelerated names')}
				description={t(
					'Addresses returned for these names (and their subdomains) are tracked. New HTTPS connections to those addresses get a decoy handshake first.'
				)}
				emptyText={t('No accelerated names.')}
				rows={st.domains || []}
				toolbar={{ add: true, filterEnabled: true, search: true, searchKeys: ['domain'] }}
				columns={[
					{
						key: 'domain',
						label: t('Domain'),
						format: (row) => (row.domain ? <span style={{ ...MONO, color: 'var(--bw-gray-900)' }}>{row.domain}</span> : null)
					},
					{
						key: 'enabled',
						label: t('State'),
						format: (row) => <StatePill on={!!row.enabled} />
					}
				]}
				fields={[
					{ key: 'domain', label: t('Domain'), type: 'text' },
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
				defaults={{ domain: '', enabled: '1' }}
				formTitle={(row) => (row && row.id ? t('Edit domain') : t('Add domain'))}
				actions={{
					save: (v, row) =>
						rpc.dnsAccelSet({
							id: s(row?.id),
							domain: s(v.domain),
							enabled: s(v.enabled) || '1'
						}),
					delete: (row) => rpc.dnsDel('accel', row.id)
				}}
				reload={props.reload}
			/>
		</div>
	);
}

export default function Accel(): JSX.Element {
	const [data, reload] = useView(load);
	return <View data={data()}>{(d) => <Page st={d} reload={reload} />}</View>;
}
