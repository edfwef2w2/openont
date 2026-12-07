import { UbusError } from '~/api/ubus';
import { t } from '~/i18n';

/** What went wrong, in words a person can act on. */
export function errText(e: unknown): string {
	if (e instanceof UbusError) {
		if (e.code === 10) return t('Cannot reach the device. Check the cable and the address.');
		if (e.code === 6) return t('This account is not allowed to do that. Sign in again.');
		if (e.code === 7) return t('The device did not answer in time. Try again.');
		return e.message;
	}
	return e instanceof Error ? e.message : String(e);
}
