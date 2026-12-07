// List UI strings that have no zh-CN translation.
//   node scripts/i18n-missing.mjs            print missing keys
//   node scripts/i18n-missing.mjs --check    exit 1 if any are missing (CI)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src');
const i18n = join(src, 'i18n');

const dict = {};
for (const f of readdirSync(i18n)) if (f.endsWith('.json')) Object.assign(dict, JSON.parse(readFileSync(join(i18n, f), 'utf8')));

// t('…') calls, plus label/title/hint/body/head string literals that are
// translated later (field specs, menu entries, mode lists).
const patterns = [
	/\bt\(\s*'((?:[^'\\]|\\.)*)'/g,
	/\b(?:label|title|hint|body|head):\s*'((?:[^'\\]|\\.)*)'/g
];

const keys = new Set();
function walk(d) {
	for (const n of readdirSync(d)) {
		const p = join(d, n);
		if (statSync(p).isDirectory()) walk(p);
		else if (/\.tsx?$/.test(n)) {
			const s = readFileSync(p, 'utf8');
			for (const re of patterns) for (const m of s.matchAll(re)) keys.add(m[1].replace(/\\'/g, "'"));
		}
	}
}
walk(src);

// Pure tokens (units, protocol names, %-only strings) need no translation.
const skip = (k) => !/[a-z]{2}/.test(k) || /^(TCP|UDP|PPPoE|DHCP|DNS|IPv[46]|CPU|SQM|NAT|DMZ|kbit\/s|NXDOMAIN|REFUSED)$/.test(k);
const missing = [...keys].filter((k) => !(k in dict) && !skip(k)).sort();

console.log(JSON.stringify(missing, null, 1));
console.error(`i18n: ${keys.size} keys, ${missing.length} missing`);
if (process.argv.includes('--check') && missing.length) process.exit(1);
