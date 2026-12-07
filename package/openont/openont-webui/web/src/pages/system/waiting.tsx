// The spinning, undismissable "Rebooting…" / "Flashing…" / "Erasing..." modal
// LuCI shows before ui.awaitReconnect(); after 150 s it turns into the
// "Device unreachable!" warning, like reboot.js.
import { t } from '~/i18n';
import { showModal } from '~/ui/modal';
import { awaitReconnect } from './reconnect';

/** `message` may hold LuCI's `<br />` markup (it comes from our own catalogue). */
export function waitForDevice(title: string, message: string, ...hosts: string[]) {
	showModal(title, () => (
		<p
			class="spinning"
			style={{ margin: '4px 0 8px', color: 'var(--bw-gray-700)', 'font-size': '13px', 'line-height': '1.6' }}
			innerHTML={message}
		/>
	));
	awaitReconnect(
		() =>
			showModal(title, () => (
				<p class="spinning alert-message warning" style={{ margin: '4px 0 8px', 'font-size': '13px', 'line-height': '1.5' }}>
					{t('Device unreachable! Still waiting for device...')}
				</p>
			)),
		...hosts
	);
}
