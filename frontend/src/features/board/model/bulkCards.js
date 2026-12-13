// Selecting cards and changing many at once (hooks/useBulkCardActions.js).

/** The ids of the people on a card, whether they arrive as people or as ids. */
export const assigneeIds = (task) => (task.assignees || []).map((person) => String(person?._id || person))

/**
 * The changes to send: [{ task, fields }] for each card fieldsFor(task) changes. Cards it
 * leaves alone (returns null) are skipped, so nothing is sent for them.
 */
export const bulkPatch = (tasks, fieldsFor) => tasks
	.map((task) => ({ task, fields: fieldsFor(task) }))
	.filter(({ fields }) => fields)

/** The selection with one card added or taken out. */
export const toggleSelected = (ids, id) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id])

/** The selected cards still on the board, in board order; ids of cards that are gone drop out. */
export const selectedTasks = (columns, ids) => {
	if (!ids.length) return []
	const wanted = new Set(ids)
	return columns.flatMap((column) => column.tasks.filter((task) => wanted.has(task._id)))
}

/** Everyone on at least one of the cards, for "take someone off". */
export const peopleOnCards = (tasks, people) => {
	const ids = new Set(tasks.flatMap(assigneeIds))
	return people.filter((person) => ids.has(String(person._id)))
}
