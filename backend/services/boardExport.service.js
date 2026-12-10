import Column from '../models/column.model.js'
import Task from '../models/task.model.js'
import TaskActivity from '../models/taskActivity.model.js'

// A board as a file: what the board export and the "all my data" download both write.

export const EXPORT_FORMAT = 'kanbanhub-board'

const withArchived = { withArchived: true }

export const dateOnly = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null)

/** Everything on a board, archived lists and cards included, in reading order. */
export const collectBoard = async (board) => {
	const columns = await Column.find({ board: board._id }).setOptions(withArchived).sort({ archivedAt: 1, position: 1 }).lean()
	const tasks = await Task.find({ column: { $in: columns.map((column) => column._id) } })
		.setOptions(withArchived)
		.populate('assignees', 'name email')
		.sort({ position: 1 })
		.lean()
	const comments = await TaskActivity.find({ task: { $in: tasks.map((task) => task._id) }, type: 'comment' })
		.populate('user', 'name email')
		.sort({ createdAt: 1 })
		.lean()
	const commentsOf = Map.groupBy(comments, (comment) => comment.task.toString())
	const tasksOf = Map.groupBy(tasks, (task) => task.column.toString())
	return columns.map((column) => ({
		column,
		tasks: (tasksOf.get(column._id.toString()) || []).map((task) => ({ task, comments: commentsOf.get(task._id.toString()) || [] })),
	}))
}

const personName = (person) => person?.name || person?.email || ''

/**
 * The JSON a board export holds, which the import reads back.
 * withImages also lists uploaded pictures by address; the import leaves them out,
 * because a picture belongs to the card it was uploaded to.
 */
export const boardFile = (board, content, { withImages = false } = {}) => ({
	format: EXPORT_FORMAT,
	version: 1,
	exportedAt: new Date().toISOString(),
	name: board.name,
	description: board.description || '',
	labels: (board.labels || []).map(({ name, color }) => ({ name, color })),
	cardTemplates: (board.cardTemplates || []).map(({ name, title, description, labels, checklist, priority, estimateMinutes }) => ({
		name,
		title,
		description: description || '',
		labels: labels || [],
		checklist: (checklist || []).map(({ text }) => ({ text })),
		priority: priority || 'none',
		estimateMinutes: estimateMinutes || 0,
	})),
	columns: content.map(({ column, tasks }) => ({
		title: column.title,
		color: column.color || null,
		wipLimit: column.wipLimit || null,
		archived: Boolean(column.archivedAt),
		cards: tasks.map(({ task, comments }) => ({
			ref: task._id.toString(),
			title: task.title,
			description: task.description || '',
			dueDate: dateOnly(task.dueDate),
			startDate: dateOnly(task.startDate),
			priority: task.priority || 'none',
			labels: task.labels || [],
			checklist: (task.checklist || []).map(({ text, completed, dueDate }) => ({ text, completed: Boolean(completed), dueDate: dateOnly(dueDate) })),
			blockedBy: (task.blockedBy || []).map(String),
			completed: Boolean(task.completed),
			archived: Boolean(task.archivedAt && !task.archivedWithColumn),
			estimateMinutes: task.estimateMinutes || 0,
			repeat: task.repeat?.frequency ? { frequency: task.repeat.frequency, interval: task.repeat.interval || 1, ...(task.repeat.days?.length && { days: task.repeat.days }), until: task.repeat.until || null } : null,
			members: (task.assignees || []).map(personName),
			attachments: (task.attachments || []).filter((item) => item.kind === 'link').map(({ url, name }) => ({ url, name })),
			...(withImages && { images: (task.attachments || []).filter((item) => item.kind === 'image').map(({ url, name }) => ({ url, name })) }),
			comments: comments.map((comment) => ({ text: comment.message, author: personName(comment.user), date: comment.createdAt })),
		})),
	})),
})
