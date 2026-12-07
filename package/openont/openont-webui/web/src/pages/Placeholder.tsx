// Shown for every route whose page is not ported yet: the LuCI map frame
// with the page title, so the shell, menu and tabs can be checked.
import { t } from '~/i18n';
import { CbiMap } from '~/ui/cbi';

export default function Placeholder(props: { title: string; view?: string }) {
	return (
		<CbiMap title={t(props.title)} descr={t('This page has not been ported yet.')}>
			{null}
		</CbiMap>
	);
}
