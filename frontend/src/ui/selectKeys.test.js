import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { movedIndex, typeaheadIndex } from './selectKeys.js'

const labels = ['Сделать', 'В работе', 'Готово', 'Совсем потом', 'Backlog']

describe('select type-ahead', () => {
	it('finds the first option starting with the letters typed', () => {
		assert.equal(typeaheadIndex(labels, 'г'), 2)
		assert.equal(typeaheadIndex(labels, 'b'), 4)
		assert.equal(typeaheadIndex(labels, 'сов', 0), 3)
	})

	it('cycles through options with one repeated letter', () => {
		assert.equal(typeaheadIndex(labels, 'с', 0), 3)
		assert.equal(typeaheadIndex(labels, 'сс', 3), 0)
	})

	it('keeps the current option while more letters still match it', () => {
		assert.equal(typeaheadIndex(labels, 'сд', 0), 0)
	})

	it('returns -1 when nothing matches', () => {
		assert.equal(typeaheadIndex(labels, 'x'), -1)
		assert.equal(typeaheadIndex([], 'a'), -1)
		assert.equal(typeaheadIndex(labels, ''), -1)
	})
})

describe('select keys', () => {
	it('moves within the list without wrapping', () => {
		assert.equal(movedIndex('ArrowDown', 1, 5), 2)
		assert.equal(movedIndex('ArrowDown', 4, 5), 4)
		assert.equal(movedIndex('ArrowUp', 0, 5), 0)
		assert.equal(movedIndex('ArrowUp', -1, 5), 4)
		assert.equal(movedIndex('Home', 3, 5), 0)
		assert.equal(movedIndex('End', 0, 5), 4)
		assert.equal(movedIndex('PageDown', 0, 20), 8)
		assert.equal(movedIndex('PageUp', 3, 20), 0)
	})

	it('ignores other keys and empty lists', () => {
		assert.equal(movedIndex('a', 0, 5), null)
		assert.equal(movedIndex('ArrowDown', 0, 0), null)
	})
})
