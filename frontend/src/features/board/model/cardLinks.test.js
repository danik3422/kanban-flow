import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { blockersOf, canWaitFor, cardIndex, dependentsOf, isCardBlocked } from './cardLinks.js'

const board = (lists) => lists.map(([id, tasks], position) => ({ _id: id, position, tasks }))
const card = (id, fields = {}) => ({ _id: id, title: id, blockedBy: [], ...fields })

describe('card links', () => {
	it('blocks a card while a card it waits for is open', () => {
		const design = card('design')
		const build = card('build', { blockedBy: ['design'] })
		const columns = board([['todo', [design, build]], ['done', []]])
		assert.equal(isCardBlocked(build, cardIndex(columns)), true)
		assert.equal(isCardBlocked(design, cardIndex(columns)), false)
	})

	it('frees it when the other card is ticked or reaches the last list', () => {
		const build = card('build', { blockedBy: ['design'] })
		const ticked = board([['todo', [card('design', { completed: true }), build]], ['done', []]])
		assert.equal(isCardBlocked(build, cardIndex(ticked)), false)
		const moved = board([['todo', [build]], ['done', [card('design')]]])
		assert.equal(isCardBlocked(build, cardIndex(moved)), false)
	})

	it('a single list is not a "done" list, and missing cards do not block', () => {
		const build = card('build', { blockedBy: ['design', 'gone'] })
		const single = board([['todo', [card('design'), build]]])
		assert.equal(isCardBlocked(build, cardIndex(single)), true)
		assert.deepEqual(blockersOf(build, cardIndex(single)).map((entry) => entry.task._id), ['design'])
		const onlyGone = card('ship', { blockedBy: ['gone'] })
		assert.equal(isCardBlocked(onlyGone, cardIndex(board([['todo', [onlyGone]]]))), false)
	})

	it('finds the cards waiting for one', () => {
		const columns = board([['todo', [card('design'), card('build', { blockedBy: ['design'] }), card('ship', { blockedBy: ['design', 'build'] })]]])
		assert.deepEqual(dependentsOf('design', cardIndex(columns)).map((entry) => entry.task._id), ['build', 'ship'])
	})

	it('refuses itself, a repeat and circles', () => {
		const columns = board([['todo', [card('a'), card('b', { blockedBy: ['a'] }), card('c', { blockedBy: ['b'] })]]])
		const index = cardIndex(columns)
		assert.equal(canWaitFor('a', 'a', index), false)
		assert.equal(canWaitFor('b', 'a', index), false)
		assert.equal(canWaitFor('a', 'c', index), false)
		assert.equal(canWaitFor('c', 'a', index), true)
	})
})
