import Board from '../models/board.model.js'
import BoardMember from '../models/boardMember.model.js'
import Task from '../models/task.model.js'
import TaskActivity from '../models/taskActivity.model.js'
import TimeEntry from '../models/timeEntry.model.js'
import { boardFile, collectBoard } from './boardExport.service.js'

// "Download all my data": one file with the account, every board it owns in the same
// format as a board export (each can be imported again), and what it wrote elsewhere.

export const ACCOUNT_EXPORT_FORMAT = 'kanbanhub-account'

const withArchived = { withArchived: true }

const profileOf = (user) => ({
	email: user.email,
	name: user.name || '',
	jobTitle: user.jobTitle || '',
	avatar: user.avatar || '',
	timezone: user.timezone,
	language: user.language,
	signInMethod: user.provider || 'password',
	createdAt: user.createdAt,
	notifications: {
		email: user.emailNotifications,
		emailFrequency: user.emailFrequency,
		emailPreferences: user.emailPreferences || {},
		desktop: user.desktopNotifications,
		cards: user.taskNotifications,
		weeklyDigest: user.weeklyDigest,
	},
	passkeys: (user.passkeys || []).map(({ name, provider, createdAt, lastUsedAt }) => ({ name, provider, createdAt, lastUsedAt })),
})

export const buildAccountExport = async (user) => {
	const userId = user._id
	const [ownedBoards, memberships] = await Promise.all([
		Board.find({ createdBy: userId }).sort({ createdAt: 1 }).lean(),
		BoardMember.find({ user: userId }).select('board role createdAt').lean(),
	])
	const ownedIds = new Set(ownedBoards.map((board) => board._id.toString()))
	const joined = memberships.filter((membership) => !ownedIds.has(membership.board.toString()))

	const boards = []
	for (const board of ownedBoards) boards.push(boardFile(board, await collectBoard(board), { withImages: true }))

	// Comments on my own boards are already inside those boards.
	const [comments, timeEntries, joinedBoards] = await Promise.all([
		TaskActivity.find({ user: userId, type: 'comment', board: { $nin: [...ownedIds] } }).sort({ createdAt: 1 }).lean(),
		TimeEntry.find({ user: userId }).sort({ startedAt: 1 }).lean(),
		Board.find({ _id: { $in: joined.map((membership) => membership.board) } }).select('name').lean(),
	])
	const taskIds = [...new Set([...comments, ...timeEntries].map((item) => item.task.toString()))]
	const boardIds = [...new Set([...comments, ...timeEntries].map((item) => item.board.toString()))]
	const [tasks, namedBoards] = await Promise.all([
		Task.find({ _id: { $in: taskIds } }).setOptions(withArchived).select('title').lean(),
		Board.find({ _id: { $in: boardIds } }).select('name').lean(),
	])
	const cardTitle = new Map(tasks.map((task) => [task._id.toString(), task.title]))
	const boardName = new Map([...namedBoards, ...joinedBoards].map((board) => [board._id.toString(), board.name]))
	const placeOf = (item) => ({ board: boardName.get(item.board.toString()) || '', card: cardTitle.get(item.task.toString()) || '' })

	return {
		format: ACCOUNT_EXPORT_FORMAT,
		version: 1,
		exportedAt: new Date().toISOString(),
		profile: profileOf(user),
		boards,
		sharedWithMe: joined.map((membership) => ({
			board: boardName.get(membership.board.toString()) || '',
			role: membership.role,
			joinedAt: membership.createdAt,
		})),
		commentsOnOtherBoards: comments.map((comment) => ({ ...placeOf(comment), text: comment.message, date: comment.createdAt, editedAt: comment.editedAt || null })),
		timeEntries: timeEntries.map((entry) => ({
			...placeOf(entry),
			startedAt: entry.startedAt,
			endedAt: entry.endedAt,
			seconds: entry.seconds,
			note: entry.note || '',
			addedByHand: Boolean(entry.manual),
		})),
	}
}
