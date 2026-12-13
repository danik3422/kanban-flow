import { useState } from 'react'
import { selectedTasks, toggleSelected } from '../model/bulkCards'

/**
 * Which cards on the open board are selected for changing at once. Ctrl/⌘ or Shift and a
 * click, X on the focused card, or "Select cards" in the board menu start it; while
 * selecting, a plain click or Enter on a card selects it instead of opening it.
 *
 * Only cards still on the board count (tasks); forget(ids) takes archived ones out for
 * good. A new board starts with nothing selected.
 *
 * Returns { tasks, ids, selecting, toggle, forget, start, clear }: tasks are the selected
 * cards in board order; selecting is true while cards are picked or "Select cards" is on.
 */
const useCardSelection = (boardId, columns) => {
	const [ids, setIds] = useState([])
	const [mode, setMode] = useState(false)
	const [forBoard, setForBoard] = useState(boardId)
	if (forBoard !== boardId) {
		setForBoard(boardId)
		setIds([])
		setMode(false)
	}
	const tasks = selectedTasks(columns, ids)
	return {
		tasks,
		ids,
		selecting: mode || tasks.length > 0,
		toggle: (id) => setIds((current) => toggleSelected(current, id)),
		forget: (gone) => setIds((current) => current.filter((id) => !gone.includes(id))),
		start: () => setMode(true),
		clear: () => {
			setIds([])
			setMode(false)
		},
	}
}

export default useCardSelection
