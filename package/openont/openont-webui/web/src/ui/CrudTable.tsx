// Config-driven table + inline edit panel for CRUD lists (Port Mapping, DMZ,
// IP Groups, DNS Upstreams/Rules/Filter/Accel, DHCP Static Leases).
import { For, Show, createSignal, type JSX } from 'solid-js';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { alert, confirm } from './modal';
import { notifyError } from './notify';

type Row = Record<string, any>;
export type Widget = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export type Widgets = Record<string, Widget>;

export type CrudColumn<R extends Row, C> = {
	key?: string;
	label?: JSX.Element;
	/** Cell content; null / '' renders as "—". */
	format?: (row: R, ctx: C) => JSX.Element;
};

export type CrudField<C> = {
	key?: string;
	label?: JSX.Element;
	/** 'text' (default) · 'select' · 'textarea' · 'static' (disabled text, not saved). */
	type?: 'text' | 'select' | 'textarea' | 'static';
	/** <input type>, e.g. 'number' or 'password'. */
	inputType?: string;
	placeholder?: string;
	disabled?: boolean;
	rows?: number;
	/** Fixed value for 'static' fields, or the value when there is no key. */
	value?: string;
	/** Select options: plain values or [value, label]. */
	options?: Array<string | [string, string]>;
	/** Select options from ctx[optionsFrom] (list of objects). */
	optionsFrom?: string;
	optionValue?: string;
	optionLabel?: string;
	/** Extra first option ['', emptyLabel] for optionsFrom selects. */
	emptyLabel?: string;
	normalizeValue?: (v: string) => string;
	/** Row → widget value (instead of row[key]). */
	deserialize?: (row: Row, ctx: C) => unknown;
	/** Widget value → saved value (instead of trim()). */
	serialize?: (v: string, ctx: C) => unknown;
};

export type CrudRowAction<R extends Row, C> =
	| { id: 'edit'; label?: JSX.Element }
	| { id: 'copy'; label?: JSX.Element; transform?: (row: R, ctx: C) => Row }
	| { id: 'toggle' }
	| {
			id: 'delete';
			label?: JSX.Element;
			/** Return false to refuse; guardMessage is then shown in an alert. */
			guard?: (row: R, ctx: C) => boolean;
			guardMessage?: (row: R, ctx: C) => string;
			/** Confirmation text (default "Delete?"); return '' to skip confirming. */
			confirm?: (row: R, ctx: C) => string;
	  };

export type CrudApi<R extends Row, C> = { ctx: C; rows: readonly R[]; close: () => void };

export type CrudTableProps<R extends Row, C = Record<string, any>> = {
	title?: JSX.Element;
	description?: JSX.Element;
	sectionTitle?: JSX.Element;
	emptyText?: JSX.Element;
	rows: readonly R[];
	ctx?: C;
	columns: CrudColumn<R, C>[];
	/** add: show Add (default true); filterEnabled: All/Enabled/Disabled select; search + searchKeys. */
	toolbar?: { add?: boolean; filterEnabled?: boolean; search?: boolean; searchKeys?: string[] };
	fields?: CrudField<C>[];
	defaults?: Row;
	formTitle?: (row: Row | null, base: Row) => JSX.Element;
	actions?: {
		save?: (values: Row, row: Row | null, api: CrudApi<R, C>) => Promise<unknown> | unknown;
		delete?: (row: R, api: CrudApi<R, C>) => Promise<unknown> | unknown;
		enable?: (row: R, api: CrudApi<R, C>) => Promise<unknown> | unknown;
		disable?: (row: R, api: CrudApi<R, C>) => Promise<unknown> | unknown;
	};
	/** Default [{ id: 'edit' }, { id: 'delete' }]. */
	rowActions?: CrudRowAction<R, C>[];
	/** Extra content after the fields; widgets are the live DOM inputs by key. */
	afterFields?: (widgets: Widgets, api: CrudApi<R, C>) => JSX.Element;
	/** Called after a successful change; defaults to location.reload() like LuCI. */
	reload?: () => unknown;
};

const isThenable = (p: unknown): p is Promise<unknown> => !!p && typeof (p as Promise<unknown>).then === 'function';

