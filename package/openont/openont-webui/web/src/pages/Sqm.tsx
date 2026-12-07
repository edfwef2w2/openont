// Network → SQM QoS: queue switcher tabs (.oi-tabs) with per-queue status header,
// subtle Delete action, underline sub-tabs (Basic Settings / Queue Discipline /
// Link Layer Adaptation), and staged Save & Apply / Reset via openont sqm_set / sqm_del.
import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { createStore } from 'solid-js/store';
import { fw } from '~/api/fw';
import { rpc, type SqmList, type SqmQueue } from '~/api/openont';
import { t } from '~/i18n';
import { CbiMap, CbiTabs, CbiValue, Checkbox, PageActions, Select, TextInput } from '~/ui/cbi';
import { addNotification, notifyError } from '~/ui/notify';
import { dt, validate } from '~/ui/validate';
import { StatusDot } from './network/view';
import './network/interfaces.css';

type Opt = Exclude<keyof SqmQueue, 'id'>;
type Q = SqmQueue & { key: string; orig: string };

const OPTS: Opt[] = ['enabled', 'interface', 'download', 'upload', 'qdisc', 'script', 'linklayer', 'overhead'];
const snap = (q: SqmQueue) => OPTS.map((k) => q[k] ?? '').join('\u0001');
const QDISCS = ['cake', 'fq_codel'];
const SCRIPTS = ['piece_of_cake.qos', 'layer_cake.qos', 'simple.qos', 'simplest.qos'];

let uid = 0;
const wrap = (q: SqmQueue, orig = snap(q)): Q => ({ ...q, key: 'q' + ++uid, orig });

const load = (): Promise<SqmList> =>
	fw.sqmList().then(
		(d) => ({ queues: d?.queues ?? [], devices: d?.devices ?? [] }),
		(e) => {
			notifyError(e);
			return { queues: [], devices: [] };
		}
	);

const checked = (res: unknown) => {
	const r = res as { ok?: boolean; error?: string; message?: string } | undefined;
	if (r && r.ok === false) throw new Error(r.error || r.message || t('Failed'));
};

const overheadOk = (v: string) => /^\d{1,3}$/.test(v) && +v <= 256;

