// The logged-in page frame, reproducing luci-theme-openont header.ut /
// footer.ut and the DOM that menu-openont.js + script.js built:
//
//   <header [bw-user-nav-anim]>
//     <a class="brand">OpenONT</a>
//     <ul class="nav bw-menu-ready" id="topmenu">
//       <li class="dropdown [open]"><a class="menu" href="#" aria-expanded>
//           <span class="bw-nav-lbl">Status</span></a>
//         <ul class="dropdown-menu"><li [class="active"]><a href>Overview</a></li>…</ul></li>
//       …
//       <li><a href><span class="bw-nav-lbl">Logout</span></a><ul class="dropdown-menu"></ul></li>
//     </ul>
//     <div class="bw-theme-switch" id="bw-theme-switch"><button class="bw-theme-toggle" …></div>
//     <div id="indicators" class="pull-right">…</div>
//   </header>
//   <div id="maincontent" class="container">
//     notifications, <div id="tabmenu"><ul class="tabs">…</ul></div>, <div id="view">page</div>
//   </div>
//   <footer>…</footer>
//
// Links are hash routes (#/admin/...), so the theme's `header a[href*=...]`
// icon rules still match.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, type JSX } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { rpc } from '~/api/openont';
import { t } from '~/i18n';
import { HOME, childrenOf, firstLeaf, menu, resolve, type MenuNode } from '~/menu';
import { hideModal } from '~/ui/modal';
import { NotificationHost, clearNotifications } from '~/ui/notify';
import { signOut } from './auth';
import { layoutMode } from './layout';
import { dark, applyTheme } from './theme';

const href = (path: string) => '#' + path;

/** Path segments of the current route, e.g. ['admin','status','overview']. */
export function useSegments() {
	const loc = useLocation();
	return createMemo(() => loc.pathname.split('/').filter(Boolean));
}

function startsWith(path: string[], segs: string[]) {
	return path.length >= segs.length && segs.every((s, i) => path[i] === s);
}

function TopMenu(props: { path: string[]; onUserToggle: () => void }) {
	// Category whose accordion is open; follows the route (LuCI rebuilt the
	// menu on every page load) until the user toggles a category.
	const [open, setOpen] = createSignal<string | null>(null);
	createEffect(on(() => [props.path[1], layoutMode()] as const, ([cat, mode]) => setOpen(mode === 'narrow' ? null : (cat ?? null))));

	const toggle = (ev: MouseEvent, name: string) => {
		ev.preventDefault();
		ev.stopPropagation();
		props.onUserToggle();
		setOpen((cur) => (cur === name ? null : name));
	};

	const logout = (ev: MouseEvent) => {
		ev.preventDefault();
		void signOut();
	};

	return (
		<ul class="nav bw-menu-ready" id="topmenu">
			<For each={childrenOf(menu)}>
				{(cat) => {
					const base = `/${menu.name}/${cat.name}`;
					const kids = childrenOf(cat);
					if (!kids.length) {
						const isActive = () => !cat.action && startsWith(props.path, [menu.name, cat.name]);
						return (
							<li class={isActive() ? 'active' : undefined}>
								<a href={href(base)} onClick={cat.action === 'logout' ? logout : undefined}>
									<span class="bw-nav-lbl">{t(cat.title)}</span>
								</a>
								<ul class="dropdown-menu" />
							</li>
						);
					}
					const isOpen = () => open() === cat.name;
					return (
						<li class={isOpen() ? 'dropdown open' : 'dropdown'}>
							<a class="menu" href="#" aria-expanded={isOpen() ? 'true' : 'false'} onClick={(ev) => toggle(ev, cat.name)}>
								<span class="bw-nav-lbl">{t(cat.title)}</span>
							</a>
							<ul class="dropdown-menu">
								<For each={kids}>
									{(page) => (
										<li class={startsWith(props.path, [menu.name, cat.name, page.name]) ? 'active' : undefined}>
											<a
												href={href(firstLeaf(page, `${base}/${page.name}`))}
												onClick={() => layoutMode() === 'narrow' && setOpen(null)}
											>
												{t(page.title)}
											</a>
										</li>
									)}
								</For>
							</ul>
						</li>
					);
				}}
			</For>
		</ul>
	);
}

