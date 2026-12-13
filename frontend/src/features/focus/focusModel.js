import { getDueDateKey, getLocalDateKey } from '../../lib/dueDate.js'

// Today's focus: which of my rows matter today, the few I picked, and how the day went.
// Rows are My tasks rows (cards I am on and checklist items given to me).

export const FOCUS_LIMIT = 5

/** The local day as the server needs it: its key and its start and end as moments. */
export const dayRange = (now = new Date()) => {
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
	const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
	return { day: getLocalDateKey(now), from: start.toISOString(), to: end.toISOString() }
}

/** morning before 12, afternoon before 17, evening after; night owls get "evening". */
export const partOfDay = (hour) => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : 'evening')

/** The plan entry a row stands for, and the key both share. */
export const planEntryOf = (row) => ({ task: String(row.kind === 'item' ? row.taskId : row._id), item: row.kind === 'item' ? String(row.itemId) : null })
export const entryKey = (entry) => (entry.item ? `${entry.task}:${entry.item}` : String(entry.task))
export const rowKey = (row) => entryKey(planEntryOf(row))

/** Open rows due today or before, overdue first, then by priority. */
const WEIGHT = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 }
export const dueRows = (rows, todayKey = getLocalDateKey()) => {
	const open = rows.filter((row) => !row.isDone && getDueDateKey(row.dueDate) && getDueDateKey(row.dueDate) <= todayKey)
	const sorted = [...open].sort((left, right) => getDueDateKey(left.dueDate).localeCompare(getDueDateKey(right.dueDate))
		|| (WEIGHT[right.priority] || 0) - (WEIGHT[left.priority] || 0))
	return {
		overdue: sorted.filter((row) => getDueDateKey(row.dueDate) < todayKey),
		today: sorted.filter((row) => getDueDateKey(row.dueDate) === todayKey),
	}
}

/** The picked rows in the order picked; picks whose card or item is gone are left out. */
export const planRows = (plan, rows) => {
	const byKey = new Map(rows.map((row) => [rowKey(row), row]))
	return plan.map((entry) => byKey.get(entryKey(entry))).filter(Boolean)
}

/** A plan with one row added (up to the limit) or taken out. */
export const togglePlan = (plan, row) => {
	const key = rowKey(row)
	if (plan.some((entry) => entryKey(entry) === key)) return plan.filter((entry) => entryKey(entry) !== key)
	if (plan.length >= FOCUS_LIMIT) return plan
	return [...plan, planEntryOf(row)]
}

/** Open rows not yet picked that are worth suggesting: due, then urgent or high without a date. */
export const suggestions = (rows, plan, todayKey = getLocalDateKey()) => {
	const picked = new Set(plan.map(entryKey))
	const { overdue, today } = dueRows(rows, todayKey)
	const important = rows.filter((row) => !row.isDone && !getDueDateKey(row.dueDate) && ['urgent', 'high'].includes(row.priority))
	const seen = new Set()
	return [...overdue, ...today, ...important].filter((row) => {
		const key = rowKey(row)
		if (picked.has(key) || seen.has(key)) return false
		seen.add(key)
		return true
	})
}

export const progressOf = (rows) => ({ done: rows.filter((row) => row.isDone).length, total: rows.length })

/** 1 h 05 min, 25 min, or 0 min; units come from the caller's words. */
export const durationParts = (seconds) => {
	const minutes = Math.floor(Math.max(0, seconds) / 60)
	return { hours: Math.floor(minutes / 60), minutes: minutes % 60 }
}

/** 12:04 or 1:02:09 for a running timer. */
export const clock = (seconds) => {
	const total = Math.max(0, Math.floor(seconds))
	const hours = Math.floor(total / 3600)
	const minutes = Math.floor((total % 3600) / 60)
	const rest = String(total % 60).padStart(2, '0')
	return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** The local day after the given one, as a key. */
export const nextDayKey = (now = new Date()) => getLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))

/**
 * The last `count` local days up to today, for the week view: their keys and the
 * moments they start, plus the end of today (one more bound than days).
 */
export const weekRange = (now = new Date(), count = 7) => {
	const days = []
	const bounds = []
	for (let offset = count - 1; offset >= 0; offset -= 1) {
		const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
		days.push(getLocalDateKey(start))
		bounds.push(start.toISOString())
	}
	bounds.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString())
	return { days: days.join(','), bounds: bounds.join(',') }
}

/** The plan with one pick moved from one place to another. */
export const movePick = (plan, from, to) => {
	if (from === to || from < 0 || to < 0 || from >= plan.length || to >= plan.length) return plan
	const next = [...plan]
	const [moved] = next.splice(from, 1)
	next.splice(to, 0, moved)
	return next
}

/** Seconds tracked today so far: the finished time plus the running timer's part of today. */
export const liveSeconds = (finished, running, dayStart, now = Date.now()) => {
	if (!running) return finished
	const start = Math.max(new Date(running.startedAt).getTime(), new Date(dayStart).getTime())
	return finished + Math.max(0, Math.floor((now - start) / 1000))
}

/** How far the day is towards its time goal, from 0 to 1; 0 when there is no goal. */
export const goalShare = (seconds, goalMinutes) => (goalMinutes > 0 ? Math.min(1, seconds / (goalMinutes * 60)) : 0)

/** The plan's open picks, to carry over to tomorrow. */
export const openPicks = (plan, rows) => {
	const done = new Set(rows.filter((row) => row.isDone).map(rowKey))
	const known = new Set(rows.map(rowKey))
	return plan.filter((entry) => known.has(entryKey(entry)) && !done.has(entryKey(entry)))
}
