import { defineConfig, loadEnv } from 'vite';
import solid from 'vite-plugin-solid';
import { fileURLToPath, URL } from 'node:url';
import { ubusMock } from './mock/ubus-mock';

// `npm run dev` proxies /ubus to a real device (OPENONT_TARGET, default
// http://192.168.1.1). `npm run dev:mock` answers /ubus from local fixtures
// so the UI can be developed without a device.
//
// The build is the whole of /www on the device (see the package Makefile).
// Styling is the old luci-theme-openont stylesheet (src/theme/legacy), so the
// pages render the same LuCI/cbi DOM that theme was written for.
export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'OPENONT_');
	const target = env.OPENONT_TARGET || 'http://192.168.1.1';
	const mock = mode === 'mock';

	return {
		base: '/',
		plugins: [solid(), mock ? ubusMock() : null],
		resolve: {
			alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) }
		},
		server: {
			port: 5173,
			proxy: mock ? undefined : { '/ubus': { target, changeOrigin: true } }
		},
		build: {
			outDir: '../files/www',
			emptyOutDir: true,
			assetsDir: 'assets',
			target: 'es2020',
			cssCodeSplit: false,
			modulePreload: { polyfill: false },
			reportCompressedSize: false
		}
	};
});
