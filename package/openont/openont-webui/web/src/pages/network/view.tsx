// LuCI view.js load()/render() for the ported network pages: "Loading view…"
// spinner until load() resolves, then render(data). reload() stands in for
// location.reload(): it re-fetches and rebuilds the whole view from scratch
// (keyed on the new data object), so inputs start from the saved values.
import { Show, createSignal, type JSX } from 'solid-js';
import { t } from '~/i18n';
import { notifyError } from '~/ui/notify';

export function useView<T>(loader: () => Promise<T>) {
	const [data, setData] = createSignal<T>();
	const reload = () =>
		loader().then(
			(d) => {
				setData(() => d);
			},
			(e) => {
				notifyError(e);
			}
		);
	void reload();
	return [data, reload] as const;
}

export function View<T>(props: { data: T | undefined; children: (d: T) => JSX.Element }) {
	return (
		<Show when={props.data} keyed fallback={<div class="spinning">{t('Loading view…')}</div>}>
			{(d) => props.children(d)}
		</Show>
	);
}

/** The old views' `row(label, control, hint)`: `div.o-form-row > label + control + span.o-muted`. */
export function FormRow(props: { label: JSX.Element; hint?: JSX.Element; children: JSX.Element }) {
	return (
		<div class="o-form-row">
			<label>{props.label}</label>
			{props.children}
			{props.hint ? <span class="o-muted">{props.hint}</span> : ''}
		</div>
	);
}

export type DotTone = 'ok' | 'warn' | 'err' | 'off';

/** Compact status indicator dot (styled in interfaces.css). */
export function StatusDot(props: { tone: DotTone }) {
	return <span class={'oi-dot oi-dot-' + props.tone} aria-hidden="true" />;
}

/** Inline alert banner, hidden while empty. */
export function OAlert(props: { text: string | null; tone?: 'danger' | 'info' | 'warn' }) {
	return (
		<div
			class={'o-alert oi-alert oi-alert-' + (props.tone ?? 'danger')}
			role="alert"
			style={props.text == null ? { display: 'none' } : undefined}
		>
			{props.text ?? ''}
		</div>
	);
}

/** The old `select(options, value)`: `select.o-input` with the matching option selected. */
export function OSelect(props: {
	options: [string, string][];
	value: string;
	onChange?: (v: string, el: HTMLSelectElement) => void;
	style?: string;
}) {
	return (
		<select class="o-input" style={props.style} onChange={(e) => props.onChange?.(e.currentTarget.value, e.currentTarget)}>
			{props.options.map((o) => (
				<option value={o[0]} selected={o[0] === props.value}>
					{o[1]}
				</option>
			))}
		</select>
	);
}

export const badge = (cls: string, text: JSX.Element) => <span class={'o-badge ' + cls}>{text}</span>;

/** Old fmtUptime / fmtRemain: "1h 5m" or "5m 12s". */
export function hms(sec: number): string {
	const h = Math.floor(sec / 3600);
	const m = Math.floor((sec % 3600) / 60);
	return h > 0 ? h + 'h ' + m + 'm' : m + 'm ' + (sec % 60) + 's';
}
