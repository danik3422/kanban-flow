import Task from '../models/task.model.js'
import TimeEntry from '../models/timeEntry.model.js'
import User from '../models/user.model.js'

// Tracked time on one board over a period: the total, each person, and the cards that
// took the most. Only finished entries count; a running timer is added once stopped.

export const TOP_CARDS = 50

export const boardTimeReport = async (boardId, { from = null, to = null } = {}) => {
	const match = {
		board: boardId,
		endedAt: { $ne: null },
		...((from || to) && { startedAt: { ...(from && { $gte: from }), ...(to && { $lt: to }) } }),
	}
	const [byPerson, byCard] = await Promise.all([
		TimeEntry.aggregate([
			{ $match: match },
			{ $group: { _id: '$user', seconds: { $sum: '$seconds' }, entries: { $sum: 1 } } },
			{ $sort: { seconds: -1 } },
		]),
		TimeEntry.aggregate([
			{ $match: match },
			{ $group: { _id: '$task', seconds: { $sum: '$seconds' } } },
			{ $sort: { seconds: -1 } },
			{ $limit: TOP_CARDS },
		]),
	])
	const [people, cards] = await Promise.all([
		User.find({ _id: { $in: byPerson.map((row) => row._id) } }).select('name email avatar').lean(),
		// Archived cards still show up: the time was spent all the same.
		Task.find({ _id: { $in: byCard.map((row) => row._id) } }).setOptions({ withArchived: true }).select('title estimateMinutes archivedAt').lean(),
	])
	const personById = new Map(people.map((person) => [person._id.toString(), person]))
	const cardById = new Map(cards.map((card) => [card._id.toString(), card]))

	return {
		totalSeconds: byPerson.reduce((sum, row) => sum + row.seconds, 0),
		people: byPerson.map((row) => {
			const person = personById.get(row._id.toString())
			// A deleted account leaves its time behind without a name.
			return { user: person ? { _id: person._id, name: person.name || person.email, avatar: person.avatar || '' } : null, seconds: row.seconds, entries: row.entries }
		}),
		cards: byCard
			.filter((row) => cardById.has(row._id.toString()))
			.map((row) => {
				const card = cardById.get(row._id.toString())
				return { _id: card._id, title: card.title, seconds: row.seconds, estimateMinutes: card.estimateMinutes || 0, archived: Boolean(card.archivedAt) }
			}),
	}
}
