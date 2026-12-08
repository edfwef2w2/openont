// Port of stock view/system/password.js ("Router Password"). SSH access
// (view/system/dropbear.js) is left out: the backend has no dropbear calls.
import { Show, createSignal } from 'solid-js';
import { rpc } from '~/api/openont';
import { t } from '~/i18n';
import { CbiMap, CbiSection, CbiValue, PageActions, TextInput } from '~/ui/cbi';
import { addNotification } from '~/ui/notify';

const STRONG = /^(?=.{8,})(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*\W).*$/;
const MEDIUM = /^(?=.{7,})(((?=.*[A-Z])(?=.*[a-z]))|((?=.*[A-Z])(?=.*[0-9]))|((?=.*[a-z])(?=.*[0-9]))).*$/;

function strengthInfo(v: string): { level: 1 | 2 | 3; label: string; color: string } {
	if (STRONG.test(v)) return { level: 3, label: t('Strong'), color: 'var(--bw-success)' };
	if (MEDIUM.test(v)) return { level: 2, label: t('Medium'), color: 'var(--bw-warn)' };
	return { level: 1, label: t('Weak'), color: 'var(--bw-danger)' };
}

function StrengthMeter(props: { value: string }) {
	const info = () => strengthInfo(props.value);
	return (
		<span style={{ display: 'inline-flex', 'align-items': 'center', gap: '8px' }}>
			<span style={{ display: 'inline-flex', gap: '3px', width: '66px' }} aria-hidden="true">
				{[1, 2, 3].map((step) => (
					<span
						style={{
							flex: '1',
							height: '4px',
							'border-radius': '2px',
							background: info().level >= step ? info().color : 'var(--bw-gray-200)',
							transition: 'background 0.15s ease'
						}}
					/>
				))}
			</span>
			<span>
				{t('Password strength')}: <strong style={{ color: info().color, 'font-weight': '600' }}>{info().label}</strong>
			</span>
		</span>
	);
}

export default function Admin() {
	const [pw1, setPw1] = createSignal('');
	const [pw2, setPw2] = createSignal('');

	const mismatch = () => (pw2() !== '' && pw1() !== pw2() ? t('Given password confirmation did not match, password not changed!') : null);

	const save = async () => {
		if (pw1() === '' && pw2() === '') return;
		if (pw1() !== pw2()) {
			addNotification(null, <p>{t('Given password confirmation did not match, password not changed!')}</p>, 'danger');
			return;
		}
		try {
			await rpc.sysPassword(pw1());
			addNotification(null, <p>{t('The system password has been successfully changed.')}</p>, 'info');
		} catch {
			addNotification(null, <p>{t('Failed to change the system password.')}</p>, 'danger');
		}
		setPw1('');
		setPw2('');
	};

	return (
		<CbiMap title={t('Administration')} descr={t('Changes the administrator password for accessing the device')}>
			<CbiSection title={t('Router Password')}>
				<CbiValue
					label={t('Password')}
					for="widget.cbid.json.password.pw1"
					description={
						<Show when={pw1()}>
							<StrengthMeter value={pw1()} />
						</Show>
					}
				>
					<TextInput id="widget.cbid.json.password.pw1" type="password" value={pw1()} onInput={setPw1} />
				</CbiValue>
				<CbiValue
					label={t('Confirmation')}
					for="widget.cbid.json.password.pw2"
					description={
						<Show when={mismatch()}>
							{(msg) => <span style={{ color: 'var(--bw-danger)' }}>{msg()}</span>}
						</Show>
					}
					last
				>
					<TextInput
						id="widget.cbid.json.password.pw2"
						type="password"
						value={pw2()}
						onInput={setPw2}
						invalid={mismatch()}
					/>
				</CbiValue>
			</CbiSection>
			<PageActions onSave={save} disabled={pw1() === '' && pw2() === ''} />
		</CbiMap>
	);
}
