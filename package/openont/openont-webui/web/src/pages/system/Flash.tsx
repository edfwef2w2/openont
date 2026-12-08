// Port of stock view/system/flash.js: "Flash operations" with Actions
// (backup, reset, restore, sysupgrade) and Configuration (backup file list).
// The /etc/sysupgrade.conf editor and "Force upgrade" are left out: the
// backend has no call for either.
import { Show, createSignal } from 'solid-js';
import { rpc, type UpgradeCheck } from '~/api/openont';
import { sysApi } from '~/api/system';
import { downloadFile } from '~/api/ubus';
import { t } from '~/i18n';
import { Button, CbiMap, CbiTabs, Checkbox } from '~/ui/cbi';
import { confirm, hideModal, showModal } from '~/ui/modal';
import { notifyError } from '~/ui/notify';
import { uploadModal } from './upload';
import { DEFAULT_HOSTS, fmtMiB } from './util';
import { waitForDevice } from './waiting';

const FIRMWARE = '/tmp/firmware.bin';
const RESTORE = '/tmp/backup.tar.gz';

const pad = (n: number) => String(n).padStart(2, '0');

const modalFooterStyle = {
	display: 'flex',
	'justify-content': 'flex-end',
	gap: '8px',
	'margin-top': '20px',
	'padding-top': '14px',
	'border-top': '1px solid var(--bw-gray-200)'
} as const;

const metaBoxStyle = {
	display: 'flex',
	'flex-direction': 'column',
	gap: '6px',
	margin: '12px 0',
	padding: '10px 12px',
	background: 'var(--bw-gray-50)',
	border: '1px solid var(--bw-gray-200)',
	'border-radius': 'var(--radius-sm)',
	'font-size': '12px',
	'font-variant-numeric': 'tabular-nums',
	'line-height': '1.5',
	color: 'var(--bw-gray-700)',
	'word-break': 'break-all'
} as const;

/** Split the combined Restore/Reset LuCI sentence cleanly in EN and ZH. */
function splitTwoSentences(text: string): [string, string] {
	const m = text.match(/^(.+?[.。])\s*(.*)$/);
	return m ? [m[1], m[2]] : [text, ''];
}

