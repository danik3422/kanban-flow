import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardAdminsOf, boardPeopleOf, isWatching } from './boardPeople.js'

const members = [
	{ role: 'admin', user: { _id: 'u1', name: 'Olena', email: 'o@x.com' } },
	{ role: 'member', user: { _id: 'u2', email: 'max@x.com' } },
	{ role: 'admin', user: { _id: 'u3', name: 'Ira' } },
	{ role: 'member', user: null },
]

describe('board people', () => {
	it('names everyone, marks the owner, me and who is online', () => {
		const people = boardPeopleOf(members, { ownerId: 'u2', meId: 'u1', presence: { u3: 'online', u1: 'away' } })
		assert.equal(people.length, 3)
		assert.deepEqual(people.map((person) => [person.name, person.role, person.isMe, person.status]), [
			['Olena', 'admin', true, undefined],
			['max@x.com', 'owner', false, undefined],
			['Ira', 'admin', false, 'online'],
		])
	})

	it('lists admins and the creator', () => {
		assert.deepEqual(boardAdminsOf(members, 'u2').map((user) => user._id), ['u1', 'u2', 'u3'])
	})

	it('knows who watches a list', () => {
		assert.equal(isWatching({ watchers: ['u1'] }, 'u1'), true)
		assert.equal(isWatching({ watchers: ['u1'] }, 'u2'), false)
		assert.equal(isWatching(undefined, 'u1'), false)
	})
})
