// Wrappers for openont rpcd methods that api/openont.ts does not expose yet.
import { call } from './ubus';
import type { SqmList } from './openont';

export const fw = {
	/** The SQM queues alone (page_offload also runs the offload probe). */
	sqmList: () => call<SqmList>('openont', 'sqm_list', {})
};
