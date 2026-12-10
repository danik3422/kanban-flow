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
import TaskActivity from '../models/taskActivity.model.js'
import TimeEntry from '../models/timeEntry.model.js'
import User from '../models/user.model.js'
import { sessionCookie } from './helpers.js'

let mongoServer
const download = (user) => request(app).get('/api/auth/account/export').set('Cookie', sessionCookie(user._id))

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `account-export-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, TaskActivity, TimeEntry, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const setup = async () => {
	const me = await User.create({ email: 'me@example.com', name: 'Me', password: 'hashed-secret', emailVerified: true, profileSetup: true, calendarTokenHash: 'calendar-secret' })
	const other = await User.create({ email: 'other@example.com', name: 'Other', emailVerified: true, profileSetup: true })
	const mine = await Board.create({ name: 'Home', createdBy: me._id, labels: [{ name: 'urgent', color: 'red' }] })
	const theirs = await Board.create({ name: 'Studio', createdBy: other._id })
	const unrelated = await Board.create({ name: 'Not mine', createdBy: other._id })
	await BoardMember.create({ board: mine._id, user: me._id, role: 'admin' })
	await BoardMember.create({ board: theirs._id, user: me._id, role: 'member' })
	const myList = await Column.create({ title: 'To do', board: mine._id, position: 0 })
	const theirList = await Column.create({ title: 'Ideas', board: theirs._id, position: 0 })
	const unrelatedList = await Column.create({ title: 'Hidden', board: unrelated._id, position: 0 })
	const myCard = await Task.create({
		title: 'Paint the fence',
		column: myList._id,
		position: 0,
		attachments: [
			{ kind: 'link', url: 'https://example.com/guide', name: 'Guide', addedBy: me._id },
			{ kind: 'image', url: 'https://res.cloudinary.com/demo/fence.png', name: 'fence.png', addedBy: me._id },
		],
	})
	const theirCard = await Task.create({ title: 'Logo ideas', column: theirList._id, position: 0 })
	const hiddenCard = await Task.create({ title: 'Secret', column: unrelatedList._id, position: 0 })
	await TaskActivity.create({ task: myCard._id, board: mine._id, user: me._id, type: 'comment', message: 'Blue paint' })
	await TaskActivity.create({ task: theirCard._id, board: theirs._id, user: me._id, type: 'comment', message: 'What about a fox?' })
	await TaskActivity.create({ task: theirCard._id, board: theirs._id, user: other._id, type: 'comment', message: 'Their own note' })
	await TaskActivity.create({ task: hiddenCard._id, board: unrelated._id, user: other._id, type: 'comment', message: 'Not for me' })
	await TimeEntry.create({ task: theirCard._id, board: theirs._id, user: me._id, startedAt: new Date('2026-03-02T09:00:00Z'), endedAt: new Date('2026-03-02T10:00:00Z'), seconds: 3600, note: 'Sketches' })
	await TimeEntry.create({ task: theirCard._id, board: theirs._id, user: other._id, startedAt: new Date(), seconds: 60 })
	return { me, other }
}

describe('download all my data', () => {
	it('holds the profile, my boards with pictures, and what I wrote elsewhere', async () => {
		const { me } = await setup()
		const response = await download(me)
		assert.equal(response.status, 200)
		assert.match(response.headers['content-disposition'], /attachment; filename="kanbanhub-data-\d{4}-\d{2}-\d{2}\.json"/)
		assert.equal(response.headers['cache-control'], 'no-store')
		const file = JSON.parse(response.text)

		assert.equal(file.format, 'kanbanhub-account')
		assert.equal(file.profile.email, 'me@example.com')
		assert.equal(file.boards.length, 1)
		const [home] = file.boards
		assert.equal(home.format, 'kanbanhub-board')
		assert.equal(home.name, 'Home')
		const [card] = home.columns[0].cards
		assert.deepEqual(card.attachments, [{ url: 'https://example.com/guide', name: 'Guide' }])
		assert.deepEqual(card.images, [{ url: 'https://res.cloudinary.com/demo/fence.png', name: 'fence.png' }])
		assert.deepEqual(card.comments.map((comment) => comment.text), ['Blue paint'])

		assert.deepEqual(file.sharedWithMe, [{ board: 'Studio', role: 'member', joinedAt: file.sharedWithMe[0].joinedAt }])
		assert.deepEqual(file.commentsOnOtherBoards.map(({ board, card: title, text }) => ({ board, title, text })), [{ board: 'Studio', title: 'Logo ideas', text: 'What about a fox?' }])
		assert.equal(file.timeEntries.length, 1)
		assert.equal(file.timeEntries[0].board, 'Studio')
		assert.equal(file.timeEntries[0].card, 'Logo ideas')
		assert.equal(file.timeEntries[0].seconds, 3600)
		assert.equal(file.timeEntries[0].note, 'Sketches')
	})

	it('never includes passwords, tokens or other people\'s private boards', async () => {
		const { me } = await setup()
		const text = (await download(me)).text
		for (const secret of ['hashed-secret', 'calendar-secret', 'Secret', 'Not for me', 'Their own note']) {
			assert.equal(text.includes(secret), false, `${secret} leaked`)
		}
	})

	it('needs a signed-in person', async () => {
		const response = await request(app).get('/api/auth/account/export')
		assert.equal(response.status, 401)
	})
})
