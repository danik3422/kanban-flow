import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dependencyMap, pathOf } from './dependencyMap.js'

const card = (id, blockedBy = [], fields = {}) => ({ _id: id, title: id, blockedBy, ...fields })
const board = (todo, done = []) => [
	{ _id: 'todo', position: 0, tasks: todo },
	{ _id: 'done', position: 1, tasks: done },
]

describe('dependency map', () => {
	it('lays chains out left to right and leaves unlinked cards off', () => {
		// design → api → app; design → copy; alone has no links
		const map = dependencyMap(board([card('design'), card('api', ['design']), card('app', ['api']), card('copy', ['design']), card('alone')]))
		const byId = Object.fromEntries(map.nodes.map((node) => [node.id, node]))
		assert.equal(byId.alone, undefined)
		assert.deepEqual([byId.design.layer, byId.api.layer, byId.app.layer, byId.copy.layer], [0, 1, 2, 1])
		assert.equal(map.longest, 3)
		assert.equal(map.edges.length, 3)
		assert.equal(map.chains.length, 1)
	})

	it('a card sits after the deepest card it waits for', () => {
		const map = dependencyMap(board([card('a'), card('b', ['a']), card('c', ['a', 'b'])]))
		assert.equal(map.nodes.find((node) => node.id === 'c').layer, 2)
	})

	it('marks blocked cards and counts what an open card holds', () => {
		const map = dependencyMap(board([card('a'), card('b', ['a']), card('c', ['b']), card('x', ['done1'])], [card('done1')]))
		const byId = Object.fromEntries(map.nodes.map((node) => [node.id, node]))
		assert.equal(byId.a.blocked, false)
		assert.equal(byId.b.blocked, true)
		assert.equal(byId.a.holds, 2)
		assert.equal(byId.x.blocked, false, 'its blocker is done')
		assert.equal(byId.done1.finished, true)
		assert.equal(byId.done1.holds, 0)
		assert.equal(map.waiting, 2)
		assert.deepEqual(map.edges.find((edge) => edge.to === 'x'), { from: 'done1', to: 'x', open: false })
	})

	it('stacks separate chains, the biggest first, without sharing rows', () => {
		const map = dependencyMap(board([card('p'), card('q', ['p']), card('a'), card('b', ['a']), card('c', ['a'])]))
		assert.equal(map.chains.length, 2)
		assert.deepEqual(map.chains[0].sort(), ['a', 'b', 'c'])
		const rows = map.nodes.map((node) => `${node.layer}:${node.row}`)
		assert.equal(new Set(rows).size, rows.length, 'no two cards in one spot')
		assert.equal(map.rows, 3)
	})

	it('ignores links to cards that left the board', () => {
		const map = dependencyMap(board([card('a', ['gone'])]))
		assert.equal(map.nodes.length, 0)
		assert.equal(map.longest, 0)
	})

	it('finds a card’s whole path', () => {
		const map = dependencyMap(board([card('a'), card('b', ['a']), card('c', ['b']), card('d', ['a']), card('p'), card('q', ['p'])]))
		assert.deepEqual([...pathOf('b', map)].sort(), ['a', 'b', 'c'])
		assert.deepEqual([...pathOf('q', map)].sort(), ['p', 'q'])
	})
})
