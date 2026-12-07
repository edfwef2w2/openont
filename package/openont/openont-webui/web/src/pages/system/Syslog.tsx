// Port of stock view/status/syslog.js (logread via openont.sys_log).
import { t } from '~/i18n';
import { LogView } from './logview';

export default function Syslog() {
	return <LogView title={t('System Log')} kind="system" id="content_syslog" />;
}
