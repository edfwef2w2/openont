// Typed wrappers for `openont` system methods that api/openont.ts does not
// cover yet (all are in the rpcd ACL's read list).
import { call } from './ubus';
import type { SysInfo, SysTime } from './openont';

export const sysApi = {
	sysInfo: () => call<SysInfo>('openont', 'sys_info'),
	/** Clock, zone and NTP settings (the `time` half of page_system). */
	sysTimeGet: () => call<SysTime>('openont', 'sys_time_get'),
	/** Files `sysupgrade -b` would put in a backup (`sysupgrade -l`). */
	sysBackupList: () => call<{ files: string[] }>('openont', 'sys_backup_list')
};
