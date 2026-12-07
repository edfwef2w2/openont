// LuCI ui.showModal() / ui.hideModal(): one `#modal_overlay > .modal`
// (h4 title + body, buttons in `div.right`); body gets
// `modal-overlay-active` while it is open, which is what shows the overlay.
import { Show, createEffect, createSignal, type JSX } from 'solid-js';
import { t } from '~/i18n';

type Body = JSX.Element | (() => JSX.Element);
type Spec = { title: JSX.Element | null; body: () => JSX.Element; class?: string; onHide?: () => void };

const [modal, setModal] = createSignal<Spec | null>(null);
export { modal as currentModal };

/** Open a modal; replaces (and hides) any open one. `cls` is added to `.modal` (e.g. 'cbi-modal'). */
export function showModal(title: JSX.Element | null, body: Body, cls?: string, onHide?: () => void) {
	const prev = modal();
	setModal({ title, body: typeof body === 'function' ? (body as () => JSX.Element) : () => body, class: cls, onHide });
	prev?.onHide?.();
}

export function hideModal() {
	const m = modal();
	if (!m) return;
	setModal(null);
	m.onHide?.();
}

export type ConfirmOptions = {
	title?: JSX.Element;
	/** Confirm button text (default "OK"). */
	ok?: JSX.Element;
	/** Confirm button style: cbi-button-<okKind> (default 'negative'). */
	okKind?: 'negative' | 'positive' | 'action' | 'apply' | 'remove' | 'save';
	cancel?: JSX.Element;
};

/** Modal replacement for window.confirm(). Resolves false when cancelled or closed otherwise. */
export function confirm(message: JSX.Element, opts: ConfirmOptions = {}): Promise<boolean> {
	return new Promise((resolve) => {
		const done = (v: boolean) => {
			resolve(v);
			hideModal();
		};
		showModal(
			opts.title ?? null,
			() => (
				<>
					<p>{message}</p>
					<div class="right">
						<button type="button" class="btn" onClick={() => done(false)}>
							{opts.cancel ?? t('Cancel')}
						</button>{' '}
						<button type="button" class={`btn cbi-button cbi-button-${opts.okKind ?? 'negative'} important`} onClick={() => done(true)}>
							{opts.ok ?? t('OK')}
						</button>
					</div>
				</>
			),
			undefined,
			() => resolve(false)
		);
	});
}

/** Modal replacement for window.alert(). */
export function alert(message: JSX.Element, title: JSX.Element | null = null): Promise<void> {
	return new Promise((resolve) => {
		showModal(
			title,
			() => (
				<>
					<p>{message}</p>
					<div class="right">
						<button type="button" class="btn" onClick={() => hideModal()}>
							{t('Close')}
						</button>
					</div>
				</>
			),
			undefined,
			() => resolve()
		);
	});
}

/** Rendered once at the app root (after the shell, so it stacks above the sidebar). */
export function ModalHost() {
	createEffect(() => document.body.classList.toggle('modal-overlay-active', !!modal()));
	return (
		<div id="modal_overlay">
			<Show when={modal()}>
				{(m) => (
					<div class={'modal' + (m().class ? ' ' + m().class : '')} role="dialog" aria-modal="true">
						<Show when={m().title}>{(ti) => <h4>{ti()}</h4>}</Show>
						{m().body()}
					</div>
				)}
			</Show>
		</div>
	);
}
