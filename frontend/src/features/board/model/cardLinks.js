// Links between cards as the board shows them. A card lists the cards it waits for
// (blockedBy); the cards it blocks are the ones that list it. It is blocked while any card
// it waits for is still open: not ticked done and not in the board's last list (as on the
// server, a board needs two lists for the last one to mean "done"). A linked card that is
// no longer on the board (archived or deleted) does not block.

const idOf = (value) => String(value?._id || value || '')

/** Every card on the board by id, with its list and whether it is finished. */
export const cardIndex = (columns) => {
	const lastColumn = columns.length >= 2
		? columns.reduce((last, column) => (!last || (column.position ?? 0) >= (last.position ?? 0) ? column : last), null)
		: null
	const index = new Map()
	for (const column of columns) {
		for (const task of column.tasks || []) {
			index.set(idOf(task), { task, column, finished: Boolean(task.completed) || column._id === lastColumn?._id })
		}
	}
	return index
}

/** The cards this one waits for that are still on the board, in the order they were linked. */
export const blockersOf = (task, index) => (task.blockedBy || []).map((id) => index.get(idOf(id))).filter(Boolean)

/** True while a card waits for at least one open card. */
export const isCardBlocked = (task, index) => blockersOf(task, index).some((entry) => !entry.finished)

/** The cards that wait for this one. */
export const dependentsOf = (taskId, index) => [...index.values()].filter((entry) => (entry.task.blockedBy || []).some((id) => idOf(id) === idOf(taskId)))

/**
 * Could `waiting` start waiting for `blocker`? Not itself, not twice, and not when
 * `blocker` already waits (directly or not) for `waiting`, which would close a circle.
 */
export const canWaitFor = (waiting, blocker, index) => {
	const from = idOf(waiting)
	const to = idOf(blocker)
	if (!from || !to || from === to) return false
	if ((index.get(from)?.task.blockedBy || []).some((id) => idOf(id) === to)) return false
	const seen = new Set()
	const queue = [to]
	while (queue.length) {
		const current = queue.shift()
		if (current === from) return false
		if (seen.has(current)) continue
		seen.add(current)
		queue.push(...(index.get(current)?.task.blockedBy || []).map(idOf))
	}
	return true
}
