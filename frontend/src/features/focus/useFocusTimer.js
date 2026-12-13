import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '../../i18n/translate'
import { axiosInstance } from '../../lib/axios'

/**
 * The one running timer, as on a card: starting another card's timer stops this one.
 * `elapsed` ticks every second while something runs.
 */
const useFocusTimer = ({ running, onChange }) => {
	// A start or stop here shows at once; the server's next answer replaces it.
	const serverKey = running ? `${running.taskId}@${running.startedAt}` : 'none'
	const [local, setLocal] = useState(null)
	const current = local && local.basedOn === serverKey ? local.value : (running || null)
	const setCurrent = (value) => setLocal({ basedOn: serverKey, value })
	const [now, setNow] = useState(() => Date.now())
	const [busy, setBusy] = useState(false)

	useEffect(() => {
		if (!current) return undefined
		const timer = window.setInterval(() => setNow(Date.now()), 1000)
		return () => window.clearInterval(timer)
	}, [current])

	const isRunning = (taskId) => Boolean(current) && String(current.taskId) === String(taskId)
	const elapsed = current ? Math.max(0, (now - new Date(current.startedAt).getTime()) / 1000) : 0

	const toggle = async (taskId) => {
		if (busy) return
		setBusy(true)
		const stopping = isRunning(taskId)
		try {
			if (stopping) {
				await axiosInstance.post(`/board/tasks/${taskId}/timer/stop`)
				setCurrent(null)
			} else {
				const { data } = await axiosInstance.post(`/board/tasks/${taskId}/timer/start`)
				setCurrent({ taskId, startedAt: data?.entry?.startedAt || new Date().toISOString() })
				setNow(Date.now())
			}
			onChange?.()
		} catch (error) {
			toast.error(errorText(error, stopping ? 'focus.timerStopError' : 'focus.timerStartError'))
		} finally {
			setBusy(false)
		}
	}

	return { isRunning, elapsed, toggle, busy, now }
}

export default useFocusTimer
