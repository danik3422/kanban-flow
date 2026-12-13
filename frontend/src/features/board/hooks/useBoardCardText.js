import { useEffect, useState } from 'react'
import { axiosInstance } from '../../../lib/axios'
import { isDevAuthBypass } from '../../../lib/devMode'

/**
 * The text of the open board's card descriptions, by card id, for searching the board by
 * words. The board loads without descriptions, so this is asked for only while a search
 * is typed, and again when cards change during it (`version`). Saved on the device like
 * other answers. Until it arrives (and in dev mode) searches use what the cards carry.
 */
const useBoardCardText = (boardId, active, version) => {
	const [state, setState] = useState({ boardId, texts: null })
	if (state.boardId !== boardId) setState({ boardId, texts: null })

	useEffect(() => {
		if (!boardId || !active || isDevAuthBypass) return undefined
		let isCurrent = true
		axiosInstance.get(`/board/boards/${boardId}/card-text`)
			.then(({ data }) => {
				if (isCurrent) setState({ boardId, texts: data })
			})
			.catch(() => {})
		return () => {
			isCurrent = false
		}
	}, [boardId, active, version])

	return state.boardId === boardId ? state.texts : null
}

export default useBoardCardText
