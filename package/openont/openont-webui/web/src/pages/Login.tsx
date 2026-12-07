// LuCI login page, as luci-theme-openont sysauth.ut rendered it (blank page:
// no header, no footer). Signs in over ubus session.login instead of a form
// POST; a failed attempt shows the same error box.
import { Show, createSignal, onMount } from 'solid-js';
import { login } from '~/api/ubus';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { setAuth } from '~/shell/auth';

export default function Login() {
	const [user, setUser] = createSignal('root');
	const [pass, setPass] = createSignal('');
	const [failed, setFailed] = createSignal(false);
	const [message, setMessage] = createSignal('');
	const [busy, setBusy] = createSignal(false);
	let pw!: HTMLInputElement;

	onMount(() => pw.focus());

	const submit = async (ev: SubmitEvent) => {
		ev.preventDefault();
		if (busy()) return;
		setBusy(true);
		setFailed(false);
		setMessage('');
		try {
			await login(user(), pass());
			setAuth('in');
		} catch (e) {
			const text = errText(e);
			// Wrong credentials come back as "permission denied" (code 6).
			if ((e as { code?: number }).code === 6) setFailed(true);
			else setMessage(text);
			setPass('');
			pw.focus();
		} finally {
			setBusy(false);
		}
	};

	return (
		<main class="o-login-wrap">
			<div class="o-login-box">
				<h1 style={{ color: 'var(--bw-gray-900)' }}>OpenONT</h1>
				<p class="o-login-sub">{t('Administration Login')}</p>
				<form method="post" id="o-login-form" aria-busy={busy()} onSubmit={submit}>
					<Show when={failed()}>
						<div class="alert-message error" role="alert">
							{t('Invalid username and/or password! Please try again.')}
						</div>
					</Show>
					<Show when={message() && !failed()}>
						<div class="alert-message warning" role="alert">
							{message()}
						</div>
					</Show>
					<label for="luci_username">{t('Username')}</label>
					<input
						type="text"
						name="luci_username"
						id="luci_username"
						value={user()}
						onInput={(e) => setUser(e.currentTarget.value)}
						autocomplete="username"
						required
					/>
					<label for="luci_password">{t('Password')}</label>
					<input
						ref={pw}
						type="password"
						name="luci_password"
						id="luci_password"
						value={pass()}
						onInput={(e) => setPass(e.currentTarget.value)}
						autocomplete="current-password"
					/>
					<button
						type="submit"
						class={'o-btn o-btn-primary' + (busy() ? ' spinning' : '')}
						style={{ height: '38px' }}
						disabled={busy()}
					>
						{t('Log in')}
					</button>
				</form>
			</div>
		</main>
	);
}
