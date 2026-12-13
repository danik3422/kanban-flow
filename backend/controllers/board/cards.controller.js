import mongoose from 'mongoose'

import { emitBoardEvent } from '../../lib/realtime.js'
import Column from '../../models/column.model.js'
import Notification from '../../models/notification.model.js'
import Task from '../../models/task.model.js'
import TaskActivity from '../../models/taskActivity.model.js'
import TimeEntry from '../../models/timeEntry.model.js'
import { ensureBoardAccess, getCardAccess, validateBoardAssignees } from '../../services/boardAccess.service.js'
import { recordBoardActivity } from '../../services/boardActivity.service.js'
import { normalizeBackground } from '../../services/boardBackgrounds.service.js'
import { normalizeRepeat, todayKeyIn } from '../../services/recurrence.service.js'
import { startNextInSeries, takeBackNextInSeries } from '../../services/repeatingCards.service.js'
import { runCardAutomations } from '../../services/automation.service.js'
import { boardCardLimitMessage, columnCardLimitMessage, exceedsBoardCardLimit, MAX_TASKS_PER_COLUMN } from '../../services/limits.service.js'
import { cardFiles, releaseCardFiles } from '../../services/cardFiles.service.js'
import { closeSlot, freshCard, openSlot } from '../../services/cardPlacement.service.js'
import { lockColumns } from '../../services/columnLock.service.js'
import { checkBlockers, isFinishedCard, notifyUnblocked, notifyUnblockedByMoves, releaseLinksTo } from '../../services/cardLinks.service.js'
import { checklistAssigneeIds, copyChecklist, mergeChecklist, newlyAssignedItems, notifyItemAssignees } from '../../services/checklist.service.js'
import { finishedColumnIdsOf } from '../../services/finishedColumns.service.js'
import { boardCard, describeTaskContent, emitTask, emitTaskOrder, notifyListWatchers, notifyTaskAssignees, populatedTask, recordTaskActivity } from '../../services/taskEvents.service.js'

// Cards: create, change, move, delete, copy and watch.

/** One card in full, with its description: what an open card shows. */
export const getTask = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		return res.status(200).json(await populatedTask(access.task._id))
	} catch (error) {
		console.error('Task fetch failed:', error)
		return res.status(500).json({ message: 'Could not load this card' })
	}
}

export const getColumnTasks = async (req, res) => {
	try {
		const columnId = req.params.id
		if (!mongoose.Types.ObjectId.isValid(columnId)) {
			return res.status(400).json({ message: 'Invalid column ID' })
		}

		const column = await Column.findById(columnId)
		if (!column) {
			return res.status(404).json({ message: 'Column not found' })
		}

		const { board, allowed } = await ensureBoardAccess(
			req.user._id,
			column.board,
		)
		if (!board) {
			return res.status(404).json({ message: 'Board not found' })
		}
		if (!allowed) {
			return res.status(403).json({ message: 'Access denied' })
		}

		const tasks = await Task.find({ column: columnId })
			.populate('assignees', 'name email avatar')
			.sort({ position: 1, createdAt: 1 })
			.lean()

		return res.status(200).json(tasks)
	} catch (error) {
		console.error('Error fetching column tasks:', error)
		return res.status(500).json({ message: 'Internal server error' })
	}
}

