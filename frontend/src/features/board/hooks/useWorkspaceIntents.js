import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * What another page or a link asked the board page to do on arrival, done once and then
 * cleared from the address: open "New board" or "Import" (router state from another page),
 * or open a card from the bell (router state) or an email link (?task=). The card opens as
 * soon as the board's cards are there.
 */
const useWorkspaceIntents = ({ columns, openTaskId, openCreateBoard, openImport, openTask }) => {
	const location = useLocation()
	const navigate = useNavigate()

	useEffect(() => {
		if (location.state?.importBoard) {
			queueMicrotask(() => {
				openImport()
				navigate(location.pathname, { replace: true, state: null })
			})
			return
		}
		if (!location.state?.createBoard) return
		queueMicrotask(() => {
			openCreateBoard()
			navigate(location.pathname, { replace: true, state: null })
		})
	}, [location.state, location.pathname, navigate, openImport, openCreateBoard])

	useEffect(() => {
		const targetTaskId = location.state?.notificationTaskId || new URLSearchParams(location.search).get('task')
		// Another card can already be open: search (Ctrl/⌘+K) jumps from one card to the next.
		if (!targetTaskId || openTaskId === targetTaskId || !columns.length) return
		const task = columns.flatMap((column) => column.tasks || []).find((item) => item._id === targetTaskId)
		if (!task) return
		queueMicrotask(() => {
			openTask(task)
			navigate(location.pathname, { replace: true, state: null })
		})
	}, [columns, location.pathname, location.search, location.state, navigate, openTask, openTaskId])
}

export default useWorkspaceIntents
