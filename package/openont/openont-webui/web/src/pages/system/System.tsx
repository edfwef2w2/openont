// Port of stock view/system/system.js: "System" map, "System Properties"
// section with General Settings / Time Synchronization / Language and Style
// tabs. Only fields the backend can store are shown: no description/notes,
// no Logging tab (log size/IP/level), no NTP server/DHCP-server options.
// Language and Design are browser-side settings here (no luci.main).
import { Show, createEffect, createResource, createSignal, on } from 'solid-js';
import { rpc, type SysInfo, type SysTime } from '~/api/openont';
import { sysApi } from '~/api/system';
import { lang, setLang, t, type Lang } from '~/i18n';
import { usePoll } from '~/lib/poll';
import { applyTheme, dark } from '~/shell/theme';
import { Button, CbiMap, CbiTabs, CbiValue, Checkbox, DynList, PageActions, Select, TextInput } from '~/ui/cbi';
import { addNotification, addTimeLimitedNotification, notifyError } from '~/ui/notify';
import { dt, validate } from '~/ui/validate';

// Zone name -> POSIX TZ string, as stored in system.@system[0].
const ZONES: Array<[string, string]> = [
	['UTC', 'UTC0'],
	['Asia/Shanghai', 'CST-8'],
	['Asia/Hong_Kong', 'HKT-8'],
	['Asia/Taipei', 'CST-8'],
	['Asia/Singapore', '<+08>-8'],
	['Asia/Tokyo', 'JST-9'],
	['Asia/Seoul', 'KST-9'],
	['Asia/Kolkata', 'IST-5:30'],
	['Australia/Sydney', 'AEST-10AEDT,M10.1.0,M4.1.0/3'],
	['Europe/London', 'GMT0BST,M3.5.0/1,M10.5.0'],
	['Europe/Berlin', 'CET-1CEST,M3.5.0,M10.5.0/3'],
	['Europe/Moscow', 'MSK-3'],
	['America/New_York', 'EST5EDT,M3.2.0,M11.1.0'],
	['America/Chicago', 'CST6CDT,M3.2.0,M11.1.0'],
	['America/Los_Angeles', 'PST8PDT,M3.2.0,M11.1.0']
];

const pad = (n: number) => String(n).padStart(2, '0');

