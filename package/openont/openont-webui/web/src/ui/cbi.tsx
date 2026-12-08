// LuCI 24.10 form.js / ui.js markup as Solid components, so pages render the
// DOM the legacy theme CSS (cascade.css + theme.css) was written for.
// See src/ui/README.md for the API.
import { For, Show, createSignal, createUniqueId, splitProps, type JSX } from 'solid-js';
import { t } from '~/i18n';

type Children = { children?: JSX.Element };

// --- map / section / value -----------------------------------------------------

/** form.Map: `div.cbi-map > h2[name=content] + div.cbi-map-descr`, then sections. */
export function CbiMap(
	props: { title?: JSX.Element; descr?: JSX.Element; id?: string; actions?: JSX.Element } & Children
) {
	return (
		<div class="cbi-map" id={props.id}>
			<Show
				when={props.actions}
				fallback={
					<Show when={props.title}>
						<h2 {...{ name: 'content' }}>{props.title}</h2>
					</Show>
				}
			>
				<div class="o-section-bar o-page-head">
					<h2 class="o-page-title" {...{ name: 'content' }}>
						{props.title}
					</h2>
					<div class="o-action-btns">{props.actions}</div>
				</div>
			</Show>
			<Show when={props.descr}>
				<div class="cbi-map-descr">{props.descr}</div>
			</Show>
			{props.children}
		</div>
	);
}

/** form.TypedSection / NamedSection: `div.cbi-section > h3 + div.cbi-section-descr + div.cbi-section-node`. */
export function CbiSection(props: { title?: JSX.Element; descr?: JSX.Element; id?: string; class?: string } & Children) {
	return (
		<div class={'cbi-section' + (props.class ? ' ' + props.class : '')} id={props.id}>
			<Show when={props.title}>
				<h3>{props.title}</h3>
			</Show>
			<Show when={props.descr}>
				<div class="cbi-section-descr">{props.descr}</div>
			</Show>
			<div class="cbi-section-node">{props.children}</div>
		</div>
	);
}

/**
 * One option row: `div.cbi-value > label.cbi-value-title + div.cbi-value-field`
 * with `div.cbi-value-description` under the widget. Pass `for` = the widget id
 * so clicking the label focuses it.
 */
export function CbiValue(
	props: { label?: JSX.Element; description?: JSX.Element; for?: string; last?: boolean; class?: string } & Children
) {
	return (
		<div class={'cbi-value' + (props.last ? ' cbi-value-last' : '') + (props.class ? ' ' + props.class : '')}>
			<label class="cbi-value-title" for={props.for}>
				{props.label}
			</label>
			<div class="cbi-value-field">
				{props.children}
				<Show when={props.description}>
					<div class="cbi-value-description">{props.description}</div>
				</Show>
			</div>
		</div>
	);
}

// --- widgets -------------------------------------------------------------------

type InvalidProp = {
	/** Validation message (e.g. from validate()); non-empty marks the field invalid. */
	invalid?: string | null | false;
};

const invalidAttrs = (msg: string | null | false | undefined) =>
	msg ? { 'data-tooltip': msg, 'data-tooltip-style': 'error' } : {};

export type TextInputProps = InvalidProp & {
	id?: string;
	value: string | number | null | undefined;
	onInput?: (v: string) => void;
	onChange?: (v: string) => void;
	type?: 'text' | 'number' | 'password';
	placeholder?: string;
	disabled?: boolean;
	readonly?: boolean;
	size?: number;
	class?: string;
};

/**
 * ui.Textfield: `div > input.cbi-input-text` (type=password → `cbi-input-password`
 * inside `div.control-group` with LuCI's reveal button).
 */