export default function Flash() {
	const [busy, setBusy] = createSignal('');

	const guard = async (name: string, fn: () => Promise<void>) => {
		if (busy()) return;
		setBusy(name);
		try {
			await fn();
		} catch (e) {
			hideModal();
			notifyError(e);
		} finally {
			setBusy('');
		}
	};

	const backup = () =>
		guard('backup', async () => {
			const [r, info] = await Promise.all([rpc.sysBackup(), sysApi.sysInfo().catch(() => null)]);
			const d = new Date();
			const name = `backup-${info?.hostname || 'OpenWrt'}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.tar.gz`;
			await downloadFile(r.path, name, 'application/x-targz');
		});

	const reset = () =>
		guard('reset', async () => {
			if (!(await confirm(t('Do you really want to erase all settings?'), { title: t('Reset to defaults'), ok: t('Reset to defaults') })))
				return;
			await rpc.sysReset();
			waitForDevice(
				t('Erasing...'),
				t('The system is erasing the configuration partition now and will reboot itself when finished.'),
				...DEFAULT_HOSTS
			);
		});

	const restore = () =>
		guard('restore', async () => {
			const file = await uploadModal(RESTORE);
			if (!file) return;
			const ok = await new Promise<boolean>((resolve) => {
				let done = false;
				const end = (v: boolean) => {
					if (done) return;
					done = true;
					resolve(v);
					hideModal();
				};
				showModal(
					t('Apply backup?'),
					() => (
						<>
							<p style={{ margin: '0 0 12px', color: 'var(--bw-gray-700)', 'font-size': '13px', 'line-height': '1.55' }}>
								{t('Press "Continue" to restore the backup and reboot, or "Cancel" to abort the operation.')}
							</p>
							<div style={metaBoxStyle}>
								<span>
									{t('Uploaded File')}: {file.name} ({fmtMiB(file.size)})
								</span>
							</div>
							<div style={modalFooterStyle}>
								<button type="button" class="btn" onClick={() => end(false)}>
									{t('Cancel')}
								</button>
								<button type="button" class="btn cbi-button cbi-button-action" onClick={() => end(true)}>
									{t('Continue')}
								</button>
							</div>
						</>
					),
					undefined,
					() => {
						if (!done) {
							done = true;
							resolve(false);
						}
					}
				);
			});
			if (!ok) return;
			await rpc.sysRestore();
			waitForDevice(
				t('Rebooting…'),
				t('The system is rebooting now. If the restored configuration changed the current LAN IP address, you might need to reconnect manually.')
			);
		});

	const flash = () =>
		guard('flash', async () => {
			const file = await uploadModal(FIRMWARE);
			if (!file) return;
			showModal(t('Checking image…'), () => (
				<p class="spinning" style={{ margin: '4px 0 8px', color: 'var(--bw-gray-700)', 'font-size': '13px' }}>
					{t('Verifying the uploaded image file.')}
				</p>
			));
			const c = await rpc.sysUpgradeCheck();
			const keep = await flashConfirm(c);
			if (keep === null) return;
			await rpc.sysUpgradeApply(keep);
			waitForDevice(
				t('Flashing…'),
				t(
					'The system is flashing now.<br /> DO NOT POWER OFF THE DEVICE!<br /> Wait a few minutes before you try to reconnect. It might be necessary to renew the address of your computer to reach the device again, depending on your settings.'
				),
				...(keep ? [] : DEFAULT_HOSTS)
			);
		});

	const fileList = () =>
		guard('list', async () => {
			const r = await sysApi.sysBackupList();
			showModal(t('Backup file list'), () => (
				<>
					<p style={{ margin: '0 0 12px', color: 'var(--bw-gray-500)', 'font-size': '12px', 'line-height': '1.5' }}>
						{t(
							'Below is the determined list of files to backup. It consists of changed configuration files marked by opkg, essential base files and the user defined backup patterns.'
						)}
					</p>
					<pre
						style={{
							margin: '0',
							'max-height': '320px',
							overflow: 'auto',
							padding: '10px 12px',
							background: 'var(--bw-gray-50)',
							border: '1px solid var(--bw-gray-200)',
							'border-radius': 'var(--radius-sm)',
							'font-family': 'var(--font-mono)',
							'font-size': '12px',
							'line-height': '1.6',
							color: 'var(--bw-gray-700)'
						}}
					>
						{r.files.join('\n')}
					</pre>
					<div style={modalFooterStyle}>
						<button type="button" class="btn" onClick={() => hideModal()}>
							{t('Dismiss')}
						</button>
					</div>
				</>
			));
		});

	const restoreResetDesc = () =>
		splitTwoSentences(
			t(
				'To restore configuration files, you can upload a previously generated backup archive here. To reset the firmware to its initial state, click "Reset to defaults" (only possible with squashfs images).'
			)
		);

	return (
		<CbiMap
			title={t('Backup / Flash Firmware')}
			descr={t('Back up or restore the configuration, reset to defaults, or upgrade the firmware.')}
		>
			<CbiTabs
				tabs={[
					{
						name: 'actions',
						title: t('Actions'),
						content: () => (
							<div class="o-action-list">
								<div class="o-action-row">
									<div class="o-action-info">
										<div class="o-action-title">{t('Download backup')}</div>
										<p class="o-action-desc">
											{t('Click "Generate archive" to download a tar archive of the current configuration files.')}
										</p>
									</div>
									<div class="o-action-btns">
										<Button kind="neutral" busy={busy() === 'backup'} disabled={!!busy()} onClick={backup}>
											{t('Generate archive')}
										</Button>
									</div>
								</div>
								<div class="o-action-row">
									<div class="o-action-info">
										<div class="o-action-title">{t('Restore backup')}</div>
										<p class="o-action-desc">{restoreResetDesc()[0]}</p>
									</div>
									<div class="o-action-btns">
										<Button kind="neutral" busy={busy() === 'restore'} disabled={!!busy()} onClick={restore}>
											{t('Upload archive...')}
										</Button>
									</div>
								</div>
								<div class="o-action-row">
									<div class="o-action-info">
										<div class="o-action-title">{t('Reset to defaults')}</div>
										<Show when={restoreResetDesc()[1]}>
											{(desc) => <p class="o-action-desc">{desc()}</p>}
										</Show>
									</div>
									<div class="o-action-btns">
										<Button kind="negative" busy={busy() === 'reset'} disabled={!!busy()} onClick={reset}>
											{t('Reset to defaults')}
										</Button>
									</div>
								</div>
								<div class="o-action-row">
									<div class="o-action-info">
										<div class="o-action-title">{t('Flash new firmware image')}</div>
										<p class="o-action-desc">
											{t('Upload a sysupgrade-compatible image here to replace the running firmware.')}
										</p>
									</div>
									<div class="o-action-btns">
										<Button kind="action" busy={busy() === 'flash'} disabled={!!busy()} onClick={flash}>
											{t('Flash image...')}
										</Button>
									</div>
								</div>
							</div>
						)
					},
					{
						name: 'config',
						title: t('Configuration'),
						content: () => (
							<div class="o-action-list">
								<div class="o-action-row">
									<div class="o-action-info">
										<div class="o-action-title">{t('Show current backup file list')}</div>
										<p class="o-action-desc">
											{t(
												'Below is the determined list of files to backup. It consists of changed configuration files marked by opkg, essential base files and the user defined backup patterns.'
											)}
										</p>
									</div>
									<div class="o-action-btns">
										<Button kind="neutral" busy={busy() === 'list'} disabled={!!busy()} onClick={fileList}>
											{t('Open list...')}
										</Button>
									</div>
								</div>
							</div>
						)
					}
				]}
			/>
		</CbiMap>
	);
}