export const reorderTasks = async (req, res) => {
	let session
	try {
		const { columns } = req.body
		if (!Array.isArray(columns) || columns.length === 0) {
			return res.status(400).json({ message: 'Task order is required' })
		}
		if (columns.some((item) => !item || !Array.isArray(item.taskIds))) {
			return res.status(400).json({ message: 'Task order must contain task arrays' })
		}

		const board = req.board
		const { allowed } = await ensureBoardAccess(req.user._id, board)
		if (!allowed) return res.status(403).json({ message: 'Access denied' })

		const columnIds = columns.map((item) => item?.columnId)
		const taskIds = columns.flatMap((item) => item.taskIds || [])
		const columnBefore = new Map()
		session = await mongoose.startSession()
		await session.withTransaction(async () => {
			if (columnIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
				const error = new Error('Invalid column ID')
				error.statusCode = 400
				throw error
			}
			const boardColumns = await Column.find({ board: board._id, _id: { $in: columnIds } }).session(session)
			if (boardColumns.length !== columns.length) {
				const error = new Error('Invalid board column')
				error.statusCode = 400
				throw error
			}
			if (taskIds.some((id) => !mongoose.Types.ObjectId.isValid(id)) || new Set(taskIds).size !== taskIds.length) {
				const error = new Error('Invalid task order')
				error.statusCode = 400
				throw error
			}
			// Locked, so a card created or moved into these lists meanwhile makes the order
			// below not match (400, the web app reloads) instead of sharing a position.
			await lockColumns(columnIds, session)
			const tasks = await Task.find({ column: { $in: columnIds } }).select('_id column position').session(session)
			const positionBefore = new Map()
			for (const task of tasks) {
				columnBefore.set(task._id.toString(), task.column.toString())
				positionBefore.set(task._id.toString(), task.position)
			}
			const orderedIds = new Set(taskIds)
			if (tasks.length !== taskIds.length || !tasks.every((task) => orderedIds.has(task._id.toString()))) {
				const error = new Error('Task order does not match the board')
				error.statusCode = 400
				throw error
			}

			// Only cards whose list or place changed are written.
			const operations = []
			for (const column of columns) {
				column.taskIds.forEach((taskId, position) => {
					if (columnBefore.get(taskId.toString()) === column.columnId.toString() && positionBefore.get(taskId.toString()) === position) return
					operations.push({
						updateOne: {
							filter: { _id: taskId },
							update: { $set: { column: column.columnId, position } },
						},
					})
				})
			}
			if (operations.length) await Task.bulkWrite(operations, { session })
			await Column.updateMany(
				{ board: board._id, _id: { $in: columnIds } },
				{ $set: { sortBy: 'custom' } },
				{ session },
			)
		})
		await session.endSession()

		for (const columnId of columnIds) {
			await emitTaskOrder(board._id, columnId)
			emitBoardEvent(board._id.toString(), 'column:sort-updated', {
				_id: columnId,
				sortBy: 'custom',
			})
		}
		res.status(200).json({ message: 'Task order updated' })
		const moves = columns.flatMap((column) => column.taskIds
			.filter((taskId) => columnBefore.has(taskId.toString()) && columnBefore.get(taskId.toString()) !== column.columnId.toString())
			.map((taskId) => ({ taskId, from: columnBefore.get(taskId.toString()), to: column.columnId })))
		// Cards dragged into another list may set off the board's rules, and free cards waiting for them.
		await runCardAutomations(moves.map(({ taskId, to }) => ({ boardId: board._id, taskId, events: [{ type: 'moved', column: to }], actor: req.user })))
		await notifyUnblockedByMoves({ board, moves, actorId: req.user._id })
		return undefined
	} catch (error) {
		if (session) await session.endSession().catch(() => {})
		if (res.headersSent) return console.error('Error after reordering tasks:', error)
		console.error('Error reordering tasks:', error)
		return res.status(error.statusCode || 500).json({
			message: error.statusCode ? error.message : 'Could not reorder tasks',
		})
	}
}

