import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { assigneeIds, bulkPatch, peopleOnCards, selectedTasks, toggleSelected } from './bulkCards.js'

const columns = [
	{ _id: 'todo', tasks: [{ _id: 'a', assignees: [{ _id: 'u1', name: 'Olena' }] }, { _id: 'b', assignees: ['u2'] }] },
	{ _id: 'done', tasks: [{ _id: 'c', assignees: [] }] },
]
const people = [{ _id: 'u1', name: 'Olena' }, { _id: 'u2', name: 'Max' }, { _id: 'u3', name: 'Ira' }]

describe('bulk card helpers', () => {
	it('read people from populated cards and from bare ids', () => {
		assert.deepEqual(assigneeIds(columns[0].tasks[0]), ['u1'])
		assert.deepEqual(assigneeIds(columns[0].tasks[1]), ['u2'])
		assert.deepEqual(assigneeIds({}), [])
	})

	it('skip cards a change leaves as they are', () => {
		const tasks = columns.flatMap((column) => column.tasks)
		const changes = bulkPatch(tasks, (task) => (assigneeIds(task).includes('u1') ? null : { assignees: [...assigneeIds(task), 'u1'] }))
		assert.deepEqual(changes.map(({ task }) => task._id), ['b', 'c'])
		assert.deepEqual(changes[0].fields, { assignees: ['u2', 'u1'] })
	})

	it('toggle a card in and out of the selection', () => {
		assert.deepEqual(toggleSelected(['a'], 'b'), ['a', 'b'])
		assert.deepEqual(toggleSelected(['a', 'b'], 'a'), ['b'])
	})

	it('give the selected cards in board order and forget the ones that are gone', () => {
		assert.deepEqual(selectedTasks(columns, ['c', 'gone', 'a']).map((task) => task._id), ['a', 'c'])
		assert.deepEqual(selectedTasks(columns, []), [])
	})

	it('list only people who are on one of the cards', () => {
		const tasks = selectedTasks(columns, ['a', 'b'])
		assert.deepEqual(peopleOnCards(tasks, people).map((person) => person.name), ['Olena', 'Max'])
	})
})
