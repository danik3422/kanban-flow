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

/** Seconds of these time entries that fall between two moments; a running one counts up to now. */
const secondsBetween = (entries, from, to, now) => entries.reduce((total, entry) => {
	const start = Math.max(entry.startedAt.getTime(), from.getTime())
	const end = Math.min((entry.endedAt || now).getTime(), to.getTime())
	return end > start ? total + Math.round((end - start) / 1000) : total
}, 0)

/** When a finished card was finished; older cards only know their last change. */
const finishedAt = (task) => task.completedAt || task.updatedAt

/** Picks for a day kept to cards on my boards and checklist items they really have, without repeats. */
const keptPicks = async (items, context) => {
	const taskIds = [...new Set(items.map((entry) => String(entry.task)))]
	const tasks = await Task.find({ _id: { $in: taskIds }, column: { $in: context.columnIds } }).select('checklist._id').lean()
	const known = new Map(tasks.map((task) => [task._id.toString(), new Set((task.checklist || []).map((item) => item._id.toString()))]))
	const seen = new Set()
	return items
		.map((entry) => ({ task: String(entry.task), item: entry.item ? String(entry.item) : null }))
		.filter((entry) => {
			const key = `${entry.task}:${entry.item || ''}`
			if (seen.has(key) || !known.has(entry.task)) return false
			if (entry.item && !known.get(entry.task).has(entry.item)) return false
			seen.add(key)
			return true
		})
}

/**
 * The plan for a day: the one saved for it, or else what an evening carried over to
 * it (kept from then on as that day's plan).
 */
const planFor = async (userId, day, context) => {
	const user = await User.findById(userId).select('focusPlan focusNext focusGoalMinutes').lean()
	const next = user?.focusNext?.day > day ? user.focusNext : null
	if (user?.focusPlan?.day === day) return { plan: user.focusPlan.items, carried: Boolean(user.focusPlan.carried), next, goalMinutes: user.focusGoalMinutes || 0 }
	if (user?.focusNext?.day === day && user.focusNext.items.length) {
		const plan = await keptPicks(user.focusNext.items, context)
		await User.updateOne({ _id: userId }, { $set: { focusPlan: { day, items: plan, carried: true }, focusNext: { day: '', items: [] } } })
		return { plan, carried: true, next: null, goalMinutes: user.focusGoalMinutes || 0 }
	}
	return { plan: [], carried: false, next, goalMinutes: user?.focusGoalMinutes || 0 }
}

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
 * { day, plan, carried, next, goalMinutes, waiting, blockers, summary: { seconds, running, done } }
 * - plan: what was picked for this day (empty on a new day).
 * - waiting: my open cards that other open cards wait for, with those cards.
 * - blockers: for my open cards that are held up, the open cards holding them.
 * - summary: my finished tracked time that day, the running timer, and the cards I finished that day.
 * - carried: the plan came over from the evening before; next: what is carried to a later day.
 * - goalMinutes: the daily tracked-time goal (0 for none).
 */
export const getFocus = async (req, res) => {
	try {
		const range = readDay(req.query)
		if (!range) return res.status(400).json({ message: 'Give the day with its start and end' })
		const userId = req.user._id
		const context = await boardContext(userId)
		const { plan, carried, next, goalMinutes } = await planFor(userId, range.day, context)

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
		const runningEntry = entries.find((entry) => !entry.endedAt)
		const running = runningEntry ? { taskId: runningEntry.task, startedAt: runningEntry.startedAt } : null
		// The finished part; the page adds the running timer as it ticks.
		const seconds = secondsBetween(entries.filter((entry) => entry.endedAt), range.from, range.to, now)
		const done = mine
			.filter((task) => isFinishedCard(task, context.finished))
			.filter((task) => {
				const at = finishedAt(task)
				return at && at >= range.from && at < range.to
			})
			.slice(0, LINKED_LIMIT)
			.map((task) => brief(task, context))

		return res.status(200).json({
			day: range.day,
			plan,
			carried,
			next: next ? { day: next.day, items: next.items } : null,
			goalMinutes,
			waiting,
			blockers,
			summary: { seconds, running, done },
		})
	} catch (error) {
		console.error('Focus fetch failed:', error)
		return res.status(500).json({ message: 'Could not load your day' })
	}
}

