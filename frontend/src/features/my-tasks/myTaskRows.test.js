import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { myTaskRows, withItem } from './myTaskRows.js'

const card = (fields) => ({ _id: 'c1', title: 'Launch', priority: 'high', isDone: false, labels: ['web'], ...fields })

describe('My tasks rows', () => {
	it('lists my cards and my checklist items as rows of their own', () => {
		const rows = myTaskRows([card({ assigned: true, myItems: [{ _id: 'i1', text: 'Write notes', dueDate: '2026-06-01T00:00:00.000Z', completed: false }] })])
		assert.deepEqual(rows.map((row) => [row.kind, row._id, row.title]), [['card', 'c1', 'Launch'], ['item', 'c1:i1', 'Write notes']])
		const item = rows[1]
		assert.equal(item.parentTitle, 'Launch')
		assert.equal(item.taskId, 'c1')
		assert.equal(item.dueDate, '2026-06-01T00:00:00.000Z')
		assert.equal(item.priority, 'none')
	})

	it('leaves out a card that is only there for its item, and keeps cards from older servers', () => {
		assert.deepEqual(myTaskRows([card({ assigned: false, myItems: [{ _id: 'i1', text: 'Proofread' }] })]).map((row) => row.kind), ['item'])
		assert.deepEqual(myTaskRows([card({})]).map((row) => row.kind), ['card'])
	})

	it('an item is done when ticked or when its card is finished', () => {
		const [, ticked] = myTaskRows([card({ myItems: [{ _id: 'i1', text: 'A', completed: true }] })])
		const [, onDoneCard] = myTaskRows([card({ isDone: true, myItems: [{ _id: 'i1', text: 'A', completed: false }] })])
		assert.equal(ticked.isDone, true)
		assert.equal(onDoneCard.isDone, true)
	})

	it('changes one item', () => {
		const tasks = [card({ myItems: [{ _id: 'i1', text: 'A', completed: false }, { _id: 'i2', text: 'B', completed: false }] })]
		assert.deepEqual(withItem(tasks, 'c1', 'i2', { completed: true })[0].myItems.map((item) => item.completed), [false, true])
	})
})