export function TextInput(props: TextInputProps) {
	const [reveal, setReveal] = createSignal(false);
	const isPw = () => props.type === 'password';
	const input = () => (
		<input
			id={props.id}
			type={isPw() ? (reveal() ? 'text' : 'password') : props.type === 'number' ? 'number' : 'text'}
			class={
				(isPw() ? 'cbi-input-password' : 'cbi-input-text') +
				(props.invalid ? ' cbi-input-invalid' : '') +
				(props.class ? ' ' + props.class : '')
			}
			value={props.value ?? ''}
			placeholder={props.placeholder}
			disabled={props.disabled}
			readOnly={props.readonly}
			size={props.size}
			autocomplete={isPw() ? 'new-password' : undefined}
			onInput={(e) => props.onInput?.(e.currentTarget.value)}
			onChange={(e) => props.onChange?.(e.currentTarget.value)}
			{...invalidAttrs(props.invalid)}
		/>
	);
	return (
		<Show when={isPw()} fallback={<div>{input()}</div>}>
			<div class="control-group">
				{input()}
				<button
					type="button"
					class="cbi-button cbi-button-neutral"
					title={t('Reveal/hide password')}
					aria-label={t('Reveal/hide password')}
					onClick={() => setReveal(!reveal())}
				>
					∗
				</button>
			</div>
		</Show>
	);
}

export type SelectOption = string | [value: string, label: JSX.Element];

/** ui.Select (widget=select): `select.cbi-input-select`. */
export function Select(
	props: InvalidProp & {
		id?: string;
		value: string | null | undefined;
		options: SelectOption[];
		onChange?: (v: string) => void;
		disabled?: boolean;
		class?: string;
	}
) {
	return (
		<select
			id={props.id}
			class={'cbi-input-select' + (props.invalid ? ' cbi-input-invalid' : '') + (props.class ? ' ' + props.class : '')}
			disabled={props.disabled}
			onChange={(e) => props.onChange?.(e.currentTarget.value)}
			{...invalidAttrs(props.invalid)}
		>
			<For each={props.options}>
				{(o) => {
					const v = Array.isArray(o) ? o[0] : o;
					return (
						<option value={v} selected={v === (props.value ?? '')}>
							{Array.isArray(o) ? o[1] : o}
						</option>
					);
				}}
			</For>
		</select>
	);
}

/** ui.Checkbox (LuCI 24): `div.cbi-checkbox > input[type=checkbox] + label[for]`. */
export function Checkbox(props: {
	id?: string;
	checked: boolean;
	onChange?: (v: boolean) => void;
	disabled?: boolean;
	/** Optional inline text after the box (LuCI tooltip-less "label" use). */
	label?: JSX.Element;
}) {
	const fallbackId = createUniqueId();
	const id = () => props.id ?? 'cbox-' + fallbackId;
	return (
		<div class="cbi-checkbox">
			<input
				id={id()}
				type="checkbox"
				value="1"
				checked={props.checked}
				disabled={props.disabled}
				onChange={(e) => props.onChange?.(e.currentTarget.checked)}
			/>
			<label for={id()}>{props.label}</label>
		</div>
	);
}

/**
 * ui.DynamicList: `div.cbi-dynlist > div.item > span` per value (click to
 * remove), then `div.add-item.control-group > input.cbi-input-text + button.cbi-button-add`.
 * `check` validates a new entry before it is added.
 */
export function DynList(props: {
	id?: string;
	values: string[];
	onChange: (v: string[]) => void;
	placeholder?: string;
	check?: (v: string) => string | null;
	disabled?: boolean;
}) {
	const [draft, setDraft] = createSignal('');
	const err = () => (draft().trim() && props.check ? props.check(draft().trim()) : null);
	const add = () => {
		const v = draft().trim();
		if (!v || err()) return;
		if (!props.values.includes(v)) props.onChange([...props.values, v]);
		setDraft('');
	};
	return (
		<div class="cbi-dynlist" id={props.id}>
			<For each={props.values}>
				{(v, i) => (
					<div
						class="item"
						tabIndex={0}
						onClick={() => !props.disabled && props.onChange(props.values.filter((_, j) => j !== i()))}
						onKeyDown={(e) => {
							if ((e.key === 'Delete' || e.key === 'Backspace') && !props.disabled)
								props.onChange(props.values.filter((_, j) => j !== i()));
						}}
					>
						<span>{v}</span>
					</div>
				)}
			</For>
			<div class="add-item control-group">
				<input
					type="text"
					class={'cbi-input-text' + (err() ? ' cbi-input-invalid' : '')}
					placeholder={props.placeholder}
					value={draft()}
					disabled={props.disabled}
					onInput={(e) => setDraft(e.currentTarget.value)}
					onKeyDown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							add();
						}
					}}
					{...invalidAttrs(err())}
				/>
				<button type="button" class="cbi-button cbi-button-add" disabled={props.disabled} onClick={add}>
					+
				</button>
			</div>
		</div>
	);
}

