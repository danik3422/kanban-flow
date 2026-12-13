import { useCallback, useState } from 'react'

// Dialogs that are about the open board: they close when another board opens, so none
// stays over a board it was not opened for. The others (import, keyboard shortcuts,
// calendar link) are not tied to one board's content and stay as they are.
const BOARD_DIALOGS = ['menu', 'share', 'filter', 'archive', 'timeReport', 'dependencyMap', 'automation', 'background', 'deleteBoard', 'leaveBoard', 'publicConfirm']

/**
 * Which of the workspace's dialogs are open, by name. More than one can be open at a
 * time (the share dialog opens from the board menu, for one).
 */
const useBoardDialogs = () => {
	const [openNames, setOpenNames] = useState(() => new Set())
	const isOpen = (name) => openNames.has(name)
	const open = useCallback((name) => {
		setOpenNames((current) => (current.has(name) ? current : new Set(current).add(name)))
	}, [])
	const close = useCallback((name) => {
		setOpenNames((current) => {
			if (!current.has(name)) return current
			const next = new Set(current)
			next.delete(name)
			return next
		})
	}, [])
	const closeBoardDialogs = useCallback(() => {
		setOpenNames((current) => (BOARD_DIALOGS.some((name) => current.has(name)) ? new Set([...current].filter((name) => !BOARD_DIALOGS.includes(name))) : current))
	}, [])
	return { isOpen, open, close, closeBoardDialogs }
}

export default useBoardDialogs
