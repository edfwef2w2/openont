// Network → Flow Offload: capability summary (.o-kv-grid) and off / software /
// hardware mode selector (offload_detect / offload_set).
import { For, Show, createSignal, type JSX } from 'solid-js';
import { rpc, type Offload as OffloadState } from '~/api/openont';
import { net } from '~/api/network';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { OAlert, StatusDot, View, useView } from './network/view';
import './network/interfaces.css';

const MODES = ['off', 'software', 'hardware'] as const;

function modeLabel(m: string | undefined): string {
	switch (m) {
		case 'off':
			return t('Off');
		case 'software':
			return t('Software only');
		case 'hardware':
			return t('Software + hardware');
		default:
			return m || '—';
	}
}

function Page(props: { initial: OffloadState }): JSX.Element {
	const [state, setState] = createSignal<OffloadState>(props.initial || ({} as OffloadState));
	const [selected, setSelected] = createSignal<string | undefined>(state().current);
	const [err, setErr] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal<'' | 'apply' | 'refresh'>('');

	const modeDisabled = (m: string) => {
		const st = state();
		if (m === 'software' && !st.software_supported) return true;
		if (m === 'hardware' && (!st.software_supported || !st.hardware_supported)) return true;
		return false;
	};

	const refresh = () =>
		net.offloadDetect().then((d) => {
			const st = d || ({} as OffloadState);
			setState(st);
			setSelected(st.current);
		});

	const doRefresh = () => {
		if (busy()) return;
		setBusy('refresh');
		refresh()
			.then(
				() => setErr(null),
				(e) => setErr(errText(e) || t('Failed'))
			)
			.finally(() => setBusy(''));
	};

	const apply = (mode: string) => {
		if (busy()) return;
		setBusy('apply');
		rpc
			.offloadSet(mode)
			.then(() => {
				setErr(null);
				return refresh();
			})
			.catch((e) => setErr(errText(e) || t('Failed')))
			.finally(() => setBusy(''));
	};

	/** Fills the radio selection with the recommended mode; does not submit (Save & Apply still required). */
	const useRecommended = () => {
		const m = state().recommend;
		if (m) setSelected(m);
	};

	const active = () => !!state().current && state().current !== 'off';

	return (
		<div class="cbi-map">
			<h2 {...{ name: 'content' }}>{t('Flow Offload')}</h2>
			<div class="cbi-map-descr">{t('Configure firewall flow offloading to improve forwarding performance.')}</div>

			<OAlert text={err()} />

			<div class="cbi-section">
				<div class="o-section-bar">
					<h3>{t('Capability')}</h3>
					<button
						type="button"
						class={'cbi-button' + (busy() === 'refresh' ? ' spinning' : '')}
						disabled={busy() !== ''}
						onClick={doRefresh}
					>
						{t('Refresh')}
					</button>
				</div>

				<div class="o-kv-grid">
					<div class="o-kv-item">
						<div class="o-kv-label">{t('Current')}</div>
						<div class="o-kv-val">
							<StatusDot tone={active() ? 'ok' : 'off'} />
							<span>{modeLabel(state().current)}</span>
						</div>
						<div class="o-kv-sub">
							{t('Recommended')}: {modeLabel(state().recommend)}
						</div>
					</div>

					<div class="o-kv-item">
						<div class="o-kv-label">{t('Software offload')}</div>
						<div class="o-kv-val">
							<StatusDot tone={state().software_supported ? 'ok' : 'off'} />
							<span>{state().software_supported ? t('Available') : t('Not available')}</span>
						</div>
					</div>

					<div class="o-kv-item">
						<div class="o-kv-label">{t('Hardware offload')}</div>
						<div class="o-kv-val">
							<StatusDot tone={state().hardware_supported ? 'ok' : 'off'} />
							<span>{state().hardware_supported ? t('Available') : t('Not available')}</span>
						</div>
					</div>

					<div class="o-kv-item">
						<div class="o-kv-label">{t('Architecture')}</div>
						<div class="o-kv-val oi-mono">{state().arch || '—'}</div>
					</div>
				</div>

				<Show when={(state().warnings || []).length > 0}>
					<div class="oi-warn-box">
						<ul>
							<For each={state().warnings || []}>{(w) => <li>{w}</li>}</For>
						</ul>
					</div>
				</Show>
			</div>

			<div class="cbi-section">
				<h3>{t('Mode')}</h3>
				<div class="cbi-section-descr">{t('Applying reloads the firewall and may briefly interrupt traffic.')}</div>

				<div class="oi-field">
					<label>{t('Mode')}</label>
					<div class="oi-control">
						<div class="oi-radio-group" role="radiogroup" aria-label={t('Mode')}>
							<For each={MODES}>
								{(m) => {
									const disabled = () => modeDisabled(m);
									const isSelected = () => selected() === m;
									const isRec = () => state().recommend === m;
									return (
										<label
											class={
												'oi-radio-opt' +
												(isSelected() ? ' is-selected' : '') +
												(disabled() ? ' is-disabled' : '')
											}
											for={'offload-mode-' + m}
										>
											<input
												type="radio"
												name="offload_mode"
												id={'offload-mode-' + m}
												value={m}
												checked={isSelected()}
												disabled={disabled()}
												onChange={(e) => e.currentTarget.checked && setSelected(m)}
											/>
											<span class="oi-radio-label">{modeLabel(m)}</span>
											<Show when={isRec() && !disabled()}>
												<span class="oi-radio-tag">{t('Recommended')}</span>
											</Show>
											<Show when={disabled()}>
												<span class="oi-radio-tag oi-radio-tag-off">{t('Not available')}</span>
											</Show>
										</label>
									);
								}}
							</For>
						</div>
					</div>
				</div>

				<div class="cbi-page-actions">
					<button
						type="button"
						class={'cbi-button cbi-button-apply' + (busy() === 'apply' ? ' spinning' : '')}
						disabled={busy() !== ''}
						onClick={() => {
							const sel = selected();
							if (sel && (MODES as readonly string[]).includes(sel)) apply(sel);
						}}
					>
						{t('Save & Apply')}
					</button>
					<button type="button" class="cbi-button" disabled={busy() !== '' || !state().recommend} onClick={useRecommended}>
						{t('Use recommended settings')}
					</button>
				</div>
			</div>
		</div>
	);
}

export default function Offload(): JSX.Element {
	const [data] = useView(net.offloadDetect);
	return <View data={data()}>{(d) => <Page initial={d} />}</View>;
}