// --- buttons -------------------------------------------------------------------

export type ButtonKind = 'apply' | 'save' | 'reset' | 'add' | 'edit' | 'remove' | 'negative' | 'positive' | 'action' | 'neutral';

/** `button.btn.cbi-button.cbi-button-<kind>`; `busy` adds LuCI's `spinning` and disables it. */
export function Button(
	props: { kind?: ButtonKind; busy?: boolean; important?: boolean } & JSX.ButtonHTMLAttributes<HTMLButtonElement>
) {
	const [own, rest] = splitProps(props, ['kind', 'busy', 'important', 'class', 'disabled', 'children', 'type']);
	return (
		<button
			type={own.type ?? 'button'}
			class={
				'btn cbi-button' +
				(own.kind ? ' cbi-button-' + own.kind : '') +
				(own.important ? ' important' : '') +
				(own.busy ? ' spinning' : '') +
				(own.class ? ' ' + own.class : '')
			}
			disabled={own.disabled || own.busy}
			{...rest}
		>
			{own.children}
		</button>
	);
}

/**
 * form.Map page footer: `div.cbi-page-actions` with Save & Apply / Save /
 * Reset (only the handlers you pass are shown). Each handler may return a
 * promise; its button spins and all three are disabled until it settles.
 */
export function PageActions(props: {
	onApply?: () => unknown;
	onSave?: () => unknown;
	onReset?: () => unknown;
	disabled?: boolean;
}) {
	const [busy, setBusy] = createSignal<'' | 'apply' | 'save' | 'reset'>('');
	const run = async (which: 'apply' | 'save' | 'reset', fn?: () => unknown) => {
		if (!fn || busy()) return;
		setBusy(which);
		try {
			await fn();
		} finally {
			setBusy('');
		}
	};
	const off = () => props.disabled || busy() !== '';
	return (
		<div class="cbi-page-actions">
			<Show when={props.onApply}>
				<button
					type="button"
					class={'btn cbi-button cbi-button-apply' + (busy() === 'apply' ? ' spinning' : '')}
					disabled={off()}
					onClick={() => run('apply', props.onApply)}
				>
					{t('Save & Apply')}
				</button>{' '}
			</Show>
			<Show when={props.onSave}>
				<button
					type="button"
					class={'btn cbi-button cbi-button-save' + (busy() === 'save' ? ' spinning' : '')}
					disabled={off()}
					onClick={() => run('save', props.onSave)}
				>
					{t('Save')}
				</button>{' '}
			</Show>
			<Show when={props.onReset}>
				<button
					type="button"
					class={'btn cbi-button cbi-button-reset' + (busy() === 'reset' ? ' spinning' : '')}
					disabled={off()}
					onClick={() => run('reset', props.onReset)}
				>
					{t('Reset')}
				</button>
			</Show>
		</div>
	);
}

// --- table section -------------------------------------------------------------

export type CbiColumn<R> = {
	title: JSX.Element;
	/** Cell content; also used as the `data-title` mobile.css shows on narrow screens. */
	cell: (row: R, index: number) => JSX.Element;
	/** Plain-text title for data-title (defaults to `title` when it is a string). */
	key?: string;
};

/**
 * form.TableSection: `div.cbi-section.cbi-tblsection > h3 + div.cbi-section-descr +
 * table.table.cbi-section-table` with `tr.tr.table-titles > th.th` and one
 * `tr.tr.cbi-section-table-row > td.td.cbi-value-field` per row. `actions`
 * renders the trailing `td.cbi-section-table-cell.nowrap.cbi-section-actions`;
 * no rows → LuCI's `tr.placeholder` "This section contains no values yet".
 * `onAdd` adds `div.cbi-section-create` with an Add button below the table.
 */
