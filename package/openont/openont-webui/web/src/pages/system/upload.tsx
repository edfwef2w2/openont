// LuCI ui.uploadFile(): "Uploading file…" modal with a file picker, progress
// bar and Cancel / Upload. Resolves with the uploaded File, or null when
// cancelled. The modal is closed when it resolves.
import { Show, createSignal } from 'solid-js';
import { uploadFile } from '~/api/ubus';
import { t } from '~/i18n';
import { errText } from '~/lib/errors';
import { hideModal, showModal } from '~/ui/modal';
import { fmtMiB } from './util';

export function uploadModal(path: string): Promise<File | null> {
	return new Promise((resolve) => {
		const [file, setFile] = createSignal<File | null>(null);
		const [pct, setPct] = createSignal<number | null>(null);
		const [err, setErr] = createSignal('');
		let settled = false;
		const finish = (v: File | null) => {
			if (settled) return;
			settled = true;
			resolve(v);
			hideModal();
		};
		const start = async () => {
			const f = file();
			if (!f || pct() !== null) return;
			setErr('');
			setPct(0);
			try {
				await uploadFile(path, f, (d, n) => setPct(n ? Math.floor((d / n) * 100) : 100));
				finish(f);
			} catch (e) {
				setPct(null);
				setErr(errText(e));
			}
		};
		const inputId = 'upload-' + Date.now();

		showModal(
			t('Uploading file…'),
			() => (
				<>
					<p style={{ margin: '0 0 12px', color: 'var(--bw-gray-500)', 'font-size': '13px', 'line-height': '1.5' }}>
						{t('Please select the file to upload.')}
					</p>
					<div
						style={{
							display: 'flex',
							'align-items': 'center',
							gap: '12px',
							padding: '10px 12px',
							background: 'var(--bw-gray-50)',
							border: '1px solid var(--bw-gray-200)',
							'border-radius': 'var(--radius-sm)'
						}}
					>
						<input
							type="file"
							id={inputId}
							disabled={pct() !== null}
							style={{ display: 'none' }}
							onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
						/>
						<label
							class="btn"
							for={inputId}
							style={pct() !== null ? { 'pointer-events': 'none', opacity: '0.6' } : undefined}
						>
							{t('Choose file...')}
						</label>
						<div
							style={{
								flex: '1',
								'min-width': '0',
								overflow: 'hidden',
								'text-overflow': 'ellipsis',
								'white-space': 'nowrap',
								'font-size': '12.5px',
								color: file() ? 'var(--bw-gray-700)' : 'var(--bw-gray-500)',
								'font-family': file() ? 'var(--font-mono)' : 'inherit'
							}}
						>
							<Show when={file()} fallback={<span>{t('No file selected.')}</span>}>
								{(f) => (
									<span title={`${f().name} (${fmtMiB(f().size)})`}>
										{f().name} ({fmtMiB(f().size)})
									</span>
								)}
							</Show>
						</div>
					</div>
					<Show when={pct() !== null}>
						<div style={{ 'margin-top': '12px' }}>
							<div
								style={{
									display: 'flex',
									'justify-content': 'flex-end',
									'margin-bottom': '6px',
									'font-family': 'var(--font-mono)',
									'font-variant-numeric': 'tabular-nums',
									'font-size': '12px',
									color: 'var(--bw-gray-500)'
								}}
							>
								{pct()}%
							</div>
							<div
								title={pct() + '%'}
								style={{
									height: '6px',
									width: '100%',
									background: 'var(--bw-gray-200)',
									'border-radius': '999px',
									overflow: 'hidden'
								}}
							>
								<div
									style={{
										width: pct() + '%',
										height: '100%',
										background: 'var(--bw-blue-500)',
										transition: 'width 0.15s ease'
									}}
								/>
							</div>
						</div>
					</Show>
					<Show when={err()}>
						<div
							class="alert-message danger"
							style={{
								margin: '12px 0 0',
								padding: '10px 12px',
								background: 'var(--bw-danger-bg)',
								border: '1px solid rgba(225, 29, 72, 0.3)',
								'border-radius': 'var(--radius-sm)',
								color: 'var(--bw-danger)',
								'font-size': '12.5px',
								'line-height': '1.5'
							}}
						>
							{err()}
						</div>
					</Show>
					<div
						style={{
							display: 'flex',
							'justify-content': 'flex-end',
							gap: '8px',
							'margin-top': '18px',
							'padding-top': '14px',
							'border-top': '1px solid var(--bw-gray-200)'
						}}
					>
						<button type="button" class="btn" disabled={pct() !== null} onClick={() => finish(null)}>
							{t('Cancel')}
						</button>
						<button
							type="button"
							class={'btn cbi-button cbi-button-action' + (pct() !== null ? ' spinning' : '')}
							disabled={!file() || pct() !== null}
							onClick={start}
						>
							{t('Upload file...')}
						</button>
					</div>
				</>
			),
			undefined,
			() => {
				if (!settled) {
					settled = true;
					resolve(null);
				}
			}
		);
	});
}
