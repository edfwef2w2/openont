// Size report for the built UI (gzip sizes, what the browser downloads).
// Report only: going over the reference sizes prints a warning but never fails
// the build (the hard 60 KB / 30 KB budget was dropped on 2026-12-08).
//   first load (index.html + its scripts, stylesheets, modulepreloads)  ref 60 KB
//   every other JS chunk                                               ref 30 KB
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '../../files/www');
const FIRST = 60 * 1024;
const CHUNK = 30 * 1024;

function walk(d) {
	return readdirSync(d).flatMap((n) => {
		const p = join(d, n);
		return statSync(p).isDirectory() ? walk(p) : [p];
	});
}

const gz = (p) => gzipSync(readFileSync(p), { level: 9 }).length;
const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' KB';

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const refs = new Set(
	[...html.matchAll(/(?:src|href)="\/?([^"]+\.(?:js|css))"/g)].map((m) => resolve(dist, m[1]))
);

let first = gz(join(dist, 'index.html'));
let failed = false;
const rows = [];

for (const f of walk(dist)) {
	if (!/\.(js|css)$/.test(f)) continue;
	const size = gz(f);
	const name = relative(dist, f).replace(/\\/g, '/');
	if (refs.has(f)) {
		first += size;
		rows.push(`  first  ${kb(size)}  ${name}`);
	} else {
		const over = f.endsWith('.js') && size > CHUNK;
		if (over) failed = true;
		rows.push(`  ${over ? 'OVER ' : 'chunk'}  ${kb(size)}  ${name}`);
	}
}

rows.sort();
console.log(rows.join('\n'));
console.log(`first load ${kb(first)} / ${kb(FIRST)}`);
if (first > FIRST) failed = true;
if (failed) console.warn('budget: over the reference size (report only, not an error)');
