import mongoose from 'mongoose'
import Board from '../models/board.model.js'
import BoardMember from '../models/boardMember.model.js'
import Column from '../models/column.model.js'
import Notification from '../models/notification.model.js'
import Task from '../models/task.model.js'
import User from '../models/user.model.js'
import { sendDigestEmail, sendWeeklySummaryEmail } from './mailer.js'
import { emailFrequencyOf, notifyTaskRecipients, wantsEmailFor } from '../services/notificationDelivery.service.js'
import { env } from '../config/env.js'
import { isSummaryTime, WEEK, weeklySummaryFor } from '../services/weeklySummary.service.js'

const MINUTE = 60 * 1000
const DIGEST_INTERVAL = (Number(process.env.EMAIL_DIGEST_MINUTES) || 60) * MINUTE
// A burst of activity lands in one digest rather than the first item alone.
const DIGEST_GATHER = 5 * MINUTE

const accessibleBoardIds = async (userId) => new Set([
	...(await Board.find({ createdBy: userId }).distinct('_id')),
	...(await BoardMember.find({ user: userId }).distinct('board')),
].map((id) => id.toString()))

/**
 * Sends each "periodically" reader one email with everything waiting for them, at most
 * once per interval. Items read in the app, no longer wanted or from boards they left
 * are dropped. `force` skips the waiting (used by the dev trigger and tests).
 */
export const runEmailDigests = async ({ now = new Date(), force = false } = {}) => {
	const userIds = await Notification.distinct('user', { emailStatus: 'pending' })
	let sent = 0
	for (const userId of userIds) {
		const user = await User.findById(userId).select('email language timezone emailFrequency emailNotifications emailPreferences lastDigestSentAt').lean()
		const pending = await Notification.find({ user: userId, emailStatus: 'pending' }).sort({ createdAt: 1 }).lean()
		if (!user || !pending.length) continue
		const frequency = emailFrequencyOf(user)
		if (!force) {
			if (frequency === 'periodic' && user.lastDigestSentAt && now - user.lastDigestSentAt < DIGEST_INTERVAL) continue
			if (now - pending[0].createdAt < DIGEST_GATHER) continue
		}
		const boards = await accessibleBoardIds(userId)
		const keep = pending.filter((item) => !item.readAt && wantsEmailFor(user, item.type) && (!item.board || boards.has(item.board.toString())))
		const drop = pending.filter((item) => !keep.includes(item)).map((item) => item._id)
		if (drop.length) await Notification.updateMany({ _id: { $in: drop } }, { $set: { emailStatus: 'skipped' } })
		if (!keep.length) continue
		// Claim this user's digest, so two servers never send it twice.
		const claimed = await User.findOneAndUpdate(
			{ _id: userId, lastDigestSentAt: user.lastDigestSentAt ?? null },
			{ $set: { lastDigestSentAt: now } },
		)
		if (!claimed) continue
		try {
			await sendDigestEmail({ email: user.email, language: user.language, timezone: user.timezone, notifications: keep, since: user.lastDigestSentAt || keep[0].createdAt })
			await Notification.updateMany({ _id: { $in: keep.map((item) => item._id) } }, { $set: { emailStatus: 'sent', emailSentAt: now } })
			sent += 1
		} catch (error) {
			await User.updateOne({ _id: userId }, { $set: { lastDigestSentAt: user.lastDigestSentAt ?? null } })
			console.error('Digest email failed:', error.message)
		}
	}
	return sent
}

const DAY = 24 * 60 * MINUTE

/** Cards due within a day either side of now. */
const dueWindow = (now) => ({ $gte: new Date(now.getTime() - DAY), $lte: new Date(now.getTime() + DAY) })

/**
 * The lists, boards and each board's last ("done") list for a batch of cards, read
 * once for the whole batch. boardOf(task) is null when the card's list or board is
 * gone or the card sits in the last list (it counts as done).
 */
const placesOf = async (tasks) => {
	const columns = await Column.find({ _id: { $in: [...new Set(tasks.map((task) => task.column.toString()))] } }).select('board').lean()
	const columnById = new Map(columns.map((column) => [column._id.toString(), column]))
	const boardIds = [...new Set(columns.map((column) => column.board.toString()))].map((id) => new mongoose.Types.ObjectId(id))
	const [boards, lastColumns] = await Promise.all([
		Board.find({ _id: { $in: boardIds } }).select('name createdBy').lean(),
		Column.aggregate([
			{ $match: { board: { $in: boardIds } } },
			{ $sort: { position: -1 } },
			{ $group: { _id: '$board', last: { $first: '$_id' } } },
		]),
	])
	const boardById = new Map(boards.map((board) => [board._id.toString(), board]))
	const lastColumnByBoard = new Map(lastColumns.map((row) => [row._id.toString(), row.last.toString()]))
	return {
		boardOf: (task) => {
			const column = columnById.get(task.column.toString())
			if (!column) return null
			const boardId = column.board.toString()
			if (lastColumnByBoard.get(boardId) === task.column.toString()) return null
			return boardById.get(boardId) || null
		},
	}
}

/**
 * Reminds assignees once when a card's due date is within a day. Cards in a board's
 * last list count as done and are left alone.
 */