/** CBILocalTime's formatTime(): `localtime` is already shifted, so use UTC getters. */
function fmtLocal(epoch: number | null): string {
	if (epoch == null) return '';
	const d = new Date(epoch * 1000);
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

const ID = 'widget.cbid.system.cfg01e48a.';

export default function System() {
	const [data, { refetch }] = createResource<{ info: SysInfo; time: SysTime }>(() =>
		rpc.pageSystem().catch((e) => {
			notifyError(e);
			throw e;
		})
	);

	const [host, setHost] = createSignal('');
	const [zone, setZone] = createSignal('UTC');
	const [ntp, setNtp] = createSignal(true);
	const [servers, setServers] = createSignal<string[]>([]);
	const [uiLang, setUiLang] = createSignal<Lang>(lang());
	const [design, setDesign] = createSignal(dark() ? 'dark' : 'light');
	const [clock, setClock] = createSignal<number | null>(null);
	const [syncing, setSyncing] = createSignal('');

	const fill = (d: { info: SysInfo; time: SysTime }) => {
		setHost(d.info.hostname ?? '');
		setZone(d.time.zonename || 'UTC');
		setNtp(d.time.ntp_enabled !== '0');
		setServers([...(d.time.ntp_servers ?? [])]);
		setClock(d.time.localtime ?? d.info.localtime ?? null);
		setUiLang(lang());
		setDesign(dark() ? 'dark' : 'light');
	};
	createEffect(on(() => data.latest, (d) => d && fill(d)));

	usePoll(async () => setClock((await sysApi.sysTimeGet()).localtime), 5);

	const zones = () => {
		const cur = data.latest?.time;
		return cur && !ZONES.some((z) => z[0] === cur.zonename) ? [[cur.zonename, cur.timezone] as [string, string], ...ZONES] : ZONES;
	};
	const tzOf = (name: string) => zones().find((z) => z[0] === name)?.[1] ?? 'UTC0';

	const hostErr = () => validate(host(), dt.required, dt.hostname);
	const serverErr = () => servers().map((s) => validate(s, dt.host)).find((e) => e) ?? null;

	const apply = async () => {
		const d = data.latest;
		if (!d) return;
		if (hostErr() || (ntp() && serverErr())) {
			addNotification(null, <p>{t('Some fields are invalid, cannot save values!')}</p>, 'danger');
			return;
		}
		const tm = d.time;
		try {
			if (host() !== d.info.hostname) await rpc.sysHostname(host());
			if (
				zone() !== tm.zonename ||
				ntp() !== (tm.ntp_enabled !== '0') ||
				servers().join(' ') !== (tm.ntp_servers ?? []).join(' ')
			)
				await rpc.sysTimeSet({ zonename: zone(), timezone: tzOf(zone()), ntp_enabled: ntp(), ntp_servers: servers() });
		} catch (e) {
			notifyError(e);
			return;
		}
		if (uiLang() !== lang()) setLang(uiLang());
		if ((design() === 'dark') !== dark()) applyTheme(design() === 'dark');
		addTimeLimitedNotification(null, <p>{t('Configuration changes applied.')}</p>, 5000, 'info');
		await refetch();
	};

	const reset = () => {
		const d = data.latest;
		if (d) fill(d);
	};

	// The backend only sets the clock with NTP off, so NTP is switched back
	// on afterwards when it was enabled: the saved settings stay unchanged.
	const syncBrowser = async () => {
		const tm = data.latest?.time;
		if (!tm || syncing()) return;
		setSyncing('browser');
		const base = { zonename: tm.zonename, timezone: tm.timezone, ntp_servers: tm.ntp_servers ?? [] };
		try {
			await rpc.sysTimeSet({ ...base, ntp_enabled: false, time: Date.now() / 1000 });
			if (tm.ntp_enabled !== '0') await rpc.sysTimeSet({ ...base, ntp_enabled: true });
			setClock((await sysApi.sysTimeGet()).localtime);
		} catch (e) {
			notifyError(e);
		} finally {
			setSyncing('');
		}
	};

	// sys_time_set restarts sysntpd, which steps the clock from the servers.
	const syncNtp = async () => {
		const tm = data.latest?.time;
		if (!tm || syncing()) return;
		setSyncing('ntp');
		try {
			await rpc.sysTimeSet({ zonename: tm.zonename, timezone: tm.timezone, ntp_enabled: true, ntp_servers: tm.ntp_servers ?? [] });
			setClock((await sysApi.sysTimeGet()).localtime);
		} catch (e) {
			notifyError(e);
		} finally {
			setSyncing('');
		}
	};

	return (
		<CbiMap
			title={t('System')}
			descr={t('Here you can configure the basic aspects of your device like its hostname or the timezone.')}
		>
			<Show
				when={data.latest}
				fallback={
					<Show when={!data.error}>
						<p class="spinning" style={{ color: 'var(--bw-gray-500)', 'font-size': '13px' }}>
							{t('Loading view…')}
						</p>
					</Show>
				}
			>
				<div class="cbi-section" id="cbi-system-system">
					<CbiTabs
						tabs={[
							{
								name: 'general',
								title: t('General Settings'),
								content: () => (
									<>
										<CbiValue label={t('Local Time')} for={ID + '_systime'}>
											<div style={{ display: 'flex', 'flex-wrap': 'wrap', 'align-items': 'center', gap: '8px' }}>
												<input
													id={ID + '_systime'}
													type="text"
													class="cbi-input-text"
													readOnly
													value={fmtLocal(clock()) || '—'}
													style={{
														'font-family': 'var(--font-mono)',
														'font-variant-numeric': 'tabular-nums',
														width: 'auto',
														'min-width': '184px',
														'max-width': '200px'
													}}
												/>
												<Button kind="neutral" busy={syncing() === 'browser'} disabled={!!syncing()} onClick={syncBrowser}>
													{t('Sync with browser')}
												</Button>
												<Show when={data.latest?.time.ntp_enabled !== '0'}>
													<Button kind="neutral" busy={syncing() === 'ntp'} disabled={!!syncing()} onClick={syncNtp}>
														{t('Sync with NTP-Server')}
													</Button>
												</Show>
											</div>
										</CbiValue>
										<CbiValue label={t('Hostname')} for={ID + 'hostname'}>
											<TextInput id={ID + 'hostname'} value={host()} onInput={setHost} invalid={hostErr()} />
										</CbiValue>
										<CbiValue label={t('Timezone')} for={ID + 'zonename'} last>
											<Select id={ID + 'zonename'} value={zone()} options={zones().map((z) => z[0])} onChange={setZone} />
										</CbiValue>
									</>
								)
							},
							{
								name: 'timesync',
								title: t('Time Synchronization'),
								content: () => (
									<>
										<CbiValue label={t('Enable NTP client')} for={ID + 'ntp_enabled'} last={!ntp()}>
											<Checkbox id={ID + 'ntp_enabled'} checked={ntp()} onChange={setNtp} />
										</CbiValue>
										<Show when={ntp()}>
											<CbiValue label={t('NTP server candidates')} for={ID + 'ntp_server'} last>
												<DynList
													id={ID + 'ntp_server'}
													values={servers()}
													onChange={setServers}
													placeholder="0.openwrt.pool.ntp.org"
													check={(v) => validate(v, dt.host)}
												/>
											</CbiValue>
										</Show>
									</>
								)
							},
							{
								name: 'language',
								title: t('Language and Style'),
								content: () => (
									<>
										<CbiValue label={t('Language')} for={ID + 'lang'}>
											<Select
												id={ID + 'lang'}
												value={uiLang()}
												options={[
													['en', 'English'],
													['zh-CN', '简体中文 (Chinese Simplified)']
												]}
												onChange={(v) => setUiLang(v as Lang)}
											/>
										</CbiValue>
										<CbiValue label={t('Design')} for={ID + 'mediaurlbase'} last>
											<Select
												id={ID + 'mediaurlbase'}
												value={design()}
												options={[
													['light', t('Light mode')],
													['dark', t('Dark mode')]
												]}
												onChange={setDesign}
											/>
										</CbiValue>
									</>
								)
							}
						]}
					/>
				</div>
				<PageActions onApply={apply} onReset={reset} />
			</Show>
		</CbiMap>
	);
}
