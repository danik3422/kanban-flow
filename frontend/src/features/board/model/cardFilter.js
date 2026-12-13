import { addDaysToKey, getDueDateKey, getLocalDateKey } from '../../../lib/dueDate.js'
import { compareText } from '../../../lib/compareText.js'

// Trello-style card filter: words, people, due dates, priority, labels and blocked cards.
// Within a group any choice matches (members A or B); across groups all must match.

export const EMPTY_FILTER = { text: '', members: [], due: [], priority: [], labels: [], blocked: false }

export const DUE_OPTIONS = ['overdue', 'today', 'week', 'none']
export const NO_MEMBER = 'none'

export const activeFilterCount = (filter) =>
	(filter.text.trim() ? 1 : 0) + filter.members.length + filter.due.length + filter.priority.length + filter.labels.length + (filter.blocked ? 1 : 0)

/** A filter from anywhere (a saved one, an older shape) with every group present. */
export const normalizeFilter = (filter) => ({ ...EMPTY_FILTER, ...filter, blocked: Boolean(filter?.blocked) })

/** Do two filters pick the same cards? (Order of choices does not matter.) */
export const sameFilter = (left, right) => {
	const a = normalizeFilter(left)
	const b = normalizeFilter(right)
	const sameSet = (x, y) => x.length === y.length && x.every((value) => y.includes(value))
	return a.text.trim() === b.text.trim() && a.blocked === b.blocked
		&& ['members', 'due', 'priority', 'labels'].every((key) => sameSet(a[key], b[key]))
}

/** "Only my cards" on or off, keeping the rest of the filter. */
export const toggleMine = (filter, meId) => ({ ...filter, members: filter.members.includes(String(meId)) ? filter.members.filter((member) => member !== String(meId)) : [...filter.members, String(meId)] })

export const isFilterActive = (filter) => activeFilterCount(filter) > 0

const idOf = (value) => String(value?._id || value || '')

const dueMatches = (task, due, { done, now }) => {
	const dueKey = getDueDateKey(task.dueDate)
	const today = getLocalDateKey(now)
	return due.some((option) => {
		if (option === 'none') return !dueKey
		if (!dueKey || done) return false
		if (option === 'overdue') return dueKey < today
		if (option === 'today') return dueKey === today
		if (option === 'week') return dueKey >= today && dueKey <= addDaysToKey(today, 6)
		return false
	})
}

/**
 * Does this card pass the filter? `done` marks cards in the last list (never overdue);
 * `blocked` says whether the card waits for an open card (see cardLinks.js);
 * `description` is the text of its description when the board has it (cards on the board
 * come without it), else whatever description the card carries.
 */
export const matchesCardFilter = (task, filter, { done = false, blocked = false, description, now = new Date() } = {}) => {
	const text = filter.text.trim().toLocaleLowerCase()
	if (text) {
		const haystack = [task.title, description ?? task.description, ...(task.labels || [])].filter(Boolean).join(' ').toLocaleLowerCase()
		if (!text.split(/\s+/).every((word) => haystack.includes(word))) return false
	}
	if (filter.members.length) {
		// Someone with a checklist item on the card is on it too.
		const assignees = (task.assignees || []).map(idOf)
		const itemPeople = (task.checklist || []).map((item) => idOf(item.assignee)).filter(Boolean)
		const wanted = filter.members.some((member) => (member === NO_MEMBER ? assignees.length === 0 : assignees.includes(member) || itemPeople.includes(member)))
		if (!wanted) return false
	}
	if (filter.due.length && !dueMatches(task, filter.due, { done, now })) return false
	if (filter.priority.length && !filter.priority.includes(task.priority || 'none')) return false
	if (filter.labels.length && !(task.labels || []).some((label) => filter.labels.includes(label))) return false
	if (filter.blocked && !blocked) return false
	return true
}

/** How many cards the board has, and how many of them pass (`passes(task, column)`). */
export const countCards = (columns, passes) => {
	let total = 0
	let matching = 0
	for (const column of columns) {
		for (const task of column.tasks || []) {
			total += 1
			if (passes(task, column)) matching += 1
		}
	}
	return { total, matching }
}

/** Every label used on the board, most used first. */
export const boardLabels = (columns) => {
	const counts = new Map()
	for (const column of columns) for (const task of column.tasks || []) for (const label of task.labels || []) counts.set(label, (counts.get(label) || 0) + 1)
	return [...counts.entries()].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0])).map(([label]) => label)
}

export const toggleIn = (list, value) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])