/** The "Flash image?" modal. Resolves with "keep settings", or null when cancelled. */
function flashConfirm(c: UpgradeCheck): Promise<boolean | null> {
	return new Promise((resolve) => {
		const [keep, setKeep] = createSignal(true);
		let done = false;
		const end = (v: boolean | null) => {
			if (done) return;
			done = true;
			resolve(v);
			if (v === null) hideModal();
		};
		showModal(
			t('Flash image?'),
			() => (
				<>
					<Show when={c.valid}>
						<p
							style={{ margin: '0 0 12px', color: 'var(--bw-gray-700)', 'font-size': '13px', 'line-height': '1.55' }}
							innerHTML={t(
								"The flash image was uploaded. Below is the checksum and file size listed, compare them with the original file to ensure data integrity. <br /> Click 'Continue' below to start the flash procedure."
							)}
						/>
					</Show>
					<div style={metaBoxStyle}>
						<span>{t('Size: %s', fmtMiB(c.size))}</span>
						<span>{t('SHA256: %s', c.sha256)}</span>
					</div>
					<Show when={!c.valid}>
						<div
							class="alert-message danger"
							style={{
								margin: '12px 0',
								padding: '10px 12px',
								background: 'var(--bw-danger-bg)',
								border: '1px solid rgba(225, 29, 72, 0.3)',
								'border-radius': 'var(--radius-sm)',
								color: 'var(--bw-danger)',
								'font-size': '12px',
								'line-height': '1.5'
							}}
						>
							<div>
								{t(
									'The uploaded image file does not contain a supported format. Make sure that you choose the generic image format for your platform.'
								)}
							</div>
							<Show when={c.message}>
								<div style={{ 'margin-top': '10px', 'font-weight': '600' }}>{t('Image check failed:')}</div>
								<pre
									style={{
										margin: '6px 0 0',
										'max-height': '160px',
										overflow: 'auto',
										'font-family': 'var(--font-mono)',
										'font-size': '12px',
										'white-space': 'pre-wrap'
									}}
								>
									{c.message}
								</pre>
							</Show>
						</div>
					</Show>
					<Show when={c.valid}>
						<div style={{ margin: '12px 0 0' }}>
							<Checkbox
								checked={keep()}
								onChange={setKeep}
								label={t('Keep settings and retain the current configuration')}
							/>
						</div>
					</Show>
					<div style={modalFooterStyle}>
						<button type="button" class="btn" onClick={() => end(null)}>
							{t('Cancel')}
						</button>
						<button type="button" class="btn cbi-button cbi-button-action" disabled={!c.valid} onClick={() => end(keep())}>
							{t('Continue')}
						</button>
					</div>
				</>
			),
			undefined,
			() => end(null)
		);
	});
}
