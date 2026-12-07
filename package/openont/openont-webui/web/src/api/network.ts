// Read calls the old LuCI views (view/openont/network.js, dhcp.js, offload.js)
// loaded and polled, which api/openont.ts only exposes bundled as page_*.
// The rpcd ACL grants each of them on its own.
import { call } from './ubus';
import type { DhcpStatus, IfaceStatus, Lease, Offload } from './openont';

const o = <T>(method: string, params: object = {}) => call<T>('openont', method, params);

export const net = {
	ifaceStatus: () => o<IfaceStatus>('iface_status'),
	dhcpStatus: () => o<DhcpStatus>('dhcp_status'),
	dhcpLeases: () => o<{ leases?: Lease[] }>('dhcp_leases'),
	offloadDetect: () => o<Offload>('offload_detect')
};
