import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cardsVersion, descriptionText, hasDescription, withoutDescription } from './cardDescription.js'

describe('card descriptions', () => {
	it('reads the words of rich text', () => {
		assert.equal(descriptionText('<p>Steps&nbsp;<strong>a &amp; b</strong></p><ul><li>one</li><li>two</li></ul>'), 'Steps a & b one two')
		assert.equal(descriptionText(undefined), '')
	})

	it('knows whether a card has one, from the board or from its text', () => {
		assert.equal(hasDescription({ hasDescription: true }), true)
		assert.equal(hasDescription({ hasDescription: false, description: '<p>old</p>' }), false)
		assert.equal(hasDescription({ description: '<p>text</p>' }), true)
		assert.equal(hasDescription({ description: '<p> </p>' }), false)
		assert.equal(hasDescription({}), false)
	})

	it('notices cards added, removed or edited', () => {
		const columns = [{ tasks: [{ updatedAt: '2026-12-01T10:00:00.000Z' }, { updatedAt: '2026-12-02T10:00:00.000Z' }] }, { tasks: [] }]
		assert.equal(cardsVersion(columns), '2:2026-12-02T10:00:00.000Z')
		assert.notEqual(cardsVersion([{ tasks: [{ updatedAt: '2026-12-03T10:00:00.000Z' }] }]), cardsVersion(columns))
		assert.equal(cardsVersion([]), '0:')
	})

	it('keeps only whether there is a description on the board', () => {
		assert.deepEqual(withoutDescription({ title: 'x' }), { title: 'x' })
		assert.deepEqual(withoutDescription({ description: '<p>hi</p>', title: 'x' }), { title: 'x', hasDescription: true })
		assert.deepEqual(withoutDescription({ description: '' }), { hasDescription: false })
		const fields = { assignees: ['u1'] }
		assert.notEqual(withoutDescription(fields), fields)
	})
})