export function CrudTable<R extends Row, C = Record<string, any>>(props: CrudTableProps<R, C>) {
	const ctx = () => (props.ctx ?? ({} as C)) as C & Record<string, any>;
	const tb = () => props.toolbar ?? { add: true };
	const [filter, setFilter] = createSignal('');
	const [query, setQuery] = createSignal('');
	const [edit, setEdit] = createSignal<{ row: Row | null; seq: number } | null>(null);
	let seq = 0;
	let searchTimer: number | undefined;

	const api = (): CrudApi<R, C> => ({ ctx: ctx(), rows: props.rows, close: () => setEdit(null) });
	const reload = () => (props.reload ? props.reload() : location.reload());
	const showEdit = (row: Row | null) => setEdit({ row, seq: ++seq });

	const reloadAfter = (p: unknown) => {
		if (!isThenable(p)) return;
		p.then(
			() => reload(),
			(e) => {
				notifyError(e);
				reload();
			}
		);
	};

	const cellText = (col: CrudColumn<R, C>, row: R): JSX.Element => {
		const v = col.format ? col.format(row, ctx()) : col.key ? row[col.key] : '';
		return v == null || v === '' ? '—' : v;
	};

	const matches = (row: R) => {
		if (tb().filterEnabled && filter() !== '' && (row.enabled ? '1' : '0') !== filter()) return false;
		const q = query().trim().toLowerCase();
		if (tb().search && q) {
			const blob = (tb().searchKeys ?? []).map((k) => row[k]).join(' ').toLowerCase();
			if (!blob.includes(q)) return false;
		}
		return true;
	};
	const visible = () => props.rows.filter(matches);

	const rowActions = (row: R) => {
		const acts = props.rowActions ?? [{ id: 'edit' }, { id: 'delete' }];
		const nodes: JSX.Element[] = [];
		const btn = (label: JSX.Element, fn: () => void, danger = false) => (
			<button
				type="button"
				class={'o-act-btn' + (danger ? ' o-act-btn-danger' : '')}
				onClick={(ev) => {
					ev.preventDefault();
					fn();
				}}
			>
				{label}
			</button>
		);
		for (const act of acts) {
			if (act.id === 'edit') {
				nodes.push(btn(act.label ?? t('Edit'), () => showEdit(row)));
			} else if (act.id === 'copy') {
				nodes.push(btn(act.label ?? t('Copy'), () => showEdit(act.transform ? act.transform(row, ctx()) : { ...row })));
			} else if (act.id === 'toggle') {
				nodes.push(
					btn(row.enabled ? t('Disable') : t('Enable'), () => {
						const fn = row.enabled ? props.actions?.disable : props.actions?.enable;
						if (fn) reloadAfter(fn(row, api()));
					})
				);
			} else if (act.id === 'delete') {
				nodes.push(
					btn(
						act.label ?? t('Delete'),
						async () => {
							if (act.guard && !act.guard(row, ctx())) {
								if (act.guardMessage) await alert(act.guardMessage(row, ctx()));
								return;
							}
							const msg = act.confirm ? act.confirm(row, ctx()) : t('Delete?');
							if (msg && !(await confirm(msg, { ok: t('Delete') }))) return;
							if (props.actions?.delete) reloadAfter(props.actions.delete(row, api()));
						},
						true
					)
				);
			}
		}
		return <div class="o-crud-row-acts">{nodes}</div>;
	};

	const widgetFor = (field: CrudField<C>, row: Row): Widget => {
		const type = field.type ?? 'text';
		const raw = field.deserialize ? field.deserialize(row, ctx()) : field.key ? row[field.key] : field.value;

		if (type === 'static')
			return (<input type="text" class="cbi-input-text" value={field.value != null ? field.value : String(raw ?? '')} disabled />) as HTMLInputElement;

		if (type === 'textarea')
			return (
				<textarea rows={field.rows ?? 4} placeholder={field.placeholder ?? ''}>
					{raw != null ? String(raw) : ''}
				</textarea>
			) as HTMLTextAreaElement;

		if (type === 'select') {
			let opts: Array<string | [string, string]> = field.options ?? [];
			const list = field.optionsFrom ? (ctx()[field.optionsFrom] as Row[] | undefined) : undefined;
			if (field.optionsFrom && list) {
				opts = [];
				if (field.emptyLabel != null) opts.push(['', field.emptyLabel]);
				const vk = field.optionValue ?? 'id';
				const lk = field.optionLabel ?? 'name';
				for (const it of list) opts.push([it[vk], it[lk] != null ? it[lk] : it[vk]]);
			}
			const sel = (
				<select class="cbi-input-select">
					{opts.map((o) => (
						<option value={Array.isArray(o) ? o[0] : o}>{Array.isArray(o) ? o[1] : o}</option>
					))}
				</select>
			) as HTMLSelectElement;
			let cur = raw != null ? String(raw) : '';
			if (field.normalizeValue) cur = field.normalizeValue(cur);
			sel.value = cur;
			return sel;
		}

		return (
			<input
				type={field.inputType ?? 'text'}
				class="cbi-input-text"
				value={raw != null ? String(raw) : ''}
				placeholder={field.placeholder ?? ''}
				disabled={!!field.disabled}
			/>
		) as HTMLInputElement;
	};

	const readFields = (fields: CrudField<C>[], widgets: Widgets) => {
		const values: Row = {};
		for (const f of fields) {
			if (!f.key || f.type === 'static') continue;
			const w = widgets[f.key];
			const v = w ? w.value : '';
			values[f.key] = f.serialize ? f.serialize(v, ctx()) : v.trim();
		}
		return values;
	};

	function EditBox(p: { row: Row | null }) {
		const fields = props.fields ?? [];
		const base: Row = { ...(props.defaults ?? {}), ...(p.row ?? {}) };
		const widgets: Widgets = {};
		const [err, setErr] = createSignal('');
		const [busy, setBusy] = createSignal(false);
		const title = props.formTitle ? props.formTitle(p.row, base) : p.row ? t('Edit') : t('Add');

		const rows = fields.map((f) => {
			const w = widgetFor(f, base);
			if (f.key) widgets[f.key] = w;
			return (
				<div class="cbi-value">
					<label class="cbi-value-title">{f.label ?? f.key ?? ''}</label>
					<div class="cbi-value-field">{w}</div>
				</div>
			);
		});
		const extra = props.afterFields?.(widgets, api());

		const save = () => {
			const values = readFields(fields, widgets);
			if (!props.actions?.save) return;
			const r = props.actions.save(values, p.row, api());
			if (!isThenable(r)) return;
			setBusy(true);
			r.then(
				(res) => {
					const out = res as { ok?: boolean; error?: string } | undefined;
					if (out && out.ok === false) setErr(out.error || t('Failed'));
					else {
						setEdit(null);
						reload();
					}
				},
				(e) => setErr(errText(e) || t('Failed'))
			).finally(() => setBusy(false));
		};

		return (
			<div class="cbi-section o-crud-edit">
				<h3>{title}</h3>
				<div class="alert-message warning" style={err() ? undefined : { display: 'none' }}>
					{err()}
				</div>
				<div class="cbi-section-node">
					{rows}
					{extra}
				</div>
				<div class="cbi-page-actions">
					<button type="button" class={'cbi-button cbi-button-apply' + (busy() ? ' spinning' : '')} disabled={busy()} onClick={save}>
						{t('Save & Apply')}
					</button>
					<button type="button" class="cbi-button" onClick={() => setEdit(null)}>
						{t('Cancel')}
					</button>
				</div>
			</div>
		);
	}

	const cols = () => props.columns;
	const heading = () => props.title ?? props.sectionTitle;

	return (
		<div class="cbi-map o-crud-block">
			<div class="o-crud-head">
				<div class="o-crud-head-text">
					<Show when={heading()}>
						<Show when={props.title} fallback={<h3 class="o-crud-subtitle">{props.sectionTitle}</h3>}>
							<h2 {...{ name: 'content' }}>{props.title}</h2>
						</Show>
					</Show>
					<Show when={props.description}>
						<div class="cbi-map-descr">{props.description}</div>
					</Show>
				</div>
				<div class="cbi-section-actions o-crud-toolbar">
					<Show when={tb().filterEnabled}>
						<select class="o-toolbar-select" value={filter()} onChange={(e) => setFilter(e.currentTarget.value)}>
							<option value="">{t('All')}</option>
							<option value="1">{t('Enabled')}</option>
							<option value="0">{t('Disabled')}</option>
						</select>
					</Show>
					<Show when={tb().search}>
						<input
							type="text"
							class="o-toolbar-search"
							placeholder={t('Search…')}
							onInput={(e) => {
								const v = e.currentTarget.value;
								window.clearTimeout(searchTimer);
								searchTimer = window.setTimeout(() => setQuery(v), 120);
							}}
						/>
					</Show>
					<Show when={tb().add !== false}>
						<button type="button" class="cbi-button cbi-button-add" onClick={() => showEdit(null)}>
							+ {t('Add')}
						</button>
					</Show>
				</div>
			</div>
			<div class="cbi-section o-crud-section">
				<div class="cbi-section-node">
					<table class="table cbi-section-table">
						<thead>
							<tr class="tr table-titles">
								<For each={cols()}>{(c) => <th class="th">{c.label ?? c.key ?? ''}</th>}</For>
								<th class="th o-crud-th-act">{t('Actions')}</th>
							</tr>
						</thead>
						<tbody>
							<For
								each={visible()}
								fallback={
									<tr class="tr">
										<td class="td cbi-empty" colSpan={cols().length + 1}>
											{props.emptyText ?? t('No entries.')}
										</td>
									</tr>
								}
							>
								{(row) => (
									<tr class="tr">
										<For each={cols()}>{(c) => <td class="td">{cellText(c, row)}</td>}</For>
										<td class="td o-crud-td-act">{rowActions(row)}</td>
									</tr>
								)}
							</For>
						</tbody>
					</table>
				</div>
			</div>
			<Show when={edit()} keyed>
				{(e) => <EditBox row={e.row} />}
			</Show>
		</div>
	);
}
