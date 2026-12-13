import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clock, dayRange, dueRows, durationParts, FOCUS_LIMIT, partOfDay, planRows, progressOf, rowKey, suggestions, togglePlan } from './focusModel.js'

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