/** PUT /focus { day, items }: the picks for a day; only cards on my boards are kept. */
export const saveFocus = async (req, res) => {
	try {
		const { day, items } = req.body
		const kept = await keptPicks(items, await boardContext(req.user._id))
		const user = await User.findById(req.user._id).select('focusPlan.day focusPlan.carried').lean()
		// Changing a carried plan keeps the note that it came over from yesterday.
		const carried = user?.focusPlan?.day === day && Boolean(user.focusPlan.carried)
		await User.updateOne({ _id: req.user._id }, { $set: { focusPlan: { day, items: kept, carried } } })
		return res.status(200).json({ day, plan: kept })
	} catch (error) {
		console.error('Focus save failed:', error)
		return res.status(500).json({ message: 'Could not save your plan' })
	}
}

/**
 * PUT /focus/next { day, items }: carry picks over to a later day (tomorrow). They
 * become that day's plan when it opens; empty items take the carry back.
 */
export const carryFocus = async (req, res) => {
	try {
		const { day, items } = req.body
		const kept = await keptPicks(items, await boardContext(req.user._id))
		await User.updateOne({ _id: req.user._id }, { $set: { focusNext: { day: kept.length ? day : '', items: kept } } })
		return res.status(200).json({ next: kept.length ? { day, items: kept } : null })
	} catch (error) {
		console.error('Focus carry failed:', error)
		return res.status(500).json({ message: 'Could not move your plan to tomorrow' })
	}
}

/** PUT /focus/goal { minutes }: the daily tracked-time goal; 0 turns it off. */
export const saveFocusGoal = async (req, res) => {
	try {
		await User.updateOne({ _id: req.user._id }, { $set: { focusGoalMinutes: req.body.minutes } })
		return res.status(200).json({ goalMinutes: req.body.minutes })
	} catch (error) {
		console.error('Focus goal failed:', error)
		return res.status(500).json({ message: 'Could not save your goal' })
	}
}

const WEEK_DAYS_LIMIT = 14

/** days=YYYY-MM-DD,... and bounds=ISO,... (one more than days, each day's start and the last end). */
const readDays = (query) => {
	const days = typeof query.days === 'string' ? query.days.split(',') : []
	const bounds = typeof query.bounds === 'string' ? query.bounds.split(',').map((value) => new Date(value)) : []
	if (!days.length || days.length > WEEK_DAYS_LIMIT || bounds.length !== days.length + 1) return null
	if (days.some((day) => !DAY.test(day)) || bounds.some((bound) => Number.isNaN(bound.getTime()))) return null
	for (let index = 0; index < days.length; index += 1) {
		const span = bounds[index + 1] - bounds[index]
		if (span <= 0 || span > MAX_DAY_MS) return null
	}
	return days.map((day, index) => ({ day, from: bounds[index], to: bounds[index + 1] }))
}

/**
 * GET /focus/week?days=...&bounds=...: for each of my days, how many of my cards I
 * finished and how much time I tracked. Only ever my own numbers.
 */
export const getFocusWeek = async (req, res) => {
	try {
		const days = readDays(req.query)
		if (!days) return res.status(400).json({ message: 'Give the days with their starts and the last end' })
		const userId = req.user._id
		const from = days[0].from
		const to = days[days.length - 1].to
		const context = await boardContext(userId)
		const [finished, entries] = await Promise.all([
			Task.find({
				assignees: userId,
				column: { $in: context.columnIds },
				$or: [{ completedAt: { $gte: from, $lt: to } }, { completedAt: null, updatedAt: { $gte: from, $lt: to } }],
			}).select('column completed completedAt updatedAt').lean(),
			TimeEntry.find({ user: userId, startedAt: { $lt: to }, $or: [{ endedAt: null }, { endedAt: { $gt: from } }] }).select('startedAt endedAt').lean(),
		])
		const done = finished.filter((task) => isFinishedCard(task, context.finished))
		const now = new Date()
		return res.status(200).json({
			days: days.map((range) => ({
				day: range.day,
				done: done.filter((task) => finishedAt(task) >= range.from && finishedAt(task) < range.to).length,
				seconds: secondsBetween(entries, range.from, range.to, now),
			})),
		})
	} catch (error) {
		console.error('Focus week failed:', error)
		return res.status(500).json({ message: 'Could not load your week' })
	}
}
