import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { sessionCookie } from './helpers.js'
import { after, before, beforeEach, describe, it } from 'node:test'

import { app } from '../index.js'
import Board from '../models/board.model.js'
import BoardMember from '../models/boardMember.model.js'
import Column from '../models/column.model.js'
import Task from '../models/task.model.js'
import TaskActivity from '../models/taskActivity.model.js'
import User from '../models/user.model.js'
import { boardCard, descriptionText } from '../services/taskEvents.service.js'

let mongoServer
const api = (method, path, user) => request(app)[method](`/api/board${path}`).set('Cookie', sessionCookie(user._id))

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `payload-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, TaskActivity, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const LONG = `<p>${'Шаги воспроизведения, '.repeat(200)}<strong>конец</strong></p>`

const setup = async () => {
	const owner = await User.create({ email: 'owner@example.com', name: 'Owner', emailVerified: true, profileSetup: true, emailFrequency: 'never' })
	const member = await User.create({ email: 'member@example.com', name: 'Member', emailVerified: true, profileSetup: true, emailFrequency: 'never' })
	const stranger = await User.create({ email: 'stranger@example.com', name: 'Stranger', emailVerified: true, profileSetup: true, emailFrequency: 'never' })
	const board = await Board.create({ name: 'Launch', createdBy: owner._id })
	await BoardMember.create({ board: board._id, user: owner._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
	const todo = await Column.create({ board: board._id, title: 'To do', position: 0 })
	const written = await Task.create({ column: todo._id, title: 'Written', position: 0, description: LONG })
	const blank = await Task.create({ column: todo._id, title: 'Blank', position: 1, description: '<p> </p>' })
	return { owner, member, stranger, board, todo, written, blank }
}

describe('light board payload', () => {
	it('loads the board without descriptions, keeping whether a card has one', async () => {
		const { member, board } = await setup()
		const response = await api('get', `/boards/${board._id}/content`, member)
		assert.equal(response.status, 200)
		const [written, blank] = response.body[0].tasks
		assert.equal(written.title, 'Written')
		assert.equal(written.description, undefined)
		assert.equal(written.hasDescription, true)
		assert.equal(blank.hasDescription, false)
		assert.equal(written.__v, undefined)
		assert.ok(!JSON.stringify(response.body).includes('Шаги воспроизведения'))
		// Everything else the card face shows is still there.
		assert.equal(written.commentCount, 0)
		assert.deepEqual(written.runningTimers, [])
	})

	it('gives an open card its full description, only to people on the board', async () => {
		const { member, stranger, written } = await setup()
		const response = await api('get', `/tasks/${written._id}`, member)
		assert.equal(response.status, 200)
		assert.equal(response.body.description, LONG)
		assert.equal(response.body.commentCount, 0)
		assert.equal((await api('get', `/tasks/${written._id}`, stranger)).status, 404)
		assert.equal((await api('get', '/tasks/not-an-id', member)).status, 400)
		assert.equal((await api('get', `/tasks/${new mongoose.Types.ObjectId()}`, member)).status, 404)
	})

	it('answers card changes with the light card, and the saved text is there when the card opens', async () => {
		const { member, todo, blank } = await setup()
		const created = await api('post', `/columns/${todo._id}/task`, member).send({ title: 'New', description: '<p>Hello</p>' })
		assert.equal(created.status, 201)
		assert.equal(created.body.description, undefined)
		assert.equal(created.body.hasDescription, true)

		const patched = await api('patch', `/tasks/${blank._id}`, member).send({ description: '<p>Now <em>written</em></p>' })
		assert.equal(patched.status, 200)
		assert.equal(patched.body.description, undefined)
		assert.equal(patched.body.hasDescription, true)
		assert.equal((await api('get', `/tasks/${blank._id}`, member)).body.description, '<p>Now <em>written</em></p>')

		const cleared = await api('patch', `/tasks/${blank._id}`, member).send({ description: '' })
		assert.equal(cleared.body.hasDescription, false)
	})

	it('copies keep the description, answered light', async () => {
		const { member, todo, written } = await setup()
		const copy = await api('post', `/tasks/${written._id}/copy`, member).send({ column: todo._id.toString(), title: 'Copy' })
		assert.equal(copy.status, 201)
		assert.equal(copy.body.description, undefined)
		assert.equal(copy.body.hasDescription, true)
		assert.equal((await Task.findById(copy.body._id)).description, LONG)
	})

	it('gives the board search the plain text of descriptions, only to people on the board', async () => {
		const { member, stranger, board, written, blank } = await setup()
		const response = await api('get', `/boards/${board._id}/card-text`, member)
		assert.equal(response.status, 200)
		assert.ok(response.body[written._id.toString()].endsWith('конец'))
		assert.ok(!response.body[written._id.toString()].includes('<'))
		assert.equal(response.body[blank._id.toString()], undefined)
		assert.equal((await api('get', `/boards/${board._id}/card-text`, stranger)).status, 403)
	})
})

describe('card text helpers', () => {
	it('turns rich text into words', () => {
		assert.equal(descriptionText('<p>Шаги&nbsp;<strong>a &amp; b</strong></p><ul><li>one</li><li>two</li></ul>'), 'Шаги a & b one two')
		assert.equal(descriptionText(null), '')
	})

	it('leaves the description and server-only fields off a board card', () => {
		const card = boardCard({ _id: 'x', title: 'T', description: '<p>a</p>', __v: 3, clientId: 'c', dueReminderSentAt: new Date(), startReminderSentAt: null, labels: ['bug'] })
		assert.deepEqual(card, { _id: 'x', title: 'T', labels: ['bug'], hasDescription: true })
		assert.equal(boardCard(null), null)
	})
})
