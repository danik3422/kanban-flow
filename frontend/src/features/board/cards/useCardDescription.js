import { useEffect, useState } from 'react'
import { cacheKey, peekCache, writeCache } from '../../../lib/apiCache'
import { axiosInstance } from '../../../lib/axios'
import { useConnection } from '../../../lib/connection'
import { isDevAuthBypass } from '../../../lib/devMode'
import { isTempId } from '../../../lib/outbox'

const cardPath = (taskId) => `/board/tasks/${taskId}`

/** A card the server does not know (made offline, or the sample board) keeps its text on the board. */
export const isLocalCard = (task) => isDevAuthBypass || isTempId(task._id)

const startFor = (task) => {
	if (isLocalCard(task)) return { value: task.description || '', status: 'ready' }
	// Opened before on this device: shown at once, but not editable until the fresh copy
	// answers (a teammate may have changed it meanwhile), or the connection turns out gone.
	const cached = peekCache(cardPath(task._id))
	if (typeof cached?.description === 'string') return { value: cached.description, status: 'stale' }
	// A board saved on the device before descriptions moved out of it still has them.
	if (typeof task.description === 'string') return { value: task.description, status: 'stale' }
	return { value: '', status: 'loading' }
}

/**
 * The open card's description. The board carries cards without it, so the card loads its
 * own when it opens, again when the card changes (someone else may have edited it), and
 * when the connection comes back. Answers, and texts saved here, are kept on the device,
 * so a card opened before also opens (and edits) offline.
 *
 * Returns { value, status, set }: status is 'loading', 'stale' (a saved copy, refreshing),
 * 'ready', 'offline' (never opened here and no connection) or 'error'; `set` keeps a text
 * just saved.
 */
const useCardDescription = (task) => {
	const taskId = task._id
	const [state, setState] = useState(() => ({ forId: taskId, ...startFor(task) }))
	if (state.forId !== taskId) setState({ forId: taskId, ...startFor(task) })

	const local = isLocalCard(task)
	const version = task.updatedAt
	const online = useConnection((connection) => connection.deviceOnline && connection.apiReachable)
	useEffect(() => {
		if (local) return undefined
		let isCurrent = true
		axiosInstance.get(cardPath(taskId))
			.then(({ data }) => {
				if (isCurrent) setState({ forId: taskId, value: data.description || '', status: 'ready' })
			})
			.catch((error) => {
				if (!isCurrent) return
				setState((current) => {
					if (current.forId !== taskId) return current
					// Without a connection the saved copy is the best there is: it can be edited, and the edit waits to be sent.
					if (current.status === 'stale') return { ...current, status: 'ready' }
					if (current.status !== 'loading') return current
					return { ...current, status: error?.isOffline ? 'offline' : 'error' }
				})
			})
		return () => {
			isCurrent = false
		}
	}, [taskId, version, local, online])

	const set = (value) => {
		setState({ forId: taskId, value, status: 'ready' })
		// Kept with the card's saved copy, so reopening it (even offline) shows what was saved.
		if (!local) writeCache(cacheKey(cardPath(taskId)), { ...(peekCache(cardPath(taskId)) || {}), _id: taskId, description: value })
	}
	return { value: state.value, status: state.status, set }
}

export default useCardDescription
