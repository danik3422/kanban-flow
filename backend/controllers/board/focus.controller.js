import Board from '../../models/board.model.js'
import Column from '../../models/column.model.js'
import Task from '../../models/task.model.js'
import TimeEntry from '../../models/timeEntry.model.js'
import User from '../../models/user.model.js'
import { getAccessibleBoardIds } from '../../services/boardAccess.service.js'
import { isFinishedCard } from '../../services/cardLinks.service.js'
import { finishedColumnIdsOf } from '../../services/finishedColumns.service.js'

// Today's focus: the few things someone picked for the day, the links that hold their
// work up or hold others up, and what the day added up to. Days are the person's own
// (the browser sends the day and its start and end as moments), so time zones agree.

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAY_MS = 27 * 60 * 60 * 1000
const LINKED_LIMIT = 50

const readDay = (query) => {
	const day = typeof query.day === 'string' && DAY.test(query.day) ? query.day : null
	const from = new Date(query.from)
	const to = new Date(query.to)
	if (!day || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to - from > MAX_DAY_MS) return null
	return { day, from, to }
}

const idOf = (value) => (value?._id || value)?.toString()

/** My boards' columns, and which of them hold finished work. */
const boardContext = async (userId) => {
	const boardIds = await getAccessibleBoardIds(userId)
	const columns = await Column.find({ board: { $in: boardIds } }).select('_id board position').lean()
	const boards = await Board.find({ _id: { $in: boardIds } }).select('name').lean()
	return {
		columnIds: columns.map((column) => column._id),
		boardOfColumn: new Map(columns.map((column) => [column._id.toString(), column.board.toString()])),
		boardName: new Map(boards.map((board) => [board._id.toString(), board.name])),
		finished: finishedColumnIdsOf(columns),
	}
}

const brief = (task, context) => {
	const boardId = context.boardOfColumn.get(idOf(task.column))
	return { _id: task._id, title: task.title, board: boardId ? { _id: boardId, name: context.boardName.get(boardId) || '' } : null }
}

/**
 * GET /focus?day=YYYY-MM-DD&from=ISO&to=ISO
 * { day, plan, waiting, blockers, summary: { seconds, running, done } }
 * - plan: what was picked for this day (empty on a new day).
 * - waiting: my open cards that other open cards wait for, with those cards.
 * - blockers: for my open cards that are held up, the open cards holding them.
 * - summary: my tracked time that day and the cards I finished that day.
 */
export const getFocus = async (req, res) => {
	try {
		const range = readDay(req.query)
		if (!range) return res.status(400).json({ message: 'Give the day with its start and end' })
		const userId = req.user._id
		const context = await boardContext(userId)
		const user = await User.findById(userId).select('focusPlan').lean()
		const plan = user?.focusPlan?.day === range.day ? user.focusPlan.items : []

		const mine = await Task.find({ assignees: userId, column: { $in: context.columnIds } })
			.select('title column completed completedAt blockedBy updatedAt')
			.lean()
		const open = mine.filter((task) => !isFinishedCard(task, context.finished))
		const openIds = open.map((task) => task._id)

		// Open cards on my boards that wait for one of my open cards.
		const dependents = openIds.length
			? await Task.find({ blockedBy: { $in: openIds }, column: { $in: context.columnIds } })
				.select('title column completed blockedBy')
				.limit(LINKED_LIMIT * 4)
				.lean()
			: []
		const waitingFor = new Map()
		for (const dependent of dependents) {
			if (isFinishedCard(dependent, context.finished)) continue
			for (const blockerId of dependent.blockedBy.map(String)) {
				if (!waitingFor.has(blockerId)) waitingFor.set(blockerId, [])
				waitingFor.get(blockerId).push(brief(dependent, context))
			}
		}
		const waiting = open
			.filter((task) => waitingFor.has(task._id.toString()))
			.slice(0, LINKED_LIMIT)
			.map((task) => ({ ...brief(task, context), waiting: waitingFor.get(task._id.toString()) }))

		// The open cards that hold my open cards up.
		const blockerIds = [...new Set(open.flatMap((task) => (task.blockedBy || []).map(String)))]
		const blockerCards = blockerIds.length
			? await Task.find({ _id: { $in: blockerIds }, column: { $in: context.columnIds } }).select('title column completed assignees').populate('assignees', 'name').lean()
			: []
		const openBlockers = new Map(blockerCards
			.filter((card) => !isFinishedCard(card, context.finished))
			.map((card) => [card._id.toString(), { ...brief(card, context), people: (card.assignees || []).map((person) => person.name).filter(Boolean).slice(0, 3) }]))
		const blockers = Object.fromEntries(open
			.map((task) => [task._id.toString(), (task.blockedBy || []).map(String).map((id) => openBlockers.get(id)).filter(Boolean)])
			.filter(([, list]) => list.length))

		// What the day added up to: time I tracked in it, cards of mine finished in it.
		const entries = await TimeEntry.find({ user: userId, startedAt: { $lt: range.to }, $or: [{ endedAt: null }, { endedAt: { $gt: range.from } }] })
			.select('startedAt endedAt seconds task')
			.lean()
		const now = new Date()
		let seconds = 0
		let running = null
		for (const entry of entries) {
			const start = Math.max(entry.startedAt.getTime(), range.from.getTime())
			const end = Math.min((entry.endedAt || now).getTime(), range.to.getTime())
			if (end > start) seconds += Math.round((end - start) / 1000)
			if (!entry.endedAt) running = { taskId: entry.task, startedAt: entry.startedAt }
		}
		const done = mine
			.filter((task) => isFinishedCard(task, context.finished))
			.filter((task) => {
				const at = task.completedAt || task.updatedAt
				return at && at >= range.from && at < range.to
			})
			.slice(0, LINKED_LIMIT)
			.map((task) => brief(task, context))

		return res.status(200).json({ day: range.day, plan, waiting, blockers, summary: { seconds, running, done } })
	} catch (error) {
		console.error('Focus fetch failed:', error)
		return res.status(500).json({ message: 'Could not load your day' })
	}
}

/** PUT /focus { day, items }: the picks for a day; only cards on my boards are kept. */
export const saveFocus = async (req, res) => {
	try {
		const { day, items } = req.body
		const context = await boardContext(req.user._id)
		const taskIds = [...new Set(items.map((entry) => entry.task))]
		const tasks = await Task.find({ _id: { $in: taskIds }, column: { $in: context.columnIds } }).select('checklist._id').lean()
		const known = new Map(tasks.map((task) => [task._id.toString(), new Set((task.checklist || []).map((item) => item._id.toString()))]))
		const seen = new Set()
		const kept = items.filter((entry) => {
			const key = `${entry.task}:${entry.item || ''}`
			if (seen.has(key) || !known.has(entry.task)) return false
			if (entry.item && !known.get(entry.task).has(entry.item)) return false
			seen.add(key)
			return true
		})
		await User.updateOne({ _id: req.user._id }, { $set: { focusPlan: { day, items: kept } } })
		return res.status(200).json({ day, plan: kept })
	} catch (error) {
		console.error('Focus save failed:', error)
		return res.status(500).json({ message: 'Could not save your plan' })
	}
}
