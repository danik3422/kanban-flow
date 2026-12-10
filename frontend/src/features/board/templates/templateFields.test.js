import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cardFieldsFrom } from './templateFields.js'

describe('cards from templates', () => {
	it('copies the content and starts the checklist over', () => {
		const fields = cardFieldsFrom({
			_id: 't1',
			name: 'Bug',
			title: 'Bug report',
			description: '<p>Steps</p>',
			labels: ['bug'],
			checklist: [{ _id: 'c1', text: 'Reproduce' }],
			priority: 'high',
			estimateMinutes: 30,
			createdBy: 'u1',
		})
		assert.deepEqual(fields, {
			description: '<p>Steps</p>',
			labels: ['bug'],
			checklist: [{ text: 'Reproduce', completed: false }],
			priority: 'high',
			estimateMinutes: 30,
		})
	})

	it('fills gaps in an older template', () => {
		assert.deepEqual(cardFieldsFrom({ title: 'Plain' }), { description: '', labels: [], checklist: [], priority: 'none', estimateMinutes: 0 })
	})
})
