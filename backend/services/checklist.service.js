import { notifyTaskAssignees } from './taskEvents.service.js'

// Checklist items as small tasks: each can have someone to do it and a day it is due.

const DAY = 24 * 60 * 60 * 1000
const idOf = (value) => (value ? (value._id || value).toString() : null)
const timeOf = (value) => (value ? new Date(value).getTime() : null)

/** A reminder already sent still counts only while the item keeps its person and date. */
const keptReminder = (known, assignee, dueDate) => (known?.reminderSentAt
	&& idOf(known.assignee) === idOf(assignee)
	&& timeOf(known.dueDate) === timeOf(dueDate)
	? known.reminderSentAt
	: null)

/**
 * The checklist a save asks for, keeping each item's person and date when the request
 * leaves them out (an older app sends only text and ticks, and must not clear them).
 */
export const mergeChecklist = (current, incoming) => {
	const byId = new Map((current || []).map((item) => [item._id?.toString(), item]))
	return incoming.map((item) => {
		const known = item._id ? byId.get(item._id.toString()) : null
		const assignee = item.assignee !== undefined ? item.assignee || null : known?.assignee || null
		const dueDate = item.dueDate !== undefined ? item.dueDate || null : known?.dueDate || null
		return {
			...(item._id && { _id: item._id }),
			text: item.text,
			completed: Boolean(item.completed),
			assignee,
			dueDate,
			reminderSentAt: keptReminder(known, assignee, dueDate),
		}
	})
}

/** Everyone a checklist names, without duplicates. */
export const checklistAssigneeIds = (items) => [...new Set((items || []).map((item) => idOf(item.assignee)).filter(Boolean))]

/** Items that got a new person: [{ item, userId }]. */
export const newlyAssignedItems = (before, after) => {
	const previous = new Map((before || []).map((item) => [item._id?.toString(), idOf(item.assignee)]))
	return (after || [])
		.filter((item) => item.assignee && previous.get(item._id?.toString()) !== idOf(item.assignee))
		.map((item) => ({ item, userId: idOf(item.assignee) }))
}

/** Tells each person about the item they were given (never about their own choice). */
export const notifyItemAssignees = async ({ assigned, task, board, actorId }) => {
	for (const { item, userId } of assigned) {
		await notifyTaskAssignees({
			userIds: [userId],
			task,
			board,
			actorId,
			type: 'task_item_assigned',
			title: 'A checklist item for you',
			message: `You were given “${item.text}” on “${task.title}”.`,
			details: { comment: item.text, ...(item.dueDate && { dueDate: item.dueDate }) },
		})
	}
}

/**
 * A copy of a checklist for a new card. people: keep who does each item; dates: keep (or
 * shift by shiftDays) their due dates; ticks: keep what is ticked.
 */
export const copyChecklist = (items, { people = true, dates = true, ticks = true, shiftDays = 0 } = {}) =>
	(items || []).map((item) => ({
		text: item.text,
		completed: ticks ? Boolean(item.completed) : false,
		assignee: people ? item.assignee || null : null,
		dueDate: dates && item.dueDate ? new Date(new Date(item.dueDate).getTime() + shiftDays * DAY) : null,
	}))
