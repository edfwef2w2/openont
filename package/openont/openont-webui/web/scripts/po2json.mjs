// Merge a gettext catalogue into src/i18n/zh-CN.json. Existing entries in the
// JSON win, so hand edits survive a re-run.
//   node scripts/po2json.mjs path/to/file.po
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const po = process.argv[2];
if (!po) {
	console.error('usage: node scripts/po2json.mjs <file.po>');
	process.exit(2);
}
const out = resolve(here, '../src/i18n/zh-CN.json');

const unq = (s) => JSON.parse(s);
const entries = {};
let id = null, str = null, field = null;

function commit() {
	if (id && str) entries[id] = str;
	id = str = field = null;
}

for (const raw of readFileSync(po, 'utf8').split(/\r?\n/)) {
	const line = raw.trim();
	if (line.startsWith('msgid ')) {
		commit();
		id = unq(line.slice(6));
		field = 'id';
	} else if (line.startsWith('msgstr ')) {
		str = unq(line.slice(7));
		field = 'str';
	} else if (line.startsWith('"')) {
		if (field === 'id') id += unq(line);
		else if (field === 'str') str += unq(line);
	} else if (!line) {
		commit();
	}
}
commit();

const prev = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
const merged = { ...entries, ...prev };
const sorted = Object.fromEntries(Object.keys(merged).sort().map((k) => [k, merged[k]]));
writeFileSync(out, JSON.stringify(sorted, null, '\t') + '\n');
console.log(`po2json: ${Object.keys(entries).length} from po, ${Object.keys(sorted).length} total -> ${out}`);
