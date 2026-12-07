// App root: session gate, LuCI-style body classes and the route table built
// from menu.ts.
//
//   auth 'checking' -> nothing (the stored session is being verified)
//   auth 'out'      -> Login (blank page, like sysauth.ut)
//   auth 'in'       -> Shell + routes
//
// <body> gets what header.ut put there: `lang_<lang>`, `logged-in` or
// `node-main-login`, and data-page = path segments joined by '-'
// (e.g. admin-status-overview), which cascade.css keys some rules on.
import { Match, Switch, createEffect, onMount, type Component } from 'solid-js';
import { HashRouter, Navigate, useLocation, type RouteDefinition, type RouteSectionProps } from '@solidjs/router';
import { lang, t } from '~/i18n';
import { HOME, childrenOf, firstLeaf, menu, resolve, type MenuNode } from '~/menu';
import Login from '~/pages/Login';
import Placeholder from '~/pages/Placeholder';
import { auth, signOut } from '~/shell/auth';
import { Shell } from '~/shell/Shell';
import { ModalHost } from '~/ui/modal';

const home = () => <Navigate href={HOME} />;

function Logout() {
	onMount(() => void signOut());
	return null;
}

/** Every menu node becomes a route: leaves render their page, parents redirect to their first leaf. */
function routesFor(node: MenuNode, path: string): RouteDefinition[] {
	const out: RouteDefinition[] = [];
	for (const c of childrenOf(node)) {
		const p = `${path}/${c.name}`;
		if (c.action === 'logout') {
			out.push({ path: p, component: Logout });
		} else if (childrenOf(c).length) {
			const target = firstLeaf(c, p);
			out.push({ path: p, component: () => <Navigate href={target} /> });
			out.push(...routesFor(c, p));
		} else {
			const Page = c.component;
			const title = c.title;
			const view = c.view;
			out.push({
				path: p,
				component: (Page ?? (() => <Placeholder title={title} view={view} />)) as Component<RouteSectionProps>
			});
		}
	}
	return out;
}

const routes: RouteDefinition[] = [
	{ path: '/', component: home },
	{ path: `/${menu.name}`, component: home },
	...routesFor(menu, `/${menu.name}`),
	{ path: '*', component: home }
];

const segsOf = (path: string) => path.split('/').filter(Boolean);

/** Body classes and document title, as header.ut rendered them. */
function useBodyState(path: () => string) {
	createEffect(() => {
		const b = document.body;
		const l = lang();
		b.classList.toggle('lang_zh_Hans', l === 'zh-CN');
		b.classList.toggle('lang_en', l === 'en');
		document.documentElement.lang = l;
		const inSession = auth() === 'in';
		b.classList.toggle('logged-in', inSession);
		b.classList.toggle('node-main-login', !inSession);
		const segs = segsOf(path());
		b.setAttribute('data-page', segs.join('-'));
		const node = resolve(segs).at(-1);
		document.title = node ? `OpenONT | ${t(node.title)}` : 'OpenONT';
	});
}

function Root(props: RouteSectionProps) {
	const loc = useLocation();
	useBodyState(() => loc.pathname);
	return <Shell>{props.children}</Shell>;
}

function LoggedOut() {
	// Outside the router: the hash (where the user was going) is kept, so
	// after signing in they land on that page.
	useBodyState(() => location.hash.replace(/^#/, '').split('?')[0] || HOME);
	return <Login />;
}

export function App() {
	return (
		<>
			<Switch>
				<Match when={auth() === 'in'}>
					<HashRouter root={Root}>{routes}</HashRouter>
				</Match>
				<Match when={auth() === 'out'}>
					<LoggedOut />
				</Match>
			</Switch>
			<ModalHost />
		</>
	);
}
