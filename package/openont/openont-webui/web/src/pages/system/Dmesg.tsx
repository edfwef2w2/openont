// Port of stock view/status/dmesg.js (dmesg via openont.sys_log kind=kernel).
import { t } from '~/i18n';
import { LogView } from './logview';

export default function Dmesg() {
	return <LogView title={t('Kernel Log')} kind="kernel" id="content_dmesg" />;
}
