// Keys are the English source strings, so an untranslated key still reads
// correctly. zh-CN.json is the base catalogue (scripts/po2json.mjs merges a
// gettext .po into it); zh-CN.<area>.json files hold strings added per area
// and win over the base catalogue.
import { createSignal } from 'solid-js';

export type Lang = 'zh-CN' | 'en';

const files = import.meta.glob<Record<string, string>>('./zh-CN*.json', { eager: true, import: 'default' });
const zh: Record<string, string> = { ...(files['./zh-CN.json'] ?? {}) };
for (const k of Object.keys(files).sort()) if (k !== './zh-CN.json') Object.assign(zh, files[k]);

const dicts: Record<Lang, Record<string, string>> = { 'zh-CN': zh, en: {} };

function initial(): Lang {
	try {
		const saved = localStorage.getItem('openont.lang');
		if (saved === 'en' || saved === 'zh-CN') return saved;
	} catch {
		/* ignore */
	}
	return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

const [lang, setLangSignal] = createSignal<Lang>(initial());
export { lang };

export function setLang(l: Lang) {
	try {
		localStorage.setItem('openont.lang', l);
	} catch {
		/* ignore */
	}
	document.documentElement.lang = l;
	setLangSignal(l);
}

/** Translate and fill `%s` / `%d` placeholders in order. Reactive on lang(). */
export function t(key: string, ...args: Array<string | number>): string {
	const s = dicts[lang()][key] ?? key;
	if (!args.length) return s;
	let i = 0;
	return s.replace(/%[sd]/g, () => String(args[i++] ?? ''));
}
