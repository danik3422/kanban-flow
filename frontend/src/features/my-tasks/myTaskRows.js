// The rows of My tasks: each card I am on, and each checklist item given to me (on my
// cards or on others) as a row of its own, with its own due date and tick.

/** A checklist item as a My tasks row; `taskId` and `itemId` lead back to it. */
const itemRow = (task, item) => ({
	...task,
	kind: 'item',
	_id: `${task._id}:${item._id}`,
	taskId: task._id,
	itemId: item._id,
	title: item.text,
	parentTitle: task.title,
	dueDate: item.dueDate || null,
	completed: Boolean(item.completed),
	// Done when ticked, or when its whole card is finished.
	isDone: Boolean(item.completed) || Boolean(task.isDone),
	priority: 'none',
	labels: [],
	checklist: [],
	// The card's people are not the item's.
	assignees: [],
	isBlocked: false,
})

export const myTaskRows = (tasks) => tasks.flatMap((task) => [
	// Older servers do not say; then the card is mine (it was listed for that reason).
	...(task.assigned === false ? [] : [{ ...task, kind: 'card' }]),
	...(task.myItems || []).map((item) => itemRow(task, item)),
])

/** The same list with one item of a card changed (for changes shown before the server answers). */
export const withItem = (tasks, taskId, itemId, fields) => tasks.map((task) => (task._id === taskId
	? { ...task, myItems: (task.myItems || []).map((item) => (item._id === itemId ? { ...item, ...fields } : item)) }
	: task))
