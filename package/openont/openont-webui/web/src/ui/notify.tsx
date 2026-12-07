// LuCI ui.addNotification(): `.alert-message` boxes at the top of
// #maincontent with a Dismiss button, fade-in / fade-out like ui.js.
// Notifications are cleared on navigation (a LuCI page load did the same).
import { For, Show, createSignal, type JSX } from 'solid-js';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';

type Body = JSX.Element | (() => JSX.Element);
type Note = { id: number; title: JSX.Element | null; body: () => JSX.Element; classes: string[] };

const [notes, setNotes] = createSignal<Note[]>([]);
const [leaving, setLeaving] = createSignal<ReadonlySet<number>>(new Set());
let seq = 0;

const asFn = (b: Body): (() => JSX.Element) => (typeof b === 'function' ? (b as () => JSX.Element) : () => b);

/**
 * Show a notification. `classes` are alert classes: 'danger' / 'error',
 * 'warning', 'success', 'info', 'notice'. Returns an id for removeNotification.
 */
export function addNotification(title: JSX.Element | null, body: Body, ...classes: string[]): number {
	const id = ++seq;
	setNotes((l) => [{ id, title, body: asFn(body), classes }, ...l]);
	return id;
}

/** Same, removed automatically after `timeout` ms (LuCI addTimeLimitedNotification). */
export function addTimeLimitedNotification(title: JSX.Element | null, body: Body, timeout = 5000, ...classes: string[]): number {
	const id = addNotification(title, body, ...classes);
	window.setTimeout(() => removeNotification(id), timeout);
	return id;
}

/** Fade out (0.4 s, the .fade-out animation) and remove. */
export function removeNotification(id: number) {
	if (!notes().some((n) => n.id === id) || leaving().has(id)) return;
	setLeaving((s) => new Set(s).add(id));
	window.setTimeout(() => {
		setNotes((l) => l.filter((n) => n.id !== id));
		setLeaving((s) => {
			const n = new Set(s);
			n.delete(id);
			return n;
		});
	}, 400);
}

export function clearNotifications() {
	setNotes([]);
	setLeaving(new Set<number>());
}

/** An error as a 'danger' notification, in words a person can act on. */
export function notifyError(e: unknown, title: JSX.Element | null = null): number {
	return addNotification(title, <p>{errText(e)}</p>, 'danger');
}

/** Rendered by the shell as the first child of #maincontent. */
export function NotificationHost() {
	return (
		<For each={notes()}>
			{(n) => (
				<div
					class={['alert-message', leaving().has(n.id) ? 'fade-out' : 'fade-in', ...n.classes].join(' ')}
					style="display:flex"
				>
					<div style="flex:10">
						<Show when={n.title}>{(ti) => <h4>{ti()}</h4>}</Show>
						{n.body()}
					</div>
					<div style="flex:1 1 auto; display:flex">
						<button type="button" class="btn" style="margin-left:auto; margin-top:auto" onClick={() => removeNotification(n.id)}>
							{t('Dismiss')}
						</button>
					</div>
				</div>
			)}
		</For>
	);
}
