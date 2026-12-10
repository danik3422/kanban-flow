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
import TimeEntry from '../models/timeEntry.model.js'
import User from '../models/user.model.js'
import { sessionCookie } from './helpers.js'

let mongoServer
const report = (user, boardId, query = {}) => request(app).get(`/api/board/boards/${boardId}/time`).query(query).set('Cookie', sessionCookie(user._id))

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `time-report-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, TimeEntry, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const hours = (count) => count * 3600
const entry = (fields) => TimeEntry.create({ endedAt: new Date(fields.startedAt.getTime() + fields.seconds * 1000), ...fields })

const setup = async () => {
	const ann = await User.create({ email: 'ann@example.com', name: 'Ann', emailVerified: true, profileSetup: true })
	const bob = await User.create({ email: 'bob@example.com', name: 'Bob', emailVerified: true, profileSetup: true })
	const stranger = await User.create({ email: 'stranger@example.com', name: 'Stranger', emailVerified: true, profileSetup: true })
	const board = await Board.create({ name: 'Studio', createdBy: ann._id })
	const other = await Board.create({ name: 'Other', createdBy: stranger._id })
	await BoardMember.create({ board: board._id, user: ann._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: bob._id, role: 'member' })
	const list = await Column.create({ title: 'Doing', board: board._id, position: 0 })
	const otherList = await Column.create({ title: 'Theirs', board: other._id, position: 0 })
	const logo = await Task.create({ title: 'Logo', column: list._id, position: 0, estimateMinutes: 180 })
	const site = await Task.create({ title: 'Site', column: list._id, position: 1 })
	const old = await Task.create({ title: 'Old card', column: list._id, position: 2, archivedAt: new Date() })
	const theirs = await Task.create({ title: 'Theirs', column: otherList._id, position: 0 })
	const march = (day, hour = 9) => new Date(Date.UTC(2026, 2, day, hour))
	await entry({ task: logo._id, board: board._id, user: ann._id, startedAt: march(2), seconds: hours(2) })
	await entry({ task: logo._id, board: board._id, user: bob._id, startedAt: march(3), seconds: hours(1) })
	await entry({ task: site._id, board: board._id, user: bob._id, startedAt: march(10), seconds: hours(4) })
	await entry({ task: old._id, board: board._id, user: ann._id, startedAt: march(20), seconds: hours(0.5) })
	await entry({ task: theirs._id, board: other._id, user: stranger._id, startedAt: march(2), seconds: hours(9) })
	// A timer still running is not counted until it stops.
	await TimeEntry.create({ task: site._id, board: board._id, user: ann._id, startedAt: march(4), endedAt: null })
	return { ann, bob, stranger, board, logo, site, old }
}

describe('board time report', () => {
	it('adds up finished time by person and by card for any member', async () => {
		const { bob, board } = await setup()
		const response = await report(bob, board._id)
		assert.equal(response.status, 200)
		assert.equal(response.body.totalSeconds, hours(7.5))
		assert.deepEqual(response.body.people.map((row) => [row.user.name, row.seconds]), [['Bob', hours(5)], ['Ann', hours(2.5)]])
		assert.deepEqual(response.body.cards.map((row) => [row.title, row.seconds]), [['Site', hours(4)], ['Logo', hours(3)], ['Old card', hours(0.5)]])
		const logo = response.body.cards.find((row) => row.title === 'Logo')
		assert.equal(logo.estimateMinutes, 180)
		assert.equal(response.body.cards.find((row) => row.title === 'Old card').archived, true)
	})

	it('keeps to the period asked for', async () => {
		const { ann, board } = await setup()
		const response = await report(ann, board._id, { from: '2026-03-01T00:00:00.000Z', to: '2026-03-08T00:00:00.000Z' })
		assert.equal(response.status, 200)
		assert.equal(response.body.totalSeconds, hours(3))
		assert.deepEqual(response.body.cards.map((row) => row.title), ['Logo'])
	})

	it('refuses half, reversed, broken or very long periods', async () => {
		const { ann, board } = await setup()
		for (const query of [
			{ from: '2026-03-01T00:00:00.000Z' },
			{ from: '2026-03-08T00:00:00.000Z', to: '2026-03-01T00:00:00.000Z' },
			{ from: 'soon', to: '2026-03-01T00:00:00.000Z' },
			{ from: '2024-01-01T00:00:00.000Z', to: '2026-03-01T00:00:00.000Z' },
		]) {
			assert.equal((await report(ann, board._id, query)).status, 400, JSON.stringify(query))
		}
	})

	it('is closed to people who are not on the board', async () => {
		const { stranger, board } = await setup()
		assert.equal((await report(stranger, board._id)).status, 404)
	})

	it('keeps the time of a deleted account without a name', async () => {
		const { ann, bob, board } = await setup()
		await User.deleteOne({ _id: bob._id })
		const response = await report(ann, board._id)
		assert.equal(response.body.totalSeconds, hours(7.5))
		assert.equal(response.body.people.find((row) => row.seconds === hours(5)).user, null)
	})
})
