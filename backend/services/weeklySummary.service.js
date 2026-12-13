import Board from '../models/board.model.js'
import Column from '../models/column.model.js'
import Task from '../models/task.model.js'
import { isFinishedCard } from './cardLinks.service.js'
import { finishedColumnIdsOf } from './finishedColumns.service.js'

// The weekly summary of the boards someone owns: what got done in the last seven days,
// what is overdue, and what is stuck (started but untouched for a week, or a list over
// its limit). Facts about the work only: nothing about who was fast or slow.

const DAY = 24 * 60 * 60 * 1000
export const WEEK = 7 * DAY
const SHOWN = 3

const dayKeyIn = (date, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

/** When a finished card was finished; cards moved to the last list only know their last change. */
const finishedAt = (task) => task.completedAt || task.updatedAt

const summarizeBoard = (board, columns, tasks, { now, timeZone }) => {
	const ordered = [...columns].sort((left, right) => left.position - right.position)
	const finished = finishedColumnIdsOf(ordered)
	const titleOf = new Map(ordered.map((column) => [column._id.toString(), column.title]))
	const firstColumnId = ordered[0]?._id.toString()
	const todayKey = dayKeyIn(now, timeZone)
	const weekAgo = new Date(now.getTime() - WEEK)

	const open = tasks.filter((task) => !isFinishedCard(task, finished))
	const done = tasks.filter((task) => isFinishedCard(task, finished) && finishedAt(task) >= weekAgo && finishedAt(task) <= now)
	// Due dates are calendar days stored at midnight UTC.
	const overdue = open
		.filter((task) => task.dueDate && new Date(task.dueDate).toISOString().slice(0, 10) < todayKey)
		.sort((left, right) => new Date(left.dueDate) - new Date(right.dueDate))
	const stuck = open
		.filter((task) => task.column.toString() !== firstColumnId && task.updatedAt < weekAgo)
		.sort((left, right) => left.updatedAt - right.updatedAt)
	const openByColumn = new Map()
	for (const task of open) openByColumn.set(task.column.toString(), (openByColumn.get(task.column.toString()) || 0) + 1)
	const overLimit = ordered
		.filter((column) => column.wipLimit && (openByColumn.get(column._id.toString()) || 0) > column.wipLimit)
		.map((column) => ({ list: column.title, count: openByColumn.get(column._id.toString()), limit: column.wipLimit }))

	return {
		id: board._id.toString(),
		name: board.name,
		done: done.length,
		doneTitles: done.sort((left, right) => finishedAt(right) - finishedAt(left)).slice(0, SHOWN).map((task) => task.title),
		overdueCount: overdue.length,
		overdue: overdue.slice(0, SHOWN).map((task) => ({ title: task.title, list: titleOf.get(task.column.toString()) || '', dueDate: task.dueDate })),
		stuckCount: stuck.length,
		stuck: stuck.slice(0, SHOWN).map((task) => ({ title: task.title, list: titleOf.get(task.column.toString()) || '', days: Math.floor((now - task.updatedAt) / DAY) })),
		overLimit,
	}
}

/** The summary for each board the person owns that had anything to say, busiest first. */
export const weeklySummaryFor = async (user, { now = new Date() } = {}) => {
	const boards = await Board.find({ createdBy: user._id }).select('name').lean()
	if (!boards.length) return []
	const columns = await Column.find({ board: { $in: boards.map((board) => board._id) } }).select('title board position wipLimit').lean()
	const tasks = await Task.find({ column: { $in: columns.map((column) => column._id) } })
		.select('title column dueDate completed completedAt updatedAt')
		.lean()
	const columnsByBoard = new Map(boards.map((board) => [board._id.toString(), []]))
	for (const column of columns) columnsByBoard.get(column.board.toString())?.push(column)
	const boardOfColumn = new Map(columns.map((column) => [column._id.toString(), column.board.toString()]))
	const tasksByBoard = new Map(boards.map((board) => [board._id.toString(), []]))
	for (const task of tasks) tasksByBoard.get(boardOfColumn.get(task.column.toString()))?.push(task)
	const timeZone = user.timezone || 'UTC'
	return boards
		.map((board) => summarizeBoard(board, columnsByBoard.get(board._id.toString()), tasksByBoard.get(board._id.toString()), { now, timeZone }))
		.filter((summary) => summary.done || summary.overdueCount || summary.stuckCount || summary.overLimit.length)
		.sort((left, right) => (right.done + right.overdueCount + right.stuckCount) - (left.done + left.overdueCount + left.stuckCount))
}

/** Monday from 08:00 in the person's own time zone. */
export const isSummaryTime = (now, timeZone = 'UTC') => {
	let parts
	try {
		parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(now)
	} catch {
		parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(now)
	}
	const weekday = parts.find((part) => part.type === 'weekday')?.value
	const hour = Number(parts.find((part) => part.type === 'hour')?.value)
	return weekday === 'Mon' && hour >= 8
}
