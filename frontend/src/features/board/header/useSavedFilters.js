import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useI18n } from '../../../i18n'
import { errorText } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { normalizeFilter } from '../model/cardFilter'

/**
 * My saved card filters on a board (kept on the server, so every device has them).
 * Loaded when `active` turns on (the filter panel opens) and kept for the visit.
 */
const useSavedFilters = (boardId, { active }) => {
	const { t } = useI18n()
	const [state, setState] = useState({ boardId: null, items: [] })
	const items = state.boardId === boardId ? state.items : []

	useEffect(() => {
		if (!active || !boardId || state.boardId === boardId) return undefined
		let current = true
		axiosInstance.get(`/board/boards/${boardId}/saved-filters`)
			.then(({ data }) => {
				if (current) setState({ boardId, items: data.map((saved) => ({ ...saved, filter: normalizeFilter(saved.filter) })) })
			})
			// Saved filters are an extra: the filter itself works without them.
			.catch(() => {})
		return () => {
			current = false
		}
	}, [active, boardId, state.boardId])

	const save = useCallback(async (name, filter) => {
		try {
			const { data } = await axiosInstance.post(`/board/boards/${boardId}/saved-filters`, { name, filter: normalizeFilter(filter) })
			const saved = { ...data, filter: normalizeFilter(data.filter) }
			setState((previous) => {
				const list = previous.boardId === boardId ? previous.items : []
				const exists = list.some((item) => item._id === saved._id)
				return { boardId, items: exists ? list.map((item) => (item._id === saved._id ? saved : item)) : [...list, saved] }
			})
			toast.success(t('boardHeader.savedFilters.saved', { name: saved.name }))
			return true
		} catch (error) {
			toast.error(errorText(error, 'boardHeader.savedFilters.saveError'))
			return false
		}
	}, [boardId, t])

	const remove = useCallback(async (saved) => {
		setState((previous) => ({ ...previous, items: previous.items.filter((item) => item._id !== saved._id) }))
		try {
			await axiosInstance.delete(`/board/boards/${boardId}/saved-filters/${saved._id}`)
		} catch (error) {
			setState((previous) => (previous.boardId === boardId ? { ...previous, items: [...previous.items, saved] } : previous))
			toast.error(errorText(error, 'boardHeader.savedFilters.deleteError'))
		}
	}, [boardId])

	return { items, save, remove }
}

export default useSavedFilters