export default function Sqm() {
	const [data, { refetch }] = createResource(load);
	const [queues, setQueues] = createStore<Q[]>([]);
	const [removed, setRemoved] = createSignal<string[]>([]);
	const [activeKey, setActiveKey] = createSignal('');

	createEffect(
		on(
			() => data.latest,
			(d) => {
				if (!d) return;
				const prev = queues.find((q) => q.key === activeKey());
				const next = d.queues.map((q) => wrap(q));
				setQueues(next);
				setRemoved([]);
				if (prev) {
					const match =
						(prev.id && next.find((q) => q.id === prev.id)) ||
						(prev.interface && next.find((q) => q.interface === prev.interface));
					if (match) setActiveKey(match.key);
				}
			}
		)
	);

	const devices = () => data.latest?.devices ?? [];
	const set = (i: number, k: Opt, v: string) => setQueues(i, k as 'download', v);

	const errs = (q: Q) => ({
		interface: validate(q.interface, dt.required),
		download: validate(q.download, dt.required, dt.uinteger),
		upload: validate(q.upload, dt.required, dt.uinteger),
		overhead: q.linklayer !== 'none' ? validate(q.overhead, dt.required, dt.range(0, 256)) : null
	});
	const hasErr = (q: Q) => Object.values(errs(q)).some(Boolean);

	const currentKey = createMemo(() => {
		const k = activeKey();
		if (queues.some((q) => q.key === k)) return k;
		return queues[0]?.key ?? '';
	});

	const select = (key: string, focus = false) => {
		setActiveKey(key);
		if (focus) document.getElementById('oi-sqm-tab-' + key)?.focus();
	};

	const onTabKey = (e: KeyboardEvent) => {
		const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
		if (!step || queues.length < 2) return;
		e.preventDefault();
		const i = queues.findIndex((q) => q.key === currentKey());
		const next = queues[(i + step + queues.length) % queues.length];
		if (next) select(next.key, true);
	};

	const add = () => {
		const next = wrap(
			{
				id: '',
				enabled: '0',
				interface: devices()[0] ?? '',
				download: '85000',
				upload: '10000',
				qdisc: 'cake',
				script: 'piece_of_cake.qos',
				linklayer: 'none',
				overhead: '0'
			},
			''
		);
		setQueues(queues.length, next);
		setActiveKey(next.key);
	};

	const remove = (q: Q) => {
		if (q.id) setRemoved([...removed(), q.id]);
		setQueues(queues.filter((x) => x.key !== q.key));
	};

	const apply = async () => {
		const invalid = queues.find((q) => hasErr(q));
		if (invalid) {
			setActiveKey(invalid.key);
			addNotification(null, <p>{t('Some fields are invalid, cannot save values!')}</p>, 'danger');
			return;
		}
		try {
			for (const id of removed()) checked(await rpc.sqmDel(id));
			for (const q of queues) {
				if (snap(q) === q.orig) continue;
				checked(
					await rpc.sqmSet({
						id: q.id,
						enabled: q.enabled === '1' ? '1' : '0',
						interface: q.interface,
						download: q.download.trim(),
						upload: q.upload.trim(),
						qdisc: q.qdisc,
						script: q.script,
						linklayer: q.linklayer,
						overhead: overheadOk(q.overhead.trim()) ? q.overhead.trim() : '0'
					})
				);
			}
		} catch (e) {
			notifyError(e);
		}
		await refetch();
	};

	const ifaceOpts = (q: Q) => (q.interface && !devices().includes(q.interface) ? [q.interface, ...devices()] : devices());

	return (
		<Show when={data.latest} fallback={<div class="spinning">{t('Loading view…')}</div>}>
			<CbiMap
				id="cbi-sqm"
				title={t('SQM QoS')}
				descr={t(
					'With SQM you can enable traffic shaping, better mixing (Fair Queueing), active queue length management (AQM) and prioritisation on one network interface.'
				)}
			>
				<div class="cbi-section" id="cbi-sqm-queue">
					<div class="oi-tabs" role="tablist" aria-label={t('Queues')} onKeyDown={onTabKey}>
						<For each={queues}>
							{(q, i) => (
								<button
									type="button"
									class="oi-tab"
									role="tab"
									id={'oi-sqm-tab-' + q.key}
									aria-controls={'oi-sqm-panel-' + q.key}
									aria-selected={currentKey() === q.key}
									tabIndex={currentKey() === q.key ? 0 : -1}
									onClick={() => select(q.key)}
								>
									<StatusDot tone={hasErr(q) ? 'err' : q.enabled === '1' ? 'ok' : 'off'} />
									<span class="oi-tab-name">{q.interface || q.id || `#${i() + 1}`}</span>
									<span class="oi-tab-type oi-num">
										{q.download || '0'}/{q.upload || '0'}
									</span>
								</button>
							)}
						</For>
						<button type="button" class="oi-tab oi-tab-new" title={t('Add')} onClick={add}>
							+ {t('Add')}
						</button>
					</div>

					<Show when={queues.length === 0}>
						<div class="oi-panel">
							<p class="oi-empty">{t('This section contains no values yet')}</p>
						</div>
					</Show>

					<For each={queues}>
						{(q, i) => {
							const sid = () => q.id || q.key;
							const id = (opt: string) => `widget.cbid.sqm.${sid()}.${opt}`;
							const e = () => errs(q);
							return (
								<div
									class="oi-panel"
									role="tabpanel"
									id={'oi-sqm-panel-' + q.key}
									aria-labelledby={'oi-sqm-tab-' + q.key}
									hidden={currentKey() !== q.key}
								>
									<div class="oi-panel-head">
										<StatusDot tone={hasErr(q) ? 'err' : q.enabled === '1' ? 'ok' : 'off'} />
										<span>{q.enabled === '1' ? t('Enabled') : t('Disabled')}</span>
										<span class="oi-status-text oi-mono">{q.interface || '—'}</span>
										<span class="oi-status-text oi-num">
											{q.qdisc} · {q.download || '0'} / {q.upload || '0'} kbit/s
										</span>
										<button type="button" class="oi-del" title={t('Delete')} onClick={() => remove(q)}>
											{t('Delete')}
										</button>
									</div>

									<div class="oi-subtabs" id={`cbi-sqm-${sid()}`}>
										<CbiTabs
											tabs={[
												{
													name: 'tab_basic',
													title: t('Basic Settings'),
													content: () => (
														<>
															<CbiValue label={t('Enable this SQM instance.')} for={id('enabled')}>
																<Checkbox
																	id={id('enabled')}
																	checked={q.enabled === '1'}
																	onChange={(v) => set(i(), 'enabled', v ? '1' : '0')}
																/>
															</CbiValue>
															<CbiValue label={t('Interface name')} for={id('interface')}>
																<Select
																	id={id('interface')}
																	value={q.interface}
																	options={ifaceOpts(q)}
																	invalid={e().interface}
																	onChange={(v) => set(i(), 'interface', v)}
																/>
															</CbiValue>
															<CbiValue
																label={t('Download speed (ingress)')}
																description={t('Download speed (kbit/s) (ingress) set to 0 to selectively disable ingress shaping:')}
																for={id('download')}
															>
																<TextInput
																	id={id('download')}
																	value={q.download}
																	invalid={e().download}
																	onInput={(v) => set(i(), 'download', v)}
																/>
															</CbiValue>
															<CbiValue
																label={t('Upload speed (egress)')}
																description={t('Upload speed (kbit/s) (egress) set to 0 to selectively disable egress shaping:')}
																for={id('upload')}
																last
															>
																<TextInput
																	id={id('upload')}
																	value={q.upload}
																	invalid={e().upload}
																	onInput={(v) => set(i(), 'upload', v)}
																/>
															</CbiValue>
														</>
													)
												},
												{
													name: 'tab_qdisc',
													title: t('Queue Discipline'),
													content: () => (
														<>
															<CbiValue label={t('Queuing disciplines useable on this system.')} for={id('qdisc')}>
																<Select id={id('qdisc')} value={q.qdisc} options={QDISCS} onChange={(v) => set(i(), 'qdisc', v)} />
															</CbiValue>
															<CbiValue label={t('Queue setup script')} for={id('script')} last>
																<Select id={id('script')} value={q.script} options={SCRIPTS} onChange={(v) => set(i(), 'script', v)} />
															</CbiValue>
														</>
													)
												},
												{
													name: 'tab_linklayer',
													title: t('Link Layer Adaptation'),
													content: () => (
														<>
															<CbiValue
																label={t('Which link layer to account for:')}
																for={id('linklayer')}
																last={q.linklayer === 'none'}
															>
																<Select
																	id={id('linklayer')}
																	value={q.linklayer}
																	options={[
																		['none', t('none (default)')],
																		['ethernet', t('Ethernet with overhead: select for e.g. VDSL2.')],
																		['atm', t('ATM: select for e.g. ADSL1, ADSL2, ADSL2+.')]
																	]}
																	onChange={(v) => set(i(), 'linklayer', v)}
																/>
															</CbiValue>
															<Show when={q.linklayer !== 'none'}>
																<CbiValue label={t('Per Packet Overhead (bytes):')} for={id('overhead')} last>
																	<TextInput
																		id={id('overhead')}
																		value={q.overhead}
																		invalid={e().overhead}
																		onInput={(v) => set(i(), 'overhead', v)}
																	/>
																</CbiValue>
															</Show>
														</>
													)
												}
											]}
										/>
									</div>
								</div>
							);
						}}
					</For>
				</div>
				<PageActions onApply={apply} onReset={() => refetch()} />
			</CbiMap>
		</Show>
	);
}
