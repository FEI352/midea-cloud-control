# Fork Customizations (`FEI352/midea-cloud-control`)

Upstream: `https://github.com/auYeCoding/midea-cloud-control`

All upstream Electron main/preload/cloud/renderer logic is kept intact so `git merge upstream/main` stays conflict-free.

## Added Web Edition & PWA Layer
- `src/web/electron-shim.ts`: Node.js runtime shim for `app.getPath('userData')`, AES-256-GCM `safeStorage` (0600 `secret.key`), and in-process `ipcMain.handle` registry.
- `src/web/server.ts`: Zero-dependency Node 22 HTTP server exposing `/healthz`, `/api/rpc`, debounced state replication hook (`MIDEA_SYNC_CMD`), and static PWA frontend.
- `src/web/web-api-bootstrap.ts` & `src/web/web-entry.tsx`: Browser `window.api` RPC bridge with automatic `cf-auth` 401 session reload and Service Worker registration.
- `src/web/index.html`, `src/web/public/{manifest.webmanifest,sw.js,icon-*.png,apple-touch-icon.png}`: Responsive mobile/desktop PWA shell using upstream `resources/icon.png`.
- `vite.web.config.ts` & `scripts/build-web-server.mjs`: Builds static frontend into `dist-web/public/` and single-file backend `dist-web/server.mjs` (`npm run build:web`).

## Minimal Upstream Touch
- `src/renderer/src/app/title-bar/window-control-buttons.tsx`: Returns `null` when `window.__MIDEA_WEB_RUNTIME__` is present so desktop window controls stay hidden in browser mode.
- `src/renderer/src/app/title-bar/title-bar.tsx`: Uses `/favicon.svg?v=a34` (A3-4 dual-layer frosted ice-glaze white tile with luminous azure-to-cobalt official Midea mark) in Web mode instead of the desktop carrot icon.
- `src/renderer/src/lib/theme/theme-provider.tsx`, `src/web/index.html`, `src/web/public/manifest.webmanifest`, `src/renderer/src/locales/zh-CN/common.json`: Renamed PWA/UI title to `Midea` and added dual-scheme + live runtime `<meta name="theme-color">` (`#0a0a0a` dark / `#ffffff` light) & dark-first manifest `theme_color`/`background_color` + `display_override` so desktop/mobile PWA titlebars seamlessly match dark mode without white flash.
- `package.json` & `.gitignore`: Added `build:web` script and ignored `dist-web/`.