export const createTask = async (req, res) => {
	try {
		const columnId = req.column._id
		const {
			title,
			description,
			assignees = [],
			labels = [],
			checklist = [],
			dueDate = null,
			priority = 'none',
			estimateMinutes = 0,
			clientId,
		} = req.body

		const column = await Column.findById(columnId)
		if (!column) {
			return res.status(404).json({ message: 'Column not found' })
		}

		const { board, allowed } = await ensureBoardAccess(
			req.user._id,
			column.board,
		)
		if (!board) {
			return res.status(404).json({ message: 'Board not found' })
		}
		if (!allowed) {
			return res.status(403).json({ message: 'Access denied' })
		}
		if (!await validateBoardAssignees(board, assignees)) {
			return res.status(400).json({ message: 'All assignees must be active board members' })
		}

		if (!title || title.trim() === '') {
			return res.status(400).json({ message: 'Task title is required' })
		}
		if (await exceedsBoardCardLimit(board._id)) {
			return res.status(400).json({ message: boardCardLimitMessage })
		}
		const newTask = new Task({
			title: title.trim(),
			description: description || '',
			dueDate: dueDate || null,
			column: column._id,
			assignees,
			labels,
			checklist,
			priority: ['none', 'low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'none',
			estimateMinutes,
			...(clientId && { clientId }),
		})
		// The list is locked while the card takes the next slot, so two cards created at once
		// get different positions and a card sent twice is created once.
		let existingId = null
		// connection.transaction resets the new card between retries, so a retried save inserts it again.
		await mongoose.connection.transaction(async (session) => {
			await lockColumns([column._id], session)
			// The same card sent again (the first answer was lost on a bad connection). Looked up
			// only on this board: a client id seen elsewhere must not reveal another board's card.
			if (clientId) {
				const boardColumnIds = await Column.find({ board: board._id }).setOptions({ withArchived: true }).session(session).distinct('_id')
				const existing = await Task.findOne({ clientId, column: { $in: boardColumnIds } }).setOptions({ withArchived: true }).session(session).select('_id')
				existingId = existing?._id || null
				if (existingId) return
			}
			const taskCount = await Task.countDocuments({ column: column._id }).session(session)
			if (taskCount >= MAX_TASKS_PER_COLUMN) {
				const error = new Error(columnCardLimitMessage)
				error.statusCode = 400
				throw error
			}
			newTask.position = taskCount
			await newTask.save({ session })
		})
		if (existingId) return res.status(200).json(boardCard(await populatedTask(existingId)))
		const savedTask = await Task.findById(newTask._id)
			.populate('assignees', 'name email avatar')
			.lean()
		await recordBoardActivity({
			boardId: column.board,
			userId: req.user._id,
			action: 'created',
			entityType: 'task',
			entityId: savedTask._id,
			entityName: savedTask.title,
			details: `created the task in ${column.title}`,
		})
		await recordTaskActivity({
			taskId: savedTask._id,
			boardId: column.board,
			userId: req.user._id,
			type: 'created',
			message: `added this card to ${column.title}`,
		})
		await notifyTaskAssignees({
			userIds: assignees,
			task: savedTask,
			board,
			actorId: req.user._id,
		})
		await notifyListWatchers({ column, task: savedTask, board, actorId: req.user._id })
		const card = boardCard(savedTask)
		emitBoardEvent(column.board.toString(), 'task:created', card)
		res.status(201).json(card)
		await runCardAutomations({ boardId: column.board, taskId: savedTask._id, events: [{ type: 'created', column: column._id }], actor: req.user })
		return undefined
	} catch (error) {
		if (res.headersSent) return console.error('Error after creating task:', error)
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Error creating task:', error)
		res.status(500).json({ message: 'Internal server error' })
	}
}

export const updateTask = async (req, res) => {
	try {
		const task = await Task.findById(req.params.id).populate('column', 'board')
		if (!task) return res.status(404).json({ message: 'Task not found' })
		const boardId = task.column.board.toString()
		const { board, allowed } = await ensureBoardAccess(req.user._id, boardId)
		if (!board || !allowed)
			return res.status(403).json({ message: 'Access denied' })

		const {
			title,
			description,
			dueDate,
			assignees,
			labels,
			checklist,
			position,
			column: targetColumnId,
			priority,
			startDate,
			completed,
			estimateMinutes,
			cover,
			repeat,
			blockedBy,
		} = req.body
		if (assignees !== undefined && !await validateBoardAssignees(board, assignees)) {
			return res.status(400).json({ message: 'All assignees must be active board members' })
		}
		const nextChecklist = checklist === undefined ? undefined : mergeChecklist(task.checklist, checklist)
		if (nextChecklist && !await validateBoardAssignees(board, checklistAssigneeIds(nextChecklist))) {
			return res.status(400).json({ message: 'Checklist items can only go to board members' })
		}
		const nextBlockedBy = blockedBy === undefined ? undefined : await checkBlockers(task._id, blockedBy, boardId)
		const checklistBefore = task.checklist.map((item) => item.toObject())
		const originalColumnId = task.column._id
		const originalColumn = await Column.findById(originalColumnId).select('title')
		const originalAssigneeIds = task.assignees.map((assignee) => assignee.toString())
		let targetColumn = task.column
		if (
			targetColumnId &&
			targetColumnId.toString() !== task.column._id.toString()
		) {
			targetColumn = await Column.findById(targetColumnId)
			if (
				!targetColumn ||
				targetColumn.board.toString() !== task.column.board.toString()
			) {
				return res.status(400).json({ message: 'Invalid target column' })
			}
			task.column = targetColumn._id
		}
		const contentBefore = describeTaskContent(task)
		const checklistDone = (items) => items.length > 0 && items.every((item) => item.completed)
		const checklistWasDone = checklistDone(task.checklist)
		if (title !== undefined) task.title = title.trim()
		if (description !== undefined) task.description = description
		const originalDueTime = task.dueDate ? new Date(task.dueDate).getTime() : null
		if (dueDate !== undefined) task.dueDate = dueDate || null
		const dueChanged = dueDate !== undefined && (task.dueDate ? new Date(task.dueDate).getTime() : null) !== originalDueTime
		// A new due date earns a new reminder.
		if (dueChanged) task.dueReminderSentAt = null
		if (assignees !== undefined) task.assignees = assignees
		if (labels !== undefined) task.labels = labels
		if (nextChecklist) task.checklist = nextChecklist
		if (nextBlockedBy) task.blockedBy = nextBlockedBy
		if (priority !== undefined) task.priority = priority
		if (startDate !== undefined) {
			const originalStartTime = task.startDate ? new Date(task.startDate).getTime() : null
			task.startDate = startDate || null
			// A new start date earns a new reminder.
			if ((task.startDate ? new Date(task.startDate).getTime() : null) !== originalStartTime) task.startReminderSentAt = null
		}
		if (estimateMinutes !== undefined) task.estimateMinutes = estimateMinutes
		if (repeat !== undefined) task.repeat = normalizeRepeat(repeat, task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : null, todayKeyIn(req.user.timezone))
		if (cover !== undefined) {
			try {
				// An image already attached to this card can be its cover too.
				const attached = cover?.type === 'photo' && /^attachment-/.test(cover.id || '')
					? task.attachments.find((item) => item.kind === 'image' && `attachment-${item._id}` === cover.id)
					: null
				task.cover = cover === null
					? null
					: cover.type === 'color'
						? cover
						: attached
							? { type: 'photo', id: cover.id, url: attached.url, thumb: attached.url, size: cover.size }
							: { ...normalizeBackground({ ...cover, type: 'photo' }), size: cover.size }
			} catch (error) {
				return res.status(400).json({ message: 'Choose a cover from the list.' })
			}
		}
		let completedChanged = completed !== undefined && Boolean(completed) !== Boolean(task.completed)
		const moved = originalColumnId.toString() !== targetColumn._id.toString()
		// Finishing a card (ticked, or moved into the last list) can free the cards waiting for it.
		const finishedColumnIds = completed !== undefined || moved
			? finishedColumnIdsOf(await Column.find({ board: boardId }).select('_id board position').lean())
			: null
		const wasFinished = finishedColumnIds && isFinishedCard({ completed: task.completed, column: originalColumnId }, finishedColumnIds)
		// A column change without an explicit slot appends the card to the target column.
		const repositioned = position !== undefined || moved

		// connection.transaction (not a bare session) resets the card between retries, so a
		// retried save writes every change again.
		await mongoose.connection.transaction(async (session) => {
			// Both lists are locked and the card is read again here, so two drags or two
			// "complete" clicks at once are applied one after the other, never from the same
			// stale snapshot (MongoDB retries this function when they collide).
			if (repositioned) await lockColumns([originalColumnId, targetColumn._id], session)
			const fresh = await Task.findById(task._id).session(session).select('position completed completedAt repeatedTo').lean()
			if (!fresh) {
				const error = new Error('Task not found')
				error.statusCode = 404
				throw error
			}
			const originalPosition = fresh.position
			task.repeatedTo = fresh.repeatedTo
			completedChanged = completed !== undefined && Boolean(completed) !== Boolean(fresh.completed)
			task.completed = completedChanged ? Boolean(completed) : fresh.completed
			task.completedAt = completedChanged ? (completed ? new Date() : null) : fresh.completedAt
			if (repositioned) {
				if (moved) {
					const targetCount = await Task.countDocuments({ column: targetColumn._id }).session(session)
					if (targetCount >= MAX_TASKS_PER_COLUMN) {
						const error = new Error(columnCardLimitMessage)
						error.statusCode = 400
						throw error
					}
					const requestedPosition = position !== undefined ? position : targetCount
					const nextPosition = Math.min(Math.max(0, requestedPosition), targetCount)
					await Task.updateMany(
						{ column: originalColumnId, _id: { $ne: task._id }, position: { $gt: originalPosition } },
						{ $inc: { position: -1 } },
						{ session },
					)
					await Task.updateMany(
						{ column: targetColumn._id, position: { $gte: nextPosition } },
						{ $inc: { position: 1 } },
						{ session },
					)
					task.position = nextPosition
				} else {
					const lastPosition = Math.max(0, await Task.countDocuments({ column: originalColumnId }).session(session) - 1)
					const nextPosition = Math.min(Math.max(0, position), lastPosition)
					if (nextPosition < originalPosition) {
						await Task.updateMany(
							{ column: originalColumnId, _id: { $ne: task._id }, position: { $gte: nextPosition, $lt: originalPosition } },
							{ $inc: { position: 1 } },
							{ session },
						)
					} else if (nextPosition > originalPosition) {
						await Task.updateMany(
							{ column: originalColumnId, _id: { $ne: task._id }, position: { $gt: originalPosition, $lte: nextPosition } },
							{ $inc: { position: -1 } },
							{ session },
						)
					}
					task.position = nextPosition
				}
			}
			await task.save({ session })
		})
		// A repeating card brings the next one when completed, and takes it back when un-completed.
		let nextInSeries = null
		if (completedChanged && task.completed && task.repeat?.frequency && !task.repeatedTo) nextInSeries = await startNextInSeries(task, boardId, req.user)
		else if (completedChanged && !task.completed && task.repeatedTo) await takeBackNextInSeries(task, boardId)
		const updatedTask = await Task.findById(task._id)
			.populate('assignees', 'name email avatar')
			.lean()
		if (repositioned) {
			const affectedColumnIds = [originalColumnId.toString()]
			if (!affectedColumnIds.includes(targetColumn._id.toString())) {
				affectedColumnIds.push(targetColumn._id.toString())
			}
			for (const affectedColumnId of affectedColumnIds) {
				await emitTaskOrder(boardId, affectedColumnId)
			}
		}
		const contentAfter = describeTaskContent(task)
		const changedFields = Object.keys(contentAfter).filter((field) => contentAfter[field] !== contentBefore[field])
		// Plain reorders and saves without edits are not news; keep the feeds readable.
		if (moved || changedFields.length) await recordBoardActivity({
			boardId,
			userId: req.user._id,
			action: moved ? 'moved' : 'updated',
			entityType: 'task',
			entityId: task._id,
			entityName: updatedTask.title,
			details: moved
				? `moved ${updatedTask.title} from ${originalColumn?.title || 'previous column'} to ${targetColumn.title || 'new column'}`
				: `updated ${changedFields.join(', ')} of ${updatedTask.title}`,
		})
		if (moved || changedFields.length) await recordTaskActivity({
			taskId: task._id,
			boardId,
			userId: req.user._id,
			type: moved ? 'moved' : 'updated',
			message: moved
				? `moved this card from ${originalColumn?.title || 'previous column'} to ${targetColumn.title || 'new column'}`
				: `updated the ${changedFields.join(', ')}`,
			fromColumn: originalColumn?.title || '',
			toColumn: targetColumn.title || '',
			fields: moved ? undefined : changedFields,
		})
		if (completedChanged) {
			await recordTaskActivity({
				taskId: task._id,
				boardId,
				userId: req.user._id,
				type: task.completed ? 'completed' : 'reopened',
				message: task.completed ? 'marked this card complete' : 'marked this card incomplete',
			})
		}
		const newlyAssignedIds = (assignees === undefined ? [] : assignees)
			.map((assignee) => assignee.toString())
			.filter((assigneeId) => !originalAssigneeIds.includes(assigneeId))
		if (newlyAssignedIds.length) {
			await notifyTaskAssignees({
				userIds: newlyAssignedIds,
				task: updatedTask,
				board,
				actorId: req.user._id,
			})
		}
		// People taken off the card, and everyone still on it when its due date changes.
		const removedAssigneeIds = assignees === undefined ? [] : originalAssigneeIds
			.filter((assigneeId) => !assignees.map((assignee) => assignee.toString()).includes(assigneeId))
		if (removedAssigneeIds.length) {
			await notifyTaskAssignees({
				userIds: removedAssigneeIds,
				task: updatedTask,
				board,
				actorId: req.user._id,
				type: 'task_unassigned',
				title: 'Removed from a card',
				message: `You were removed from “${updatedTask.title}”.`,
			})
		}
		if (dueChanged && updatedTask.dueDate) {
			const keptAssigneeIds = updatedTask.assignees.map((assignee) => (assignee._id || assignee).toString())
				.filter((assigneeId) => !newlyAssignedIds.includes(assigneeId))
			if (keptAssigneeIds.length) {
				await notifyTaskAssignees({
					userIds: keptAssigneeIds,
					task: updatedTask,
					board,
					actorId: req.user._id,
					type: 'task_due_changed',
					title: 'Due date changed',
					message: `“${updatedTask.title}” has a new due date.`,
					details: { dueDate: updatedTask.dueDate },
				})
			}
		}
		if (moved && Array.isArray(assignees ?? task.assignees)) {
			// Assignees and watchers hear that the card moved.
			const nextAssigneeIds = [...new Set([...(assignees ?? task.assignees), ...(task.watchers || [])].map((assignee) => assignee.toString()))]
			const notificationTargets = nextAssigneeIds.filter((assigneeId) => assigneeId !== req.user._id.toString())
			if (notificationTargets.length) {
				await notifyTaskAssignees({
					userIds: notificationTargets,
					task: updatedTask,
					board,
					actorId: req.user._id,
					type: 'task_moved',
					title: 'Task moved',
					message: `“${updatedTask.title}” moved from ${originalColumn?.title || 'previous column'} to ${targetColumn.title || 'new column'}.`,
					details: { fromColumn: originalColumn?.title, toColumn: targetColumn.title },
				})
			}
		}
		if (moved) await notifyListWatchers({ column: targetColumn, task: updatedTask, board, actorId: req.user._id, fromColumn: originalColumn?.title })
		const assignedItems = nextChecklist ? newlyAssignedItems(checklistBefore, updatedTask.checklist) : []
		if (assignedItems.length) await notifyItemAssignees({ assigned: assignedItems, task: updatedTask, board, actorId: req.user._id })
		if (finishedColumnIds && !wasFinished && isFinishedCard(updatedTask, finishedColumnIds)) {
			await notifyUnblocked({ task: updatedTask, board, actorId: req.user._id })
		}
		const card = boardCard(updatedTask)
		emitBoardEvent(boardId, 'task:updated', card)
		res.status(200).json(nextInSeries ? { ...card, nextInSeries: boardCard(nextInSeries) } : card)
		// What the change set off on the board's automation rules.
		const events = [
			...(moved ? [{ type: 'moved', column: targetColumn._id }] : []),
			...(completedChanged && task.completed ? [{ type: 'completed', column: task.column }] : []),
			...(!checklistWasDone && checklistDone(task.checklist) ? [{ type: 'checklist_done', column: task.column }] : []),
		]
		await runCardAutomations({ boardId, taskId: task._id, events, actor: req.user })
		return undefined
	} catch (error) {
		if (res.headersSent) return console.error('Error after updating task:', error)
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Error updating task:', error)
		return res.status(500).json({ message: 'Internal server error' })
	}
}

export const deleteTask = async (req, res) => {
	try {
		const taskId = req.params.id
		const userId = req.user._id

		if (!mongoose.Types.ObjectId.isValid(taskId)) {
			return res.status(400).json({ message: 'Invalid task ID' })
		}

		// Archived cards can be deleted for good from the archive, even when their list is archived too.
		const task = await Task.findById(taskId).setOptions({ withArchived: true })
		const column = task && await Column.findById(task.column).setOptions({ withArchived: true }).select('board title')
		if (!task || !column) {
			return res.status(404).json({ message: 'Task not found' })
		}

		const { board, allowed } = await ensureBoardAccess(userId, column.board)
		if (!board || !allowed) {
			return res.status(403).json({ message: 'Access denied' })
		}

		const columnTitle = column.title
		const files = await cardFiles({ _id: task._id })
		const session = await mongoose.startSession()
		let activity
		try {
			await session.withTransaction(async () => {
				// Where the card is now (it may have moved since it was read). Only the request
				// that actually removes it shifts its neighbours, so a double delete shifts once.
				const current = await freshCard(taskId, session)
				const { deletedCount } = await Task.deleteOne({ _id: taskId }, { session })
				if (!deletedCount) {
					const error = new Error('Task not found')
					error.statusCode = 404
					throw error
				}
				// An archived card already left the order when it was archived.
				if (!current.archivedAt) await closeSlot(current.column, current.position, session)
				await TaskActivity.deleteMany({ task: taskId }, { session })
				await TimeEntry.deleteMany({ task: taskId }, { session })
				await Notification.deleteMany({ task: taskId }, { session })
				await TaskActivity.create([{
					task: taskId,
					board: board._id,
					user: userId,
					type: 'deleted',
					message: `removed this card from ${columnTitle}`,
				}], { session })
				activity = await recordBoardActivity({
					boardId: board._id,
					userId,
					action: 'deleted',
					entityType: 'task',
					entityId: task._id,
					entityName: task.title,
					details: `deleted ${task.title} from ${columnTitle}`,
					session,
					emit: false,
				})
			})
		} finally {
			await session.endSession()
		}

		emitBoardEvent(board._id.toString(), 'activity:new', activity)
		emitBoardEvent(board._id.toString(), 'task:deleted', { taskId })
		void releaseCardFiles(files)
		await releaseLinksTo([taskId], board._id)

		return res.status(200).json({ message: 'Task deleted successfully' })
	} catch (error) {
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Error deleting task:', error)
		return res.status(500).json({ message: 'Internal server error' })
	}
}

/** Copy a card into any list of the same board, right after the original by default. */
export const copyTask = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const { task, board } = access
		const targetColumn = req.body.column ? await Column.findById(req.body.column).select('board title') : access.column
		if (!targetColumn || targetColumn.board.toString() !== board._id.toString()) return res.status(400).json({ message: 'Invalid target column' })
		if (await exceedsBoardCardLimit(board._id)) return res.status(400).json({ message: boardCardLimitMessage })
		const keep = req.body.keep || {}
		let copy
		await mongoose.connection.transaction(async (session) => {
			// Right after the original as it is now (it may have moved meanwhile), else at the end.
			const original = await freshCard(task._id, session)
			const sameColumn = original.column.toString() === targetColumn._id.toString()
			const position = await openSlot(targetColumn._id, sameColumn ? original.position + 1 : null, session)
			;[copy] = await Task.create([{
				title: req.body.title.trim(),
				description: task.description,
				column: targetColumn._id,
				position,
				priority: task.priority,
				labels: keep.labels === false ? [] : task.labels,
				checklist: keep.checklist === false ? [] : copyChecklist(task.checklist, { people: keep.members !== false, dates: keep.dates !== false }),
				assignees: keep.members === false ? [] : task.assignees,
				attachments: keep.attachments === false ? [] : task.attachments.map(({ kind, url, key, size, name, addedBy }) => ({ kind, url, key, size, name, addedBy })),
				dueDate: keep.dates === false ? null : task.dueDate,
				startDate: keep.dates === false ? null : task.startDate,
				estimateMinutes: task.estimateMinutes,
				cover: task.cover,
			}], { session })
			await TaskActivity.create([{ task: copy._id, board: board._id, user: req.user._id, type: 'copied', message: task.title }], { session })
		})
		emitBoardEvent(board._id.toString(), 'board:content-changed', {})
		res.status(201).json(boardCard(await populatedTask(copy._id)))
		await runCardAutomations({ boardId: board._id, taskId: copy._id, events: [{ type: 'created', column: targetColumn._id }], actor: req.user })
		return undefined
	} catch (error) {
		if (res.headersSent) return console.error('Error after copying a card:', error)
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Card copy failed:', error)
		return res.status(500).json({ message: 'Could not copy the card' })
	}
}