function ThemeSwitch() {
	return (
		<div class="bw-theme-switch" id="bw-theme-switch">
			<button
				type="button"
				class="bw-theme-toggle"
				id="bw-theme-toggle"
				aria-pressed={dark() ? 'true' : 'false'}
				title={t('Toggle light / dark mode')}
				onClick={() => applyTheme(!dark())}
			>
				<span class="bw-theme-toggle-icon bw-icon-sun" aria-hidden="true" />
				<span class="bw-theme-toggle-icon bw-icon-moon" aria-hidden="true" />
				{/* Label names the current mode. */}
				<span class="bw-theme-toggle-text">{dark() ? t('Dark mode') : t('Light mode')}</span>
			</button>
		</div>
	);
}

/** LuCI #tabmenu: children of the 3rd-level node (DNS, System Log), recursing into the active tab. */
function TabMenu(props: { path: string[] }) {
	const levels = createMemo(() => {
		const out: Array<{ base: string; items: MenuNode[]; active: string | undefined }> = [];
		if (props.path.length < 3) return out;
		// resolve() omits the root: ['admin','status','logs'] -> [status, logs].
		const nodes = resolve(props.path.slice(0, 3));
		let node: MenuNode | undefined = nodes.length === 2 ? nodes[1] : undefined;
		let base = '/' + props.path.slice(0, 3).join('/');
		let level = 0;
		while (node) {
			const items = childrenOf(node);
			if (!items.length) break;
			const active = props.path[3 + level];
			out.push({ base, items, active });
			node = items.find((c) => c.name === active);
			base += '/' + active;
			level++;
		}
		return out;
	});
	// AGENTS.md §3.1: tabbed routes get their page title (= menu label) from the shell.
	const title = createMemo(() => {
		if (props.path.length < 3) return undefined;
		const nodes = resolve(props.path.slice(0, 3));
		return nodes.length === 2 ? nodes[1].title : undefined;
	});

	return (
		<div id="tabmenu" style={levels().length ? undefined : { display: 'none' }}>
			<Show when={levels().length > 0 && title()}>
				{(tt) => <h2 class="o-page-title">{t(tt())}</h2>}
			</Show>
			<For each={levels()}>
				{(lv) => (
					<ul class="tabs">
						<For each={lv.items}>
							{(c) => (
								<li class={`tabmenu-item-${c.name}${lv.active === c.name ? ' active' : ''}`}>
									<a href={href(`${lv.base}/${c.name}`)}>{t(c.title)}</a>
								</li>
							)}
						</For>
					</ul>
				)}
			</For>
		</div>
	);
}

function Footer() {
	const [rel, setRel] = createSignal<{ distribution?: string; version?: string; revision?: string }>({});
	onMount(() => {
		rpc
			.pageSystem()
			.then((r) => setRel(r.info?.release ?? {}))
			.catch(() => undefined);
	});
	return (
		<footer>
			<span>
				Powered by{' '}
				<a href="https://github.com/edfwef2w2/openont" target="_blank" rel="noreferrer">
					{rel().distribution || 'OpenONT'} {rel().version ?? ''}
					<Show when={rel().revision}> ({rel().revision})</Show>
				</a>
			</span>
			<ul class="breadcrumb pull-right" id="modemenu" style={{ display: 'none' }} />
		</footer>
	);
}

export function Shell(props: { children?: JSX.Element }) {
	const path = useSegments();
	let header!: HTMLElement;
	let animTimer: number | undefined;

	// script.js enableUserNavAnim(): accordion transitions only while the user
	// is toggling, so route changes don't animate the sidebar.
	const userToggle = () => {
		header.classList.add('bw-user-nav-anim');
		window.clearTimeout(animTimer);
		animTimer = window.setTimeout(() => header.classList.remove('bw-user-nav-anim'), 750);
	};
	onCleanup(() => window.clearTimeout(animTimer));

	// A LuCI page load dropped notifications and modals and started at the top.
	createEffect(
		on(
			() => path().join('/'),
			() => {
				clearNotifications();
				hideModal();
				window.scrollTo(0, 0);
			},
			{ defer: true }
		)
	);

	return (
		<>
			<header ref={header}>
				<a class="brand" href={href(HOME)}>
					OpenONT
				</a>
				<TopMenu path={path()} onUserToggle={userToggle} />
				<ThemeSwitch />
			</header>
			<div id="maincontent" class="container">
				<NotificationHost />
				<TabMenu path={path()} />
				<div id="view">{props.children}</div>
			</div>
			<Footer />
		</>
	);
}
