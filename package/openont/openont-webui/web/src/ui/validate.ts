// LuCI-style datatype checks for form fields. Each check returns true or
// the "Expecting: …" message LuCI shows; pass the result of validate() to an
// input's `invalid` prop to get the cbi-input-invalid styling.
//
//   <TextInput value={ip()} onInput={setIp} invalid={validate(ip(), dt.ip4addr)} />
import { t } from '~/i18n';

export type Check = (v: string) => true | string;

const expect = (what: string, ...args: Array<string | number>) => t('Expecting: %s', t(what, ...args));

const IP4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

function isIp6(v: string): boolean {
	if (!/^[0-9a-fA-F:.]+$/.test(v) || v.split('::').length > 2) return false;
	const tail = v.includes('.') ? v.slice(v.lastIndexOf(':') + 1) : '';
	if (tail && !IP4.test(tail)) return false;
	const head = tail ? v.slice(0, v.lastIndexOf(':') + 1).replace(/:$/, v.endsWith('::' + tail) ? ':' : '') : v;
	const groups = head.split(':').filter((g, i, a) => g !== '' || (i > 0 && i < a.length - 1));
	if (groups.some((g) => g !== '' && !/^[0-9a-fA-F]{1,4}$/.test(g))) return false;
	const n = groups.filter((g) => g !== '').length + (tail ? 2 : 0);
	return v.includes('::') ? n < 8 : n === 8;
}

const isPort = (v: string) => /^\d+$/.test(v) && +v >= 0 && +v <= 65535;
const isHostname = (v: string) =>
	v.length <= 253 && /^[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?(\.[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?)*\.?$/.test(v);

export const dt = {
	required: ((v) => v.trim() !== '' || expect('non-empty value')) as Check,
	ip4addr: ((v) => IP4.test(v) || expect('valid IPv4 address')) as Check,
	ip6addr: ((v) => isIp6(v) || expect('valid IPv6 address')) as Check,
	ipaddr: ((v) => IP4.test(v) || isIp6(v) || expect('valid IP address')) as Check,
	cidr4: ((v) => {
		const [a, m] = v.split('/');
		return (IP4.test(a) && m !== undefined && /^\d+$/.test(m) && +m <= 32) || expect('valid IPv4 CIDR');
	}) as Check,
	port: ((v) => isPort(v) || expect('valid port value')) as Check,
	portrange: ((v) => {
		const [a, b] = v.split('-');
		return (isPort(a) && (b === undefined || (isPort(b) && +b >= +a))) || expect('valid port or port range (port1-port2)');
	}) as Check,
	macaddr: ((v) => /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/.test(v) || expect('valid MAC address')) as Check,
	hostname: ((v) => isHostname(v) || expect('valid hostname')) as Check,
	host: ((v) => IP4.test(v) || isIp6(v) || isHostname(v) || expect('valid hostname or IP address')) as Check,
	uinteger: ((v) => /^\d+$/.test(v) || expect('positive integer value')) as Check,
	range:
		(min: number, max: number): Check =>
		(v) =>
			(/^-?\d+(\.\d+)?$/.test(v) && +v >= min && +v <= max) || expect('value between %d and %d', min, max)
};

/**
 * First failing check's message, or null when valid. An empty value passes
 * every check except dt.required (LuCI's optional-field behaviour).
 */
export function validate(value: string | number | null | undefined, ...checks: Check[]): string | null {
	const v = value == null ? '' : String(value).trim();
	for (const c of checks) {
		if (v === '' && c !== dt.required) continue;
		const r = c(v);
		if (r !== true) return r;
	}
	return null;
}
