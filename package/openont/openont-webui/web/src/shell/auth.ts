// Session gate: 'checking' while a stored session is verified, 'in' shows the
// shell, 'out' the login page. An expired session goes back to 'out' and,
// after signing in again, the user lands on the page they were on.
import { createSignal } from 'solid-js';
import { checkSession, hasSession, logout, onExpired } from '~/api/ubus';
import { hideModal } from '~/ui/modal';

export type AuthState = 'checking' | 'in' | 'out';

const [auth, setAuth] = createSignal<AuthState>(hasSession() ? 'checking' : 'out');
export { auth, setAuth };

export function initAuth() {
	onExpired(() => {
		hideModal();
		setAuth('out');
	});
	if (hasSession()) void checkSession().then((ok) => setAuth(ok ? 'in' : 'out'));
}

/** LuCI admin/logout: drop the session and return to the login page at "/". */
export async function signOut() {
	await logout();
	history.replaceState(null, '', location.pathname + location.search + '#/');
	setAuth('out');
}
