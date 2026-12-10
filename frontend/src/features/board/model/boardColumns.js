import { sortTasks } from './taskSorting.js'

// Pure transitions of the board's column state, shared by local edits and
// realtime events so both paths update the board the same way.

const sortColumnTasks = (column, tasks) => sortTasks(tasks, column.sortBy || 'custom')

// Replace an edited task in place; only a column change moves it to the end of the target column.
export const applyTaskUpdate = (columns, updatedTask, targetColumnId) => {
	const isInTarget = columns.some(
		(column) =>
			column._id === targetColumnId &&
			column.tasks.some((task) => task._id === updatedTask._id),
	)
	return columns.map((column) => {
		if (isInTarget) {
			return column._id === targetColumnId
				? {
						...column,
						tasks: column.tasks.map((task) =>
							task._id === updatedTask._id ? updatedTask : task,
						),
					}
				: column
		}
		const tasks = column.tasks.filter((task) => task._id !== updatedTask._id)
		return column._id === targetColumnId
			? { ...column, tasks: [...tasks, updatedTask] }
			: { ...column, tasks }
	})
}

export const addTask = (columns, task) =>
	columns.map((column) =>
		column._id === task.column
			? {
					...column,
					tasks: sortColumnTasks(
						column,
						column.tasks.some((item) => item._id === task._id) ? column.tasks : [...column.tasks, task],
					),
				}
			: column,
	)

// Updates may leave out what only the card face needs (comment count, running
// timers): keep what the board already knows unless the update brings it.
export const replaceTask = (columns, task) => {
	const previous = columns.flatMap((column) => column.tasks).find((item) => item._id === task._id)
	const merged = previous ? { ...previous, ...task } : task
	return columns.map((column) => {
		const hasTask = column.tasks.some((item) => item._id === task._id)
		// Lists the card neither left nor joined stay the same objects, so they do not re-render.
		if (!hasTask && column._id !== merged.column) return column
		const withoutTask = hasTask ? column.tasks.filter((item) => item._id !== task._id) : column.tasks
		return column._id === merged.column
			? { ...column, tasks: sortColumnTasks(column, [...withoutTask, merged]) }
			: { ...column, tasks: withoutTask }
	})
}

export const setTaskCommentCount = (columns, taskId, commentCount) =>
	columns.map((column) => (column.tasks.some((task) => task._id === taskId)
		? { ...column, tasks: column.tasks.map((task) => (task._id === taskId ? { ...task, commentCount } : task)) }
		: column))

export const removeTask = (columns, taskId) =>
	columns.map((column) => ({
		...column,
		tasks: column.tasks.filter((task) => task._id !== taskId),
	}))

export const setColumnTasks = (columns, columnId, tasks) =>
	columns.map((column) =>
		column._id === columnId ? { ...column, tasks: sortColumnTasks(column, tasks) } : column,
	)

export const mergeColumn = (columns, updatedColumn) =>
	columns.map((column) =>
		column._id === updatedColumn._id ? { ...column, ...updatedColumn } : column,
	)

export const applyColumnSort = (columns, updatedColumn) => {
	const sortType = updatedColumn.sortBy || 'custom'
	return columns.map((column) =>
		column._id === updatedColumn._id
			? { ...column, ...updatedColumn, tasks: sortTasks(column.tasks, sortType) }
			: column,
	)
}

export const addColumn = (columns, createdColumn) =>
	columns.some((column) => column._id === createdColumn._id)
		? columns
		: [...columns, { ...createdColumn, tasks: [] }].sort((a, b) => a.position - b.position)

export const removeColumn = (columns, columnId) =>
	columns.filter((column) => column._id !== columnId)

// The server sends the new column order without tasks; keep the tasks already loaded.
export const applyColumnOrder = (columns, reorderedColumns) =>
	reorderedColumns.map((column) => ({
		...column,
		tasks: columns.find((item) => item._id === column._id)?.tasks || [],
	}))

/**
 * Puts the lists back in the order they had before a move the server refused, keeping
 * what each list holds now (cards a teammate added meanwhile stay); lists that appeared
 * meanwhile go last.
 */
export const restoreColumnOrder = (columns, previousColumns) => {
	const place = new Map(previousColumns.map((column, index) => [column._id, index]))
	return [...columns].sort((a, b) => (place.get(a._id) ?? Infinity) - (place.get(b._id) ?? Infinity))
}

/**
 * A list's new order from the server, as card ids. The cards come from what the board
 * already holds (a card moved in from another list leaves that one); returns null when an
 * id is unknown here, so the caller reloads the board instead of guessing.
 */
export const applyTaskOrder = (columns, columnId, taskIds) => {
	const byId = new Map(columns.flatMap((column) => column.tasks).map((task) => [task._id, task]))
	if (taskIds.some((id) => !byId.has(id))) return null
	const moving = new Set(taskIds)
	return columns.map((column) => {
		if (column._id === columnId) {
			return { ...column, tasks: taskIds.map((id, position) => ({ ...byId.get(id), column: columnId, position })) }
		}
		return column.tasks.some((task) => moving.has(task._id))
			? { ...column, tasks: column.tasks.filter((task) => !moving.has(task._id)) }
			: column
	})
}
