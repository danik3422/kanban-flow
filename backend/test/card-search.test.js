import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { after, before, beforeEach, describe, it } from 'node:test'

import { app } from '../index.js'
import Board from '../models/board.model.js'
import BoardMember from '../models/boardMember.model.js'
import Column from '../models/column.model.js'
import Task from '../models/task.model.js'
import User from '../models/user.model.js'
import { sessionCookie } from './helpers.js'

let mongoServer
const search = (user, q) => request(app).get('/api/board/search/cards').query({ q }).set('Cookie', sessionCookie(user._id))

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `card-search-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const setup = async () => {
	const me = await User.create({ email: 'me@example.com', name: 'Me', emailVerified: true, profileSetup: true })
	const other = await User.create({ email: 'other@example.com', name: 'Other', emailVerified: true, profileSetup: true })
	const mine = await Board.create({ name: 'Launch', createdBy: me._id })
	const shared = await Board.create({ name: 'Shared', createdBy: other._id })
	const theirs = await Board.create({ name: 'Private', createdBy: other._id })
	await BoardMember.create({ board: mine._id, user: me._id, role: 'admin' })
	await BoardMember.create({ board: shared._id, user: me._id, role: 'member' })
	const todo = await Column.create({ title: 'To do', board: mine._id, position: 0 })
	const done = await Column.create({ title: 'Done', board: mine._id, position: 1 })
	const sharedList = await Column.create({ title: 'Ideas', board: shared._id, position: 0 })
	const privateList = await Column.create({ title: 'Secret', board: theirs._id, position: 0 })
	return { me, other, mine, shared, todo, done, sharedList, privateList }
}

describe('card search', () => {
	it('finds cards by title or label on every board I can open', async () => {
		const { me, mine, shared, todo, done, sharedList } = await setup()
		await Task.create({ title: 'Write release notes', column: todo._id, position: 0 })
		await Task.create({ title: 'Ship', labels: ['release'], column: done._id, position: 0 })
		await Task.create({ title: 'Release party', column: sharedList._id, position: 0 })
		await Task.create({ title: 'Unrelated', column: todo._id, position: 1 })

		const response = await search(me, 'RELEASE')
		assert.equal(response.status, 200)
		assert.deepEqual(response.body.map((card) => card.title).sort(), ['Release party', 'Ship', 'Write release notes'])
		const ship = response.body.find((card) => card.title === 'Ship')
		assert.equal(ship.boardId, mine._id.toString())
		assert.equal(ship.boardName, 'Launch')
		assert.equal(ship.columnTitle, 'Done')
		assert.equal(ship.isDone, true)
		assert.equal(response.body.find((card) => card.title === 'Release party').boardName, shared.name)
	})

	it('leaves out boards I am not on and archived cards', async () => {
		const { me, todo, privateList } = await setup()
		await Task.create({ title: 'Secret plan', column: privateList._id, position: 0 })
		await Task.create({ title: 'Old plan', column: todo._id, position: 0, archivedAt: new Date() })

		const response = await search(me, 'plan')
		assert.equal(response.status, 200)
		assert.deepEqual(response.body, [])
	})

	it('needs two characters and treats the text literally', async () => {
		const { me, todo } = await setup()
		await Task.create({ title: 'a', column: todo._id, position: 0 })
		await Task.create({ title: 'Cost (draft)', column: todo._id, position: 1 })

		assert.deepEqual((await search(me, 'a')).body, [])
		const response = await search(me, '(draft')
		assert.deepEqual(response.body.map((card) => card.title), ['Cost (draft)'])
	})

	it('needs a signed-in person', async () => {
		const response = await request(app).get('/api/board/search/cards').query({ q: 'plan' })
		assert.equal(response.status, 401)
	})
})
