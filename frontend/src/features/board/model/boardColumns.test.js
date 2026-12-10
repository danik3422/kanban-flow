import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
	addColumn,
	addTask,
	applyColumnOrder,
	applyColumnSort,
	applyTaskUpdate,
	mergeColumn,
	removeColumn,
	removeTask,
	replaceTask,
	applyTaskOrder,
	restoreColumnOrder,
	setTaskCommentCount,
	setColumnTasks,
} from './boardColumns.js'

const board = () => [
	{
		_id: 'todo',
		position: 0,
		sortBy: 'custom',
		tasks: [
			{ _id: 'a', column: 'todo', title: 'Beta', position: 0 },
			{ _id: 'b', column: 'todo', title: 'Alpha', position: 1 },
		],
	},
	{ _id: 'done', position: 1, sortBy: 'name-alpha', tasks: [{ _id: 'c', column: 'done', title: 'Zed', position: 0 }] },
]
const ids = (columns) => columns.map((column) => `${column._id}:${column.tasks.map((task) => task._id).join('')}`)

describe('board column transitions', () => {
	it('adds a task once, in the column sort order', () => {
		const once = addTask(board(), { _id: 'd', column: 'done', title: 'Apple', position: 1 })
		assert.deepEqual(ids(once), ['todo:ab', 'done:dc'])
		assert.deepEqual(ids(addTask(once, { _id: 'd', column: 'done', title: 'Apple' })), ['todo:ab', 'done:dc'])
	})

	it('moves an updated task into its new column and out of the old one', () => {
		const moved = replaceTask(board(), { _id: 'a', column: 'done', title: 'Beta', position: 1 })
		assert.deepEqual(ids(moved), ['todo:b', 'done:ac'])
	})

	it('reorders a list from card ids, taking a card that moved in from another list', () => {
		const before = [
			{ _id: 'todo', tasks: [{ _id: 'a', title: 'A' }, { _id: 'b', title: 'B' }] },
			{ _id: 'done', tasks: [{ _id: 'c', title: 'C' }] },
		]
		const after = applyTaskOrder(before, 'done', ['a', 'c'])
		assert.deepEqual(after.map((column) => column.tasks.map((task) => task._id)), [['b'], ['a', 'c']])
		assert.equal(after[1].tasks[0].title, 'A', 'the card keeps everything the board knew about it')
		assert.equal(after[1].tasks[0].column, 'done')
		assert.equal(applyTaskOrder(before, 'done', ['zzz']), null, 'an unknown card asks for a reload')
	})

		it('puts lists back in their old order but keeps what they hold now', () => {
		const before = [{ _id: 'a', tasks: [] }, { _id: 'b', tasks: [] }]
		const now = [{ _id: 'b', tasks: [{ _id: 'new' }] }, { _id: 'a', tasks: [] }, { _id: 'c', tasks: [] }]
		const restored = restoreColumnOrder(now, before)
		assert.deepEqual(restored.map((column) => column._id), ['a', 'b', 'c'])
		assert.equal(restored[1].tasks[0]._id, 'new')
	})

		it('leaves lists a change does not touch as they were', () => {
		const before = [...board(), { _id: 'later', sortBy: 'custom', tasks: [{ _id: 'z', title: 'Z', column: 'later' }] }]
		const after = replaceTask(before, { _id: 'a', column: 'todo', title: 'Alpha 2' })
		assert.equal(after[2], before[2], 'an untouched list keeps its identity, so it does not re-render')
		assert.notEqual(after[0], before[0])
		const counted = setTaskCommentCount(before, 'z', 3)
		assert.equal(counted[0], before[0])
		assert.equal(counted[2].tasks[0].commentCount, 3)
	})

		it('removes a task from every column', () => {
		assert.deepEqual(ids(removeTask(board(), 'b')), ['todo:a', 'done:c'])
	})

	it('replaces a column task list using the column sort', () => {
		const next = setColumnTasks(board(), 'done', [
			{ _id: 'c', title: 'Zed' },
			{ _id: 'e', title: 'Ant' },
		])
		assert.deepEqual(ids(next), ['todo:ab', 'done:ec'])
	})

	it('merges column fields and re-sorts tasks when the sort changes', () => {
		assert.equal(mergeColumn(board(), { _id: 'todo', title: 'Doing' })[0].title, 'Doing')
		const sorted = applyColumnSort(board(), { _id: 'todo', sortBy: 'name-alpha' })
		assert.deepEqual(ids(sorted), ['todo:ba', 'done:c'])
		assert.equal(sorted[0].sortBy, 'name-alpha')
	})

	it('adds a column once by position and removes it', () => {
		const added = addColumn(board(), { _id: 'mid', position: 0.5 })
		assert.deepEqual(ids(added), ['todo:ab', 'mid:', 'done:c'])
		assert.equal(addColumn(added, { _id: 'mid', position: 0.5 }), added)
		assert.deepEqual(ids(removeColumn(added, 'mid')), ['todo:ab', 'done:c'])
	})

	it('reorders columns and keeps their loaded tasks', () => {
		const next = applyColumnOrder(board(), [{ _id: 'done', position: 0 }, { _id: 'todo', position: 1 }])
		assert.deepEqual(ids(next), ['done:c', 'todo:ab'])
	})

	it('replaces an edited task in place or appends it to a new column', () => {
		const inPlace = applyTaskUpdate(board(), { _id: 'a', title: 'Edited' }, 'todo')
		assert.equal(inPlace[0].tasks[0].title, 'Edited')
		assert.deepEqual(ids(applyTaskUpdate(board(), { _id: 'a' }, 'done')), ['todo:b', 'done:ca'])
	})
})
