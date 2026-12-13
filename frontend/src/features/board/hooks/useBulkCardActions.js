import { toast } from 'sonner'
import { useI18n } from '../../../i18n'
import { errorText } from '../../../i18n/translate'
import { axiosInstance } from '../../../lib/axios'
import { addTask, removeTask, replaceTask } from '../model/boardColumns'
import { moveCardInColumns } from '../model/cardOrdering'
import { assigneeIds, bulkPatch } from '../model/bulkCards'

/**
 * Changes to many cards at once, from the board's selection or the table: complete or reopen,
 * move, set a due date, add or take off a person, archive.
 *
 * Each card goes to the server on its own, through the same route as a single change,
 * so list limits, rules, notifications and history work exactly as they do for one
 * card. The change shows at once; cards the server refuses are put back, and one
 * message says how many went through and why the rest did not. onArchived(ids) hears
 * which cards left the board.
 */
const useBulkCardActions = ({ columns, setColumns, people, reloadColumns, onArchived }) => {
	const { t } = useI18n()
	const personOf = (id) => people.find((person) => String(person._id) === String(id)) || { _id: id }
	const columnTitle = (columnId) => columns.find((column) => column._id === columnId)?.title || ''

	// What the board shows right away for a change: people as people, a completion time.
	const localFields = (fields) => ({
		...fields,
		...(fields.assignees && { assignees: fields.assignees.map(personOf) }),
		...('completed' in fields && { completedAt: fields.completed ? new Date().toISOString() : null }),
	})

	/** Sends one request per card in order; returns the cards that failed and the first reason. */
	const sendEach = async (tasks, request) => {
		const failed = []
		let reason = null
		for (const task of tasks) {
			try {
				await request(task)
			} catch (error) {
				failed.push(task)
				reason ||= error
			}
		}
		return { failed, reason }
	}

	const report = ({ total, failed, reason, success, undo }) => {
		if (!failed.length) {
			toast.success(success, undo && { action: { label: t('archive.undo'), onClick: undo } })
			return
		}
		const done = total - failed.length
		toast.error(t('bulk.partial', { done, total }), { description: errorText(reason, 'card.saveError') })
	}

	/** Cards whose fields change the same way: completed, due date, people. */
	const patchEach = async (tasks, fieldsFor, success) => {
		const changes = bulkPatch(tasks, fieldsFor)
		if (!changes.length) return
		setColumns((current) => changes.reduce((next, { task, fields }) => replaceTask(next, { ...task, ...localFields(fields) }), current))
		const { failed, reason } = await sendEach(changes, async ({ task, fields }) => {
			const { data } = await axiosInstance.patch(`/board/tasks/${task._id}`, fields, { offline: { response: { ...task, ...localFields(fields), pending: true } } })
			// Completing a repeating card brings the next one of the series.
			const { nextInSeries, ...saved } = data || {}
			setColumns((current) => {
				const updated = saved._id ? replaceTask(current, saved) : current
				return nextInSeries ? addTask(updated, nextInSeries) : updated
			})
		})
		// Put back only what each refused change touched.
		setColumns((current) => failed.reduce((next, { task, fields }) => replaceTask(next, { _id: task._id, ...Object.fromEntries(Object.keys(localFields(fields)).map((key) => [key, task[key]])) }), current))
		report({ total: changes.length, failed, reason, success: success(changes.length - failed.length) })
	}

	const complete = (tasks) => patchEach(tasks, (task) => (task.completed ? null : { completed: true }), (count) => t('bulk.completed', { count }))
	const reopen = (tasks) => patchEach(tasks, (task) => (task.completed ? { completed: false } : null), (count) => t('bulk.reopened', { count }))

	// No date also ends a repeating card's series, as it does on one card.
	const setDue = (tasks, dueDate) => patchEach(tasks, (task) => ({ dueDate, ...(!dueDate && task.repeat ? { repeat: null } : {}) }), (count) => t('bulk.updated', { count }))

	const assign = (tasks, userId) => patchEach(
		tasks,
		(task) => (assigneeIds(task).includes(String(userId)) ? null : { assignees: [...assigneeIds(task), String(userId)] }),
		(count) => t('bulk.assigned', { count, name: personOf(userId).name || personOf(userId).email || '' }),
	)

	const unassign = (tasks, userId) => patchEach(
		tasks,
		(task) => (assigneeIds(task).includes(String(userId)) ? { assignees: assigneeIds(task).filter((id) => id !== String(userId)) } : null),
		(count) => t('bulk.unassigned', { count, name: personOf(userId).name || personOf(userId).email || '' }),
	)

	const move = async (tasks, columnId) => {
		const moving = tasks.filter((task) => String(task.column) !== columnId)
		if (!moving.length) return
		setColumns((current) => moving.reduce((next, task) => moveCardInColumns(next, task._id, columnId, Number.MAX_SAFE_INTEGER), current))
		const { failed, reason } = await sendEach(moving, (task) => axiosInstance.patch(`/board/tasks/${task._id}`, { column: columnId }, { offline: { response: {} } }))
		// A list that fills up refuses the rest: the board is read again to show where they are.
		if (failed.length) reloadColumns()
		report({ total: moving.length, failed, reason, success: t('bulk.moved', { count: moving.length, list: columnTitle(columnId) }) })
	}

	const archive = async (tasks) => {
		if (!tasks.length) return
		const archived = []
		const { failed, reason } = await sendEach(tasks, async (task) => {
			await axiosInstance.post(`/board/tasks/${task._id}/archive`, null, { offline: { response: {} } })
			archived.push(task._id)
		})
		setColumns((current) => archived.reduce((next, taskId) => removeTask(next, taskId), current))
		onArchived?.(archived)
		// The message can bring them all back, like archiving one card.
		report({ total: tasks.length, failed, reason, success: t('table.archived', { count: archived.length }), undo: () => restore(archived) })
	}

	/** Brings archived cards back to the board (their lists and places as before). */
	const restore = async (taskIds) => {
		if (!taskIds.length) return
		const { failed, reason } = await sendEach(taskIds, (taskId) => axiosInstance.post(`/board/tasks/${taskId}/restore`))
		reloadColumns()
		report({ total: taskIds.length, failed, reason, success: t('bulk.restored', { count: taskIds.length - failed.length }) })
	}

	return { complete, reopen, setDue, assign, unassign, move, archive, restore }
}

export default useBulkCardActions
