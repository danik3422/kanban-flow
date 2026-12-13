import Column from '../models/column.model.js'
import Task from '../models/task.model.js'
import { emitBoardEvent } from '../lib/realtime.js'
import { finishedColumnIdsOf } from './finishedColumns.service.js'
import { boardCard, notifyTaskAssignees, populatedTask } from './taskEvents.service.js'

// Links between cards on one board: a card can wait for others ("blocked by"). Only that
// direction is stored (task.blockedBy); "blocks" is the same link read from the other end.
// A card is blocked while any card it waits for is still open: not ticked done and not in
// the board's last list. Archived and deleted cards no longer block anything.

export const MAX_BLOCKERS = 20

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode })
const idOf = (value) => (value?._id || value).toString()

/** True when a card counts as finished: ticked done, or sitting in the board's last list. */
export const isFinishedCard = (task, finishedColumnIds) => Boolean(task.completed) || finishedColumnIds.has(idOf(task.column))

/**
 * Checks the cards a card is to wait for: on the same board, not itself, not archived,
 * and no circle (A waits for B while B, directly or not, waits for A). Throws a 400.
 * Returns the ids without duplicates.
 */
export const checkBlockers = async (taskId, blockerIds, boardId) => {
	const wanted = [...new Set(blockerIds.map(String))]
	if (wanted.length > MAX_BLOCKERS) throw httpError(400, `A card can wait for up to ${MAX_BLOCKERS} cards`)
	if (wanted.includes(taskId.toString())) throw httpError(400, 'A card cannot wait for itself')
	if (!wanted.length) return []
	const columnIds = await Column.find({ board: boardId }).distinct('_id')
	const found = await Task.find({ _id: { $in: wanted }, column: { $in: columnIds } }).select('_id').lean()
	if (found.length !== wanted.length) throw httpError(400, 'Linked cards must be on the same board')
	// Walk what the new blockers wait for; reaching this card would close a circle.
	const links = await Task.find({ column: { $in: columnIds }, blockedBy: { $exists: true, $ne: [] } }).select('blockedBy').lean()
	const waitsFor = new Map(links.map((link) => [link._id.toString(), link.blockedBy.map(String)]))
	const seen = new Set()
	const queue = [...wanted]
	while (queue.length) {
		const current = queue.shift()
		if (current === taskId.toString()) throw httpError(400, 'These cards would wait for each other')
		if (seen.has(current)) continue
		seen.add(current)
		queue.push(...(waitsFor.get(current) || []))
	}
	return wanted
}

/** Cards that waited for the given ones stop waiting (they were deleted); clients hear about it. */
export const releaseLinksTo = async (taskIds, boardId) => {
	const ids = taskIds.map(String)
	if (!ids.length) return
	const dependents = await Task.find({ blockedBy: { $in: ids } }).setOptions({ withArchived: true }).distinct('_id')
	if (!dependents.length) return
	await Task.updateMany({ _id: { $in: dependents } }, { $pull: { blockedBy: { $in: ids } } })
	for (const dependentId of dependents) {
		const task = await populatedTask(dependentId)
		if (task && !task.archivedAt) emitBoardEvent(boardId.toString(), 'task:updated', boardCard(task))
	}
}

/** The ids of the given cards that still wait for an open card. Works across boards. */
export const blockedTaskIds = async (tasks) => {
	const blockerIds = [...new Set(tasks.flatMap((task) => (task.blockedBy || []).map(String)))]
	if (!blockerIds.length) return new Set()
	const blockers = await Task.find({ _id: { $in: blockerIds } }).select('completed column').lean()
	const columns = await Column.find({ _id: { $in: [...new Set(blockers.map((blocker) => blocker.column.toString()))] } }).select('board').lean()
	const boardIds = [...new Set(columns.map((column) => column.board.toString()))]
	const finishedColumnIds = finishedColumnIdsOf(await Column.find({ board: { $in: boardIds } }).select('_id board position').lean())
	const open = new Set(blockers.filter((blocker) => !isFinishedCard(blocker, finishedColumnIds)).map((blocker) => blocker._id.toString()))
	return new Set(tasks.filter((task) => (task.blockedBy || []).some((id) => open.has(id.toString()))).map((task) => task._id.toString()))
}

/**
 * A card was finished: people on the cards that waited only for it (or for it and other
 * finished cards) hear that they can start.
 */
export const notifyUnblocked = async ({ task, board, actorId }) => {
	const dependents = await Task.find({ blockedBy: task._id }).select('title blockedBy assignees').lean()
	if (!dependents.length) return
	const stillBlocked = await blockedTaskIds(dependents)
	for (const dependent of dependents) {
		if (stillBlocked.has(dependent._id.toString()) || !dependent.assignees?.length) continue
		await notifyTaskAssignees({
			userIds: dependent.assignees,
			task: dependent,
			board,
			actorId,
			type: 'task_unblocked',
			title: 'Ready to start',
			message: `“${dependent.title}” no longer waits for other cards.`,
			details: { comment: task.title },
		})
	}
}

/**
 * Cards moved between lists without a separate save (a drag, "move all cards"): those that
 * landed in the board's last list, from another, may free the cards waiting for them.
 * moves: [{ taskId, from, to }] (list ids).
 */
export const notifyUnblockedByMoves = async ({ board, moves, actorId }) => {
	if (!moves.length) return
	const finishedColumnIds = finishedColumnIdsOf(await Column.find({ board: board._id }).select('_id board position').lean())
	const finishedIds = moves
		.filter(({ from, to }) => finishedColumnIds.has(String(to)) && !finishedColumnIds.has(String(from)))
		.map(({ taskId }) => taskId)
	if (!finishedIds.length) return
	const tasks = await Task.find({ _id: { $in: finishedIds }, completed: { $ne: true } }).select('title').lean()
	for (const task of tasks) await notifyUnblocked({ task, board, actorId })
}