export const runDueReminders = async ({ now = new Date() } = {}) => {
	const tasks = await Task.find({
		dueDate: { $ne: null, ...dueWindow(now) },
		dueReminderSentAt: null,
		'assignees.0': { $exists: true },
	}).select('title dueDate assignees column').limit(500).lean()
	const { boardOf } = await placesOf(tasks)
	let reminded = 0
	for (const task of tasks) {
		// Claim first, so a second server never reminds twice.
		const claimed = await Task.findOneAndUpdate({ _id: task._id, dueReminderSentAt: null }, { $set: { dueReminderSentAt: now } })
		const board = claimed && boardOf(task)
		if (!board) continue
		await notifyTaskRecipients({
			userIds: task.assignees,
			task,
			board,
			actorId: null,
			type: 'task_due_soon',
			title: 'Due soon',
			message: `“${task.title}” is due soon.`,
			details: { dueDate: task.dueDate },
		})
		reminded += 1
	}
	return reminded
}

/**
 * Reminds the person on a checklist item once when its date is within a day. Ticked
 * items, finished cards and cards in a board's last list are left alone.
 */
export const runChecklistReminders = async ({ now = new Date() } = {}) => {
	const window = dueWindow(now)
	const isDue = (item) => item.assignee && !item.completed && !item.reminderSentAt && item.dueDate
		&& item.dueDate >= window.$gte && item.dueDate <= window.$lte
	const tasks = await Task.find({
		completed: { $ne: true },
		checklist: { $elemMatch: { dueDate: window, completed: { $ne: true }, assignee: { $ne: null }, reminderSentAt: null } },
	}).select('title column checklist').limit(500).lean()
	const { boardOf } = await placesOf(tasks)
	let reminded = 0
	for (const task of tasks) {
		const board = boardOf(task)
		for (const item of task.checklist.filter(isDue)) {
			// Claim the item first, so a second server never reminds twice.
			const claimed = await Task.updateOne(
				{ _id: task._id, checklist: { $elemMatch: { _id: item._id, reminderSentAt: null } } },
				{ $set: { 'checklist.$[item].reminderSentAt': now } },
				{ arrayFilters: [{ 'item._id': item._id }] },
			)
			if (!claimed.modifiedCount || !board) continue
			await notifyTaskRecipients({
				userIds: [item.assignee],
				task,
				board,
				actorId: null,
				type: 'task_item_due_soon',
				title: 'Checklist item due soon',
				message: `“${item.text}” on “${task.title}” is due soon.`,
				details: { comment: item.text, dueDate: item.dueDate },
			})
			reminded += 1
		}
	}
	return reminded
}

/**
 * Tells assignees once when a card's start date arrives (within a day). Finished cards
 * and cards in a board's last list are left alone.
 */
export const runStartReminders = async ({ now = new Date() } = {}) => {
	const tasks = await Task.find({
		startDate: { $ne: null, ...dueWindow(now) },
		startReminderSentAt: null,
		completed: { $ne: true },
		'assignees.0': { $exists: true },
	}).select('title startDate assignees column').limit(500).lean()
	const { boardOf } = await placesOf(tasks)
	let reminded = 0
	for (const task of tasks) {
		// Claim first, so a second server never reminds twice.
		const claimed = await Task.findOneAndUpdate({ _id: task._id, startReminderSentAt: null }, { $set: { startReminderSentAt: now } })
		const board = claimed && boardOf(task)
		if (!board) continue
		await notifyTaskRecipients({
			userIds: task.assignees,
			task,
			board,
			actorId: null,
			type: 'task_starts',
			title: 'Starts soon',
			message: `“${task.title}” starts soon.`,
			// The day this is about; emails and the app read it as "when".
			details: { dueDate: task.startDate },
		})
		reminded += 1
	}
	return reminded
}

/**
 * Monday from 08:00 in each person's time zone: one email about the boards they own,
 * for those who turned it on. At most one a week; a week with nothing to say sends none.
 * `force` skips the day and the waiting (used by the dev trigger and tests).
 */
export const runWeeklySummaries = async ({ now = new Date(), force = false } = {}) => {
	const lastWeek = new Date(now.getTime() - WEEK + 12 * 60 * MINUTE)
	const users = await User.find({
		weeklyDigest: true,
		emailVerified: true,
		deletedAt: null,
		$or: [{ weeklyDigestSentAt: null }, { weeklyDigestSentAt: { $lt: lastWeek } }],
	}).select('email language timezone weeklyDigestSentAt').limit(500).lean()
	let sent = 0
	for (const user of users) {
		if (!force && !isSummaryTime(now, user.timezone)) continue
		// Claim first, so a second server never sends twice.
		const claimed = await User.findOneAndUpdate(
			{ _id: user._id, weeklyDigestSentAt: user.weeklyDigestSentAt ?? null },
			{ $set: { weeklyDigestSentAt: now } },
		)
		if (!claimed) continue
		const boards = await weeklySummaryFor(user, { now })
		if (!boards.length) continue
		await sendWeeklySummaryEmail({ email: user.email, language: user.language, boards })
		sent += 1
	}
	return sent
}

let timer = null

/** Every few minutes: due and start reminders for cards and checklist items, then digests. Not started in tests. */
export const startEmailJobs = () => {
	if (timer || !env.mailEnabled) return
	const tick = async () => {
		try {
			await runDueReminders()
			await runChecklistReminders()
			await runStartReminders()
			await runEmailDigests()
			await runWeeklySummaries()
		} catch (error) {
			console.error('Email jobs failed:', error.message)
		}
	}
	timer = setInterval(tick, Number(process.env.EMAIL_JOBS_INTERVAL_MS) || 5 * MINUTE)
	timer.unref?.()
	void tick()
}

export const stopEmailJobs = () => {
	clearInterval(timer)
	timer = null
}
