import Task from '../models/task.model.js'
import { lockColumns } from './columnLock.service.js'
import { columnCardLimitMessage, MAX_TASKS_PER_COLUMN } from './limits.service.js'

// Where cards sit in a list. Every change that puts a card into a list or takes one out
// goes through here, inside a transaction: the list is locked first, so two requests at
// once never count the same positions (see columnLock.service.js).

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode })

/**
 * Makes room for one card in a list and returns its position: `position` (clamped), or
 * the end when it is null. Shifts the cards from there down. Refuses a full list.
 */
export const openSlot = async (columnId, position, session) => {
	await lockColumns([columnId], session)
	const count = await Task.countDocuments({ column: columnId }).session(session)
	if (count >= MAX_TASKS_PER_COLUMN) throw fail(400, columnCardLimitMessage)
	const slot = position === null || position === undefined ? count : Math.min(Math.max(0, position), count)
	if (slot < count) {
		await Task.updateMany({ column: columnId, archivedAt: null, position: { $gte: slot } }, { $inc: { position: 1 } }, { session })
	}
	return slot
}

/** Closes the gap a card left at `position` (the card itself has already left). */
export const closeSlot = async (columnId, position, session) => {
	await lockColumns([columnId], session)
	await Task.updateMany({ column: columnId, archivedAt: null, position: { $gt: position } }, { $inc: { position: -1 } }, { session })
}

/** The card as it is inside the transaction, archived or not; 404 when it is gone. */
export const freshCard = async (taskId, session, fields = 'column position archivedAt') => {
	const task = await Task.findById(taskId).setOptions({ withArchived: true }).select(fields).session(session).lean()
	if (!task) throw fail(404, 'Task not found')
	return task
}
