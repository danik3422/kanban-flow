import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clock, dayRange, dueRows, durationParts, FOCUS_LIMIT, goalShare, liveSeconds, movePick, nextDayKey, openPicks, partOfDay, planRows, progressOf, rowKey, suggestions, togglePlan, weekRange } from './focusModel.js'

const TODAY = '2026-12-13'
const card = (id, fields = {}) => ({ _id: id, kind: 'card', title: id, isDone: false, priority: 'none', dueDate: null, ...fields })
const item = (taskId, itemId, fields = {}) => ({ _id: `${taskId}:${itemId}`, kind: 'item', taskId, itemId, title: itemId, isDone: false, priority: 'none', dueDate: null, ...fields })

describe('today\'s focus', () => {
	it('gives the local day with its start and end', () => {
		const range = dayRange(new Date(2026, 11, 13, 15, 30))
		assert.equal(range.day, TODAY)
		assert.equal(new Date(range.to) - new Date(range.from), 24 * 3600 * 1000)
		assert.equal(new Date(range.from).getHours(), 0)
	})

	it('names the part of the day', () => {
		assert.equal(partOfDay(8), 'morning')
		assert.equal(partOfDay(13), 'afternoon')
		assert.equal(partOfDay(19), 'evening')
		assert.equal(partOfDay(2), 'evening')
	})

	it('splits open rows into overdue and due today, most urgent first', () => {
		const rows = [
			card('a', { dueDate: '2026-12-13T00:00:00.000Z', priority: 'low' }),
			card('b', { dueDate: '2026-12-13T00:00:00.000Z', priority: 'urgent' }),
			card('c', { dueDate: '2026-12-10T00:00:00.000Z' }),
			card('d', { dueDate: '2026-12-14T00:00:00.000Z' }),
			card('e', { dueDate: '2026-12-12T00:00:00.000Z', isDone: true }),
			item('a', 'i1', { dueDate: '2026-12-13T00:00:00.000Z' }),
		]
		const { overdue, today } = dueRows(rows, TODAY)
		assert.deepEqual(overdue.map((row) => row._id), ['c'])
		assert.deepEqual(today.map((row) => row._id), ['b', 'a', 'a:i1'])
	})

	it('picks and unpicks rows up to five, cards and items apart', () => {
		let plan = []
		plan = togglePlan(plan, card('a'))
		plan = togglePlan(plan, item('a', 'i1'))
		assert.deepEqual(plan, [{ task: 'a', item: null }, { task: 'a', item: 'i1' }])
		plan = togglePlan(plan, card('a'))
		assert.deepEqual(plan, [{ task: 'a', item: 'i1' }])
		for (const id of ['b', 'c', 'd', 'e', 'f']) plan = togglePlan(plan, card(id))
		assert.equal(plan.length, FOCUS_LIMIT)
		assert.ok(!plan.some((entry) => entry.task === 'f'))
	})

	it('shows picks in their order and drops ones that are gone', () => {
		const rows = [card('a'), card('b'), item('b', 'i1')]
		const shown = planRows([{ task: 'b', item: 'i1' }, { task: 'x', item: null }, { task: 'a', item: null }], rows)
		assert.deepEqual(shown.map(rowKey), ['b:i1', 'a'])
	})

	it('suggests due rows, then urgent ones without a date, never twice or once picked', () => {
		const rows = [
			card('late', { dueDate: '2026-12-01T00:00:00.000Z' }),
			card('now', { dueDate: '2026-12-13T00:00:00.000Z' }),
			card('big', { priority: 'urgent' }),
			card('small', { priority: 'low' }),
			card('soon', { dueDate: '2026-12-20T00:00:00.000Z', priority: 'urgent' }),
		]
		assert.deepEqual(suggestions(rows, [{ task: 'now', item: null }], TODAY).map((row) => row._id), ['late', 'big'])
	})

	it('counts progress and formats time', () => {
		assert.deepEqual(progressOf([card('a', { isDone: true }), card('b')]), { done: 1, total: 2 })
		assert.deepEqual(durationParts(3900), { hours: 1, minutes: 5 })
		assert.equal(clock(65), '1:05')
		assert.equal(clock(3725), '1:02:05')
	})
})

describe('focus extras', () => {
	it('names tomorrow across a month end', () => {
		assert.equal(nextDayKey(new Date(2026, 11, 31, 20)), '2027-01-01')
	})

	it('gives seven days with eight bounds', () => {
		const { days, bounds } = weekRange(new Date(2026, 11, 13, 15))
		assert.deepEqual(days.split(','), ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
		const moments = bounds.split(',').map((value) => new Date(value))
		assert.equal(moments.length, 8)
		assert.equal(moments[0].getDate(), 7)
		assert.equal(moments[7].getDate(), 14)
	})

	it('moves a pick and ignores moves out of range', () => {
		const plan = [{ task: 'a' }, { task: 'b' }, { task: 'c' }]
		assert.deepEqual(movePick(plan, 0, 2).map((entry) => entry.task), ['b', 'c', 'a'])
		assert.deepEqual(movePick(plan, 2, 0).map((entry) => entry.task), ['c', 'a', 'b'])
		assert.equal(movePick(plan, 0, 3), plan)
		assert.equal(movePick(plan, 1, 1), plan)
	})

	it('adds only today’s part of a running timer', () => {
		const dayStart = new Date(2026, 11, 13).toISOString()
		const now = new Date(2026, 11, 13, 0, 30).getTime()
		assert.equal(liveSeconds(600, null, dayStart, now), 600)
		assert.equal(liveSeconds(600, { startedAt: new Date(2026, 11, 12, 23, 0).toISOString() }, dayStart, now), 600 + 1800)
		assert.equal(liveSeconds(0, { startedAt: new Date(2026, 11, 13, 0, 20).toISOString() }, dayStart, now), 600)
	})

	it('measures the goal and caps it at full', () => {
		assert.equal(goalShare(3600, 0), 0)
		assert.equal(goalShare(3600, 120), 0.5)
		assert.equal(goalShare(9000, 120), 1)
	})

	it('carries only open picks that still exist', () => {
		const rows = [
			{ kind: 'card', _id: 'a', isDone: false },
			{ kind: 'card', _id: 'b', isDone: true },
			{ kind: 'item', taskId: 'a', itemId: 'i', isDone: false },
		]
		const plan = [{ task: 'a', item: null }, { task: 'b', item: null }, { task: 'a', item: 'i' }, { task: 'gone', item: null }]
		assert.deepEqual(openPicks(plan, rows), [{ task: 'a', item: null }, { task: 'a', item: 'i' }])
	})
})