export const toggleWatchTask = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const watching = access.task.watchers.some((id) => id.toString() === req.user._id.toString())
		await Task.updateOne({ _id: access.task._id }, watching ? { $pull: { watchers: req.user._id } } : { $addToSet: { watchers: req.user._id } })
		const task = await emitTask(access.board._id, access.task._id)
		return res.status(200).json({ watching: !watching, task })
	} catch (error) {
		console.error('Watch toggle failed:', error)
		return res.status(500).json({ message: 'Could not change watching' })
	}
}

export const getFeatures = (req, res) => res.status(200).json({ uploads: true })

/**
 * PATCH /tasks/:id/checklist/:itemId { completed?, assignee?, dueDate? }: one item on its own,
 * so ticking it from My tasks never overwrites what others change in the same checklist.
 */
export const updateChecklistItem = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const { task, board } = access
		const before = task.checklist.id(req.params.itemId)
		if (!before) return res.status(404).json({ message: 'Checklist item not found' })
		const { completed, assignee, dueDate } = req.body
		if (assignee && !await validateBoardAssignees(board, [assignee])) {
			return res.status(400).json({ message: 'Checklist items can only go to board members' })
		}
		const previousAssignee = before.assignee ? before.assignee.toString() : null
		const dateChanged = dueDate !== undefined && (dueDate ? new Date(dueDate).getTime() : null) !== (before.dueDate ? before.dueDate.getTime() : null)
		const personChanged = assignee !== undefined && (assignee || null) !== previousAssignee
		const set = {
			...(completed !== undefined && { 'checklist.$[item].completed': completed }),
			...(assignee !== undefined && { 'checklist.$[item].assignee': assignee || null }),
			...(dueDate !== undefined && { 'checklist.$[item].dueDate': dueDate || null }),
			// A new date or a new person gets a fresh reminder.
			...((dateChanged || personChanged) && { 'checklist.$[item].reminderSentAt': null }),
		}
		await Task.updateOne({ _id: task._id }, { $set: set }, { arrayFilters: [{ 'item._id': before._id }] })
		const updated = await populatedTask(task._id)
		const item = updated.checklist.find((entry) => entry._id.toString() === req.params.itemId)
		const changed = (completed !== undefined && completed !== Boolean(before.completed)) || personChanged || dateChanged
		if (changed) {
			await recordTaskActivity({ taskId: task._id, boardId: board._id, userId: req.user._id, type: 'updated', message: 'updated the checklist', fields: ['checklist'] })
		}
		if (assignee && assignee !== previousAssignee) {
			await notifyItemAssignees({ assigned: [{ item, userId: assignee }], task: updated, board, actorId: req.user._id })
		}
		const card = boardCard(updated)
		emitBoardEvent(board._id.toString(), 'task:updated', card)
		res.status(200).json(card)
		// Ticking the last item counts as finishing the checklist for the board's rules.
		const allDone = (items) => items.length > 0 && items.every((entry) => entry.completed)
		if (completed && !allDone(task.checklist) && allDone(updated.checklist)) {
			await runCardAutomations({ boardId: board._id.toString(), taskId: task._id, events: [{ type: 'checklist_done', column: updated.column }], actor: req.user })
		}
		return undefined
	} catch (error) {
		if (res.headersSent) return console.error('Error after updating a checklist item:', error)
		console.error('Error updating a checklist item:', error)
		return res.status(500).json({ message: 'Internal server error' })
	}
}