export function CbiTable<R>(props: {
	title?: JSX.Element;
	descr?: JSX.Element;
	columns: CbiColumn<R>[];
	rows: readonly R[];
	rowKey?: (row: R) => string;
	actions?: (row: R, index: number) => JSX.Element;
	empty?: JSX.Element;
	onAdd?: () => void;
	addLabel?: JSX.Element;
	id?: string;
}) {
	const ncols = () => props.columns.length + (props.actions ? 1 : 0);
	const dataTitle = (c: CbiColumn<R>) => c.key ?? (typeof c.title === 'string' ? c.title : undefined);
	return (
		<div class="cbi-section cbi-tblsection" id={props.id}>
			<Show when={props.title}>
				<h3>{props.title}</h3>
			</Show>
			<Show when={props.descr}>
				<div class="cbi-section-descr">{props.descr}</div>
			</Show>
			<table class="table cbi-section-table">
				<thead>
					<tr class="tr table-titles">
						<For each={props.columns}>{(c) => <th class="th cbi-section-table-cell">{c.title}</th>}</For>
						<Show when={props.actions}>
							<th class="th cbi-section-table-cell cbi-section-actions">&#8203;</th>
						</Show>
					</tr>
				</thead>
				<tbody>
					<For
						each={props.rows}
						fallback={
							<tr class="tr placeholder">
								<td class="td" colSpan={ncols()}>
									<em>{props.empty ?? t('This section contains no values yet')}</em>
								</td>
							</tr>
						}
					>
						{(row, i) => (
							<tr class="tr cbi-section-table-row" data-sid={props.rowKey?.(row)}>
								<For each={props.columns}>
									{(c) => (
										<td class="td cbi-value-field" data-title={dataTitle(c)}>
											{c.cell(row, i())}
										</td>
									)}
								</For>
								<Show when={props.actions}>
									{(act) => (
										<td class="td cbi-section-table-cell nowrap cbi-section-actions">
											<div>{act()(row, i())}</div>
										</td>
									)}
								</Show>
							</tr>
						)}
					</For>
				</tbody>
			</table>
			<Show when={props.onAdd}>
				<div class="cbi-section-create">
					<button type="button" class="btn cbi-button cbi-button-add" title={t('Add')} onClick={() => props.onAdd?.()}>
						{props.addLabel ?? t('Add')}
					</button>
				</div>
			</Show>
		</div>
	);
}

// --- in-page tabs --------------------------------------------------------------

export type CbiTab = { name: string; title: JSX.Element; content: () => JSX.Element };

/**
 * form.Section tabs: `ul.cbi-tabmenu > li.cbi-tab | li.cbi-tab-disabled > a`
 * over `div[data-tab][data-tab-active]` panes (inactive panes stay mounted but hidden).
 */
export function CbiTabs(props: { tabs: CbiTab[]; initial?: string; onChange?: (name: string) => void }) {
	const [active, setActive] = createSignal(props.initial ?? props.tabs[0]?.name ?? '');
	const pick = (ev: MouseEvent, name: string) => {
		ev.preventDefault();
		setActive(name);
		props.onChange?.(name);
	};
	return (
		<>
			<ul class="cbi-tabmenu">
				<For each={props.tabs}>
					{(tab) => (
						<li class={active() === tab.name ? 'cbi-tab' : 'cbi-tab-disabled'} data-tab={tab.name}>
							<a href="#" onClick={(ev) => pick(ev, tab.name)}>
								{tab.title}
							</a>
						</li>
					)}
				</For>
			</ul>
			<div class="cbi-section-node cbi-section-node-tabbed">
				<For each={props.tabs}>
					{(tab) => (
						<div
							data-tab={tab.name}
							data-tab-active={active() === tab.name ? 'true' : 'false'}
							style={active() === tab.name ? undefined : { display: 'none' }}
						>
							{tab.content()}
						</div>
					)}
				</For>
			</div>
		</>
	);
}
