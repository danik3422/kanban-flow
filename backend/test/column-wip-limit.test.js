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
const api = (method, path, user) => request(app)[method](`/api/board${path}`).set('Cookie', sessionCookie(user._id))

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `wip-limit-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const setup = async () => {
	const owner = await User.create({ email: 'owner@example.com', name: 'Owner', emailVerified: true, profileSetup: true })
	const member = await User.create({ email: 'member@example.com', name: 'Member', emailVerified: true, profileSetup: true })
	const board = await Board.create({ name: 'Flow', createdBy: owner._id })
	await BoardMember.create({ board: board._id, user: owner._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
	const doing = await Column.create({ title: 'Doing', board: board._id, position: 0 })
	return { owner, member, board, doing }
}

describe('list card limits', () => {
	it('an admin sets and clears the limit', async () => {
		const { owner, doing } = await setup()
		const set = await api('patch', `/columns/${doing._id}`, owner).send({ wipLimit: 3 })
		assert.equal(set.status, 200)
		assert.equal(set.body.wipLimit, 3)
		assert.equal((await Column.findById(doing._id)).wipLimit, 3)

		const cleared = await api('patch', `/columns/${doing._id}`, owner).send({ wipLimit: null })
		assert.equal(cleared.status, 200)
		assert.equal((await Column.findById(doing._id)).wipLimit, null)
	})

	it('refuses limits that are not whole numbers from 1 to 999', async () => {
		const { owner, doing } = await setup()
		for (const wipLimit of [0, 1000, 2.5, '3']) {
			const response = await api('patch', `/columns/${doing._id}`, owner).send({ wipLimit })
			assert.equal(response.status, 400, `accepted ${wipLimit}`)
		}
		assert.equal((await Column.findById(doing._id)).wipLimit, null)
	})

	it('only admins change it', async () => {
		const { member, doing } = await setup()
		const response = await api('patch', `/columns/${doing._id}`, member).send({ wipLimit: 2 })
		assert.equal(response.status, 403)
	})

	it('is a guide, not a wall: cards still land in a full list', async () => {
		const { member, doing } = await setup()
		await Column.updateOne({ _id: doing._id }, { wipLimit: 1 })
		await Task.create({ title: 'First', column: doing._id, position: 0 })
		const response = await api('post', `/columns/${doing._id}/task`, member).send({ title: 'Second' })
		assert.equal(response.status, 201)
	})

	it('travels with a copied list, a copied board and the board file', async () => {
		const { owner, board, doing } = await setup()
		await Column.updateOne({ _id: doing._id }, { wipLimit: 4 })

		const copied = await api('post', `/columns/${doing._id}/copy`, owner).send({ title: 'Doing again' })
		assert.equal(copied.status, 201)
		assert.equal((await Column.findOne({ title: 'Doing again' })).wipLimit, 4)

		const boardCopy = await api('post', `/boards/${board._id}/copy`, owner).send({ name: 'Flow 2' })
		assert.equal(boardCopy.status, 201)
		assert.equal((await Column.findOne({ board: boardCopy.body._id, title: 'Doing' })).wipLimit, 4)

		const file = JSON.parse((await api('get', `/boards/${board._id}/export`, owner)).text)
		assert.equal(file.columns.find((column) => column.title === 'Doing').wipLimit, 4)

		const imported = await api('post', '/boards/import', owner).send({ name: 'Back', source: 'kanbanhub', columns: [{ title: 'Doing', wipLimit: 4, cards: [] }] })
		assert.equal(imported.status, 201)
		assert.equal((await Column.findOne({ board: imported.body._id })).wipLimit, 4)
	})
})
