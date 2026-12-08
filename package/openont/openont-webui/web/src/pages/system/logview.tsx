// Shared log viewer for System Log (logread) and Kernel Log (dmesg) via
// openont.sys_log. Toolbar with search filter, auto-refresh, head/tail jump,
// copy and refresh above a contained monospace .o-log-box viewport.
import { Show, createEffect, createMemo, createResource, createSignal, onCleanup } from 'solid-js';
import { rpc } from '~/api/openont';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';

const LINES = 1000;

async function copyText(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		/* fallback below */
	}
	try {
		const ta = document.createElement('textarea');
		ta.value = text;
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		const ok = document.execCommand('copy');
		ta.remove();
		return ok;
	} catch {
		return false;
	}
}

export function LogView(props: { title: string; kind: 'system' | 'kernel'; id: string }) {
	const [log, { refetch }] = createResource(
		() => props.kind,
		(kind) => rpc.sysLog(LINES, kind).then((r) => r.log ?? '')
	);
	const [query, setQuery] = createSignal('');
	const [auto, setAuto] = createSignal(false);
	const [copied, setCopied] = createSignal(false);

	let box: HTMLPreElement | undefined;
	let initialized = false;
	let copyTimer: number | undefined;

	onCleanup(() => {
		if (copyTimer !== undefined) window.clearTimeout(copyTimer);
	});

	const lines = createMemo(() => {
		const s = (log.latest ?? '').trimEnd();
		return s ? s.split(/\r?\n/) : [];
	});

	const filtered = createMemo(() => {
		const q = query().trim().toLowerCase();
		if (!q) return lines();
		return lines().filter((line) => line.toLowerCase().includes(q));
	});

	const scrollToTail = () => {
		if (box) box.scrollTop = box.scrollHeight;
	};

	const scrollToHead = () => {
		if (box) box.scrollTop = 0;
	};

	createEffect(() => {
		if (log.latest == null) return;
		const atTail = !initialized || !box || box.scrollHeight - box.scrollTop - box.clientHeight < 24;
		initialized = true;
		if (atTail) queueMicrotask(scrollToTail);
	});

	createEffect(() => {
		if (!auto()) return;
		const timer = window.setInterval(() => {
			if (!document.hidden && !log.loading) void refetch();
		}, 5000);
		onCleanup(() => window.clearInterval(timer));
	});

	const handleCopy = async () => {
		const text = filtered().join('\n');
		if (!text) return;
		if (await copyText(text)) {
			setCopied(true);
			if (copyTimer !== undefined) window.clearTimeout(copyTimer);
			copyTimer = window.setTimeout(() => setCopied(false), 1500);
		}
	};

	return (
		<div class="cbi-map" id={props.id}>
			<div class="cbi-map-descr">
				{props.kind === 'kernel'
					? t('Messages from the kernel ring buffer, newest at the bottom.')
					: t('Messages from the system log, newest at the bottom.')}
			</div>
			<Show
				when={!log.error}
				fallback={
					<div>
						<div class="alert-message warning">{t('Unable to load log data: %s', errText(log.error))}</div>
						<button type="button" class="btn" onClick={() => void refetch()}>
							{t('Refresh')}
						</button>
					</div>
				}
			>
				<Show when={log.latest != null} fallback={<p class="spinning">{t('Loading view…')}</p>}>
					<div class="o-log-toolbar">
						<div style={{ display: 'flex', 'align-items': 'center', 'flex-wrap': 'wrap', gap: '8px' }}>
							<input
								type="text"
								class="o-toolbar-search"
								value={query()}
								onInput={(e) => setQuery(e.currentTarget.value)}
								placeholder={t('Search…')}
								aria-label={t('Search…')}
							/>
							<span
								style={{
									'font-size': '12px',
									color: 'var(--bw-gray-500)',
									'font-variant-numeric': 'tabular-nums'
								}}
							>
								{query().trim() ? `${filtered().length} / ${lines().length}` : String(lines().length)}
							</span>
						</div>

						<div style={{ display: 'flex', 'align-items': 'center', 'flex-wrap': 'wrap', gap: '8px' }}>
							<label
								class="cbi-checkbox"
								style={{
									'font-size': '12px',
									color: 'var(--bw-gray-700)',
									cursor: 'pointer',
									'user-select': 'none',
									'margin-right': '4px'
								}}
							>
								<input type="checkbox" checked={auto()} onChange={(e) => setAuto(e.currentTarget.checked)} />
								<span>{t('Auto refresh 5s')}</span>
							</label>
							<button type="button" id="scrollUpButton" class="btn" onClick={scrollToHead}>
								{t('Scroll to head')}
							</button>
							<button type="button" id="scrollDownButton" class="btn" onClick={scrollToTail}>
								{t('Scroll to tail')}
							</button>
							<button type="button" class="btn" disabled={filtered().length === 0} onClick={() => void handleCopy()}>
								{copied() ? `${t('Copy')} ✓` : t('Copy')}
							</button>
							<button
								type="button"
								class={'btn' + (log.loading ? ' spinning' : '')}
								disabled={log.loading}
								onClick={() => void refetch()}
							>
								{t('Refresh')}
							</button>
						</div>
					</div>

					<pre ref={box} id="syslog" class="o-log-box" tabIndex={0} style={{ margin: 0 }}>
						<Show
							when={filtered().length > 0}
							fallback={
								<span style={{ color: 'var(--bw-gray-500)', 'font-family': 'var(--font-ui)' }}>
									{t('No entries.')}
								</span>
							}
						>
							{filtered().join('\n')}
						</Show>
					</pre>
				</Show>
			</Show>
		</div>
	);
}
