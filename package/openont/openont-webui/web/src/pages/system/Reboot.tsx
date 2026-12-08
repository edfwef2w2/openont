// Port of stock view/system/reboot.js, with a confirm step in front of the
// reboot (stock reboots on the first click).
import { createSignal } from 'solid-js';
import { rpc } from '~/api/openont';
import { t } from '~/i18n';
import { Button, CbiMap } from '~/ui/cbi';
import { confirm } from '~/ui/modal';
import { notifyError } from '~/ui/notify';
import { waitForDevice } from './waiting';

export default function Reboot() {
	const [busy, setBusy] = createSignal(false);

	const reboot = async () => {
		if (busy()) return;
		if (!(await confirm(t('Do you really want to reboot the device?'), { title: t('Reboot'), ok: t('Reboot') }))) return;
		setBusy(true);
		try {
			await rpc.sysReboot();
		} catch (e) {
			setBusy(false);
			notifyError(e);
			return;
		}
		waitForDevice(t('Rebooting…'), t('Device is rebooting…'));
	};

	return (
		<CbiMap title={t('Reboot')} descr={t('Restart the device to apply low-level changes or recover from a fault.')}>
			<div class="o-action-list">
				<div class="o-action-row">
					<div class="o-action-info">
						<div class="o-action-title">{t('Reboot device')}</div>
						<p class="o-action-desc">{t('Reboots the operating system of your device')}</p>
					</div>
					<div class="o-action-btns">
						<Button kind="negative" busy={busy()} onClick={reboot}>
							{t('Reboot')}
						</Button>
					</div>
				</div>
			</div>
		</CbiMap>
	);
}
