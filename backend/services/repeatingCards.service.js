import mongoose from 'mongoose'

import { emitBoardEvent } from '../lib/realtime.js'
import Column from '../models/column.model.js'
import Notification from '../models/notification.model.js'
import Task from '../models/task.model.js'
import TaskActivity from '../models/taskActivity.model.js'
import TimeEntry from '../models/timeEntry.model.js'
import { copyChecklist } from './checklist.service.js'
import { lockColumns } from './columnLock.service.js'
import { finishedColumnIdsOf } from './finishedColumns.service.js'
import { exceedsBoardCardLimit, MAX_TASKS_PER_COLUMN } from './limits.service.js'
import { nextDueKey, todayKeyIn } from './recurrence.service.js'
import { boardCard, populatedTask, recordTaskActivity } from './taskEvents.service.js'

// The life of a repeating card: completing it brings the next one of the series,
// un-completing it right away takes that one back.

const dayKey = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null)
const DAY = 24 * 60 * 60 * 1000

/**
 * Creates the next card of the series: same content with the checklist unticked (its items
 * keep their people, their dates move by the same step as the card), due on
 * the next date, in the same list (or the board's first list when this one sits in the
 * last, "done" list). The rule moves to the new card. Returns it, or null when the series ended.
 */
export const startNextInSeries = async (task, boardId, user) => {
	const dueKey = dayKey(task.dueDate)
	const nextKey = nextDueKey(task.repeat, dueKey, todayKeyIn(user.timezone))
	if (!nextKey) {
		await Task.updateOne({ _id: task._id }, { $set: { repeat: null } })
		task.repeat = null
		return null
	}
	const columns = await Column.find({ board: boardId }).sort({ position: 1 }).select('_id board position title').lean()
	const currentId = (task.column?._id || task.column).toString()
	const column = finishedColumnIdsOf(columns).has(currentId) ? columns[0] : columns.find((item) => item._id.toString() === currentId) || columns[0]
	const shift = dueKey ? Date.parse(`${nextKey}T00:00:00Z`) - Date.parse(`${dueKey}T00:00:00Z`) : 0
	if (await exceedsBoardCardLimit(boardId)) return null
	const repeat = task.repeat
	let next = null
	// One transaction claims the series (only while it still has a rule and no next card, so a
	// double "complete" creates one card) and takes the next slot in the locked list.
	// A list deleted meanwhile (404 from the lock) leaves the series where it is.
	try {
		await mongoose.connection.transaction(async (session) => {
			next = null
			await lockColumns([column._id], session)
			const claimed = await Task.updateOne({ _id: task._id, repeatedTo: null, repeat: { $ne: null } }, { $set: { repeat: null } }, { session })
			if (!claimed.modifiedCount) return
			const count = await Task.countDocuments({ column: column._id }).session(session)
			// A full list keeps the rule on this card instead of overfilling.
			if (count >= MAX_TASKS_PER_COLUMN) {
				await Task.updateOne({ _id: task._id }, { $set: { repeat } }, { session })
				return
			}
			;[next] = await Task.create([{
				column: column._id,
				position: count,
				title: task.title,
				description: task.description,
				labels: task.labels,
				// The checklist starts over: unticked, same people, dates moved along with the card.
				checklist: copyChecklist(task.checklist, { ticks: false, shiftDays: Math.round(shift / DAY) }),
				assignees: task.assignees,
				watchers: task.watchers,
				priority: task.priority,
				estimateMinutes: task.estimateMinutes,
				// A cover from the card's own attachments stays with that card.
				cover: task.cover && !/^attachment-/.test(task.cover.id || '') ? task.cover : null,
				dueDate: new Date(`${nextKey}T00:00:00Z`),
				startDate: task.startDate && dueKey ? new Date(new Date(task.startDate).getTime() + Math.round(shift / DAY) * DAY) : null,
				repeat,
			}], { session })
			await Task.updateOne({ _id: task._id }, { $set: { repeatedTo: next._id } }, { session })
		})
	} catch (error) {
		if (error.statusCode !== 404) throw error
		return null
	}
	if (!next) return null
	task.repeat = null
	task.repeatedTo = next._id
	await recordTaskActivity({ taskId: next._id, boardId, userId: user._id, type: 'created', message: `repeated from “${task.title}”`, toColumn: column.title })
	const created = await populatedTask(next._id)
	emitBoardEvent(boardId.toString(), 'task:created', boardCard(created))
	return created
}

/**
 * Un-completing a card takes back the card its completion created, as long as nobody has
 * worked on that one yet (no comments, no time, not completed); the rule comes back too.
 */
export const takeBackNextInSeries = async (task, boardId) => {
	let removed = null
	// One transaction with the list locked: the next card goes only while it is still
	// untouched, and its neighbours close the gap exactly once.
	await mongoose.connection.transaction(async (session) => {
		removed = null
		const next = await Task.findById(task.repeatedTo).setOptions({ withArchived: true }).session(session)
		const untouched = next && !next.completed && !next.trackedSeconds
			&& !(await TaskActivity.exists({ task: next._id, type: 'comment' }).session(session))
			&& !(await TimeEntry.exists({ task: next._id }).session(session))
		if (untouched) {
			await lockColumns([next.column], session)
			const { deletedCount } = await Task.deleteOne({ _id: next._id, completed: false, trackedSeconds: next.trackedSeconds || 0 }, { session })
			if (deletedCount) {
				if (!next.archivedAt) {
					await Task.updateMany({ column: next.column, position: { $gt: next.position }, archivedAt: null }, { $inc: { position: -1 } }, { session })
				}
				await TaskActivity.deleteMany({ task: next._id }, { session })
				await Notification.deleteMany({ task: next._id }, { session })
				await Task.updateOne({ _id: task._id }, { $set: { repeatedTo: null, repeat: next.repeat } }, { session })
				removed = next
				return
			}
		}
		await Task.updateOne({ _id: task._id }, { $set: { repeatedTo: null } }, { session })
	})
	task.repeatedTo = null
	if (!removed) return
	task.repeat = removed.repeat
	emitBoardEvent(boardId.toString(), 'task:deleted', { taskId: removed._id.toString() })
}
