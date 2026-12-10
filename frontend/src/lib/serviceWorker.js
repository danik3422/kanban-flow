import { create } from 'zustand'

// The service worker (built from src/sw/serviceWorker.js) keeps the app itself on the
// device: the page, scripts, styles, fonts and pictures open even without a connection.
// Production only, so it never serves stale files while developing.
//
// A new release installs a new worker, which takes over straight away (skipWaiting); a
// page opened before that still runs the old scripts, so it is told an update is ready
// and offers to reload (features/whats-new/UpdateNotice.jsx). Pages left open for a long
// time look for a new release now and then, and when they come back into view.

const CHECK_EVERY_MS = 30 * 60 * 1000
const CHECK_ON_RETURN_AFTER_MS = 5 * 60 * 1000

export const useAppUpdate = create(() => ({ ready: false }))

export const registerServiceWorker = () => {
	if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
	// The first worker taking over a fresh page is not an update.
	const hadWorker = Boolean(navigator.serviceWorker.controller)
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		if (hadWorker) useAppUpdate.setState({ ready: true })
	})
	window.addEventListener('load', () => {
		navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
			let lastCheck = Date.now()
			const check = () => {
				if (document.visibilityState !== 'visible' || !navigator.onLine) return
				lastCheck = Date.now()
				registration.update().catch(() => {})
			}
			window.setInterval(check, CHECK_EVERY_MS)
			document.addEventListener('visibilitychange', () => {
				if (Date.now() - lastCheck >= CHECK_ON_RETURN_AFTER_MS) check()
			})
		}).catch(() => {})
	})
}
