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

// Today's focus: the plan for a day, what waits for me, what holds me up, and the day's total.

let mongoServer
const api = (method, path, user) => request(app)[method](`/api/board${path}`).set('Cookie', sessionCookie(user._id))
const DAY = '2026-12-13'
const FROM = '2026-12-12T22:00:00.000Z' // Kyiv midnight
const TO = '2026-12-13T22:00:00.000Z'
const focus = (user, day = DAY) => api('get', `/focus?day=${day}&from=${FROM}&to=${TO}`, user)

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `focus-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, TimeEntry, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const setup = async () => {
	const me = await User.create({ email: 'me@example.com', name: 'Me', emailVerified: true, profileSetup: true })
	const mate = await User.create({ email: 'mate@example.com', name: 'Mate', emailVerified: true, profileSetup: true })
	const outsider = await User.create({ email: 'out@example.com', name: 'Out', emailVerified: true, profileSetup: true })
	const board = await Board.create({ name: 'Launch', createdBy: mate._id })
	const elsewhere = await Board.create({ name: 'Elsewhere', createdBy: outsider._id })
	await BoardMember.create({ board: board._id, user: mate._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: me._id, role: 'member' })
	await BoardMember.create({ board: elsewhere._id, user: outsider._id, role: 'admin' })
	const todo = await Column.create({ title: 'To do', board: board._id, position: 0 })
	const done = await Column.create({ title: 'Done', board: board._id, position: 1 })
	const theirs = await Column.create({ title: 'Theirs', board: elsewhere._id, position: 0 })
	const card = (title, extra = {}) => Task.create({ title, column: todo._id, position: 0, ...extra })
	return { me, mate, outsider, board, todo, done, theirs, card }
}

describe('today\'s focus', () => {
	it('saves up to five picks for a day and starts a new day empty', async () => {
		const { me, card } = await setup()
		const write = await card('Write', { assignees: [me._id], checklist: [{ text: 'Outline' }] })
		const response = await api('put', '/focus', me).send({ day: DAY, items: [{ task: String(write._id) }, { task: String(write._id), item: String(write.checklist[0]._id) }] })
		assert.equal(response.status, 200)
		assert.equal(response.body.plan.length, 2)
		const today = await focus(me)
		assert.deepEqual(today.body.plan.map((entry) => [String(entry.task), entry.item && String(entry.item)]), [[String(write._id), null], [String(write._id), String(write.checklist[0]._id)]])
		const tomorrow = await api('get', `/focus?day=2026-12-14&from=${TO}&to=2026-12-14T22:00:00.000Z`, me)
		assert.deepEqual(tomorrow.body.plan, [])

		const six = Array.from({ length: 6 }, () => ({ task: String(write._id) }))
		assert.equal((await api('put', '/focus', me).send({ day: DAY, items: six })).status, 400)
		assert.equal((await api('put', '/focus', me).send({ day: '13.12.2026', items: [] })).status, 400)
	})

	it('keeps only cards on my boards, real checklist items and no repeats', async () => {
		const { me, theirs, card } = await setup()
		const mine = await card('Mine', { assignees: [me._id] })
		const foreign = await Task.create({ title: 'Foreign', column: theirs._id, position: 0 })
		const response = await api('put', '/focus', me).send({ day: DAY, items: [
			{ task: String(mine._id) },
			{ task: String(mine._id) },
			{ task: String(foreign._id) },
			{ task: String(mine._id), item: String(new mongoose.Types.ObjectId()) },
		] })
		assert.equal(response.status, 200)
		assert.deepEqual(response.body.plan.map((entry) => String(entry.task)), [String(mine._id)])
	})

	it('lists my open cards others wait for, and the open cards holding mine up', async () => {
		const { me, mate, done, card } = await setup()
		const api_ = await card('API', { assignees: [me._id] })
		const ui = await card('UI', { assignees: [mate._id], blockedBy: [api_._id] })
		await card('Docs', { blockedBy: [api_._id], column: done._id }) // finished: waits for nothing
		const design = await card('Design', { assignees: [mate._id] })
		const build = await card('Build', { assignees: [me._id], blockedBy: [design._id] })
		const response = await focus(me)
		assert.equal(response.status, 200)
		assert.deepEqual(response.body.waiting.map((task) => task.title), ['API'])
		assert.deepEqual(response.body.waiting[0].waiting.map((task) => task.title), ['UI'])
		assert.equal(response.body.waiting[0].board.name, 'Launch')
		assert.deepEqual(Object.keys(response.body.blockers), [String(build._id)])
		assert.equal(response.body.blockers[String(build._id)][0].title, 'Design')
		assert.deepEqual(response.body.blockers[String(build._id)][0].people, ['Mate'])
		assert.ok(ui)

		// Once the blocker is finished, nothing holds the card up.
		await Task.updateOne({ _id: design._id }, { completed: true, completedAt: new Date() })
		assert.deepEqual((await focus(me)).body.blockers, {})
	})

	it('adds up my time in the day and lists the cards I finished in it', async () => {
		const { me, mate, board, done, card } = await setup()
		const write = await card('Write', { assignees: [me._id] })
		const entry = (user, startedAt, seconds) => TimeEntry.create({ task: write._id, board: board._id, user: user._id, startedAt: new Date(startedAt), endedAt: new Date(new Date(startedAt).getTime() + seconds * 1000), seconds })
		await entry(me, '2026-12-13T08:00:00Z', 1800)
		await entry(me, '2026-12-12T21:30:00Z', 3600) // half of it falls in the day
		await entry(me, '2026-12-11T08:00:00Z', 600) // another day
		await entry(mate, '2026-12-13T09:00:00Z', 900) // someone else
		await card('Shipped', { assignees: [me._id], completed: true, completedAt: new Date('2026-12-13T10:00:00Z') })
		await card('Old', { assignees: [me._id], completed: true, completedAt: new Date('2026-12-10T10:00:00Z') })
		await card('Moved', { assignees: [me._id], column: done._id })
		const response = await focus(me)
		assert.equal(response.body.summary.seconds, 1800 + 1800)
		assert.equal(response.body.summary.running, null)
		const doneTitles = response.body.summary.done.map((task) => task.title).sort()
		assert.ok(doneTitles.includes('Shipped'))
		assert.ok(!doneTitles.includes('Old'))
	})

	it('carries picks over to tomorrow, where they become the plan', async () => {
		const { me, card, theirs } = await setup()
		const write = await card('Write', { assignees: [me._id] })
		const foreign = await Task.create({ title: 'Not mine', column: theirs._id, position: 0 })
		const carry = await api('put', '/focus/next', me).send({ day: '2026-12-14', items: [{ task: String(write._id) }, { task: String(foreign._id) }] })
		assert.equal(carry.status, 200)
		assert.deepEqual(carry.body.next.items.map((entry) => entry.task), [String(write._id)], 'only my own cards carry over')
		const today = await focus(me)
		assert.equal(today.body.next.day, '2026-12-14')
		assert.equal(today.body.plan.length, 0, 'today is untouched')

		const tomorrow = () => api('get', '/focus?day=2026-12-14&from=2026-12-13T22:00:00.000Z&to=2026-12-14T22:00:00.000Z', me)
		const first = await tomorrow()
		assert.deepEqual(first.body.plan.map((entry) => String(entry.task)), [String(write._id)])
		assert.equal(first.body.carried, true)
		assert.equal(first.body.next, null)
		// Editing the carried plan keeps it that day's plan and its note.
		await api('put', '/focus', me).send({ day: '2026-12-14', items: [] })
		const again = await tomorrow()
		assert.equal(again.body.plan.length, 0)
		assert.equal(again.body.carried, true)

		// Taking a carry back.
		await api('put', '/focus/next', me).send({ day: '2026-12-15', items: [{ task: String(write._id) }] })
		assert.equal((await api('put', '/focus/next', me).send({ day: '2026-12-15', items: [] })).body.next, null)
		assert.equal((await focus(me)).body.next, null)
	})

	it('keeps a daily time goal', async () => {
		const { me } = await setup()
		assert.equal((await focus(me)).body.goalMinutes, 0)
		assert.equal((await api('put', '/focus/goal', me).send({ minutes: 240 })).status, 200)
		assert.equal((await focus(me)).body.goalMinutes, 240)
		assert.equal((await api('put', '/focus/goal', me).send({ minutes: 721 })).status, 400)
		assert.equal((await api('put', '/focus/goal', me).send({ minutes: 1.5 })).status, 400)
	})

	it('counts the running timer apart from the finished time', async () => {
		const { me, board, card } = await setup()
		const write = await card('Write', { assignees: [me._id] })
		const startedAt = new Date(Date.now() - 600 * 1000)
		await TimeEntry.create({ task: write._id, board: board._id, user: me._id, startedAt, endedAt: null, seconds: 0 })
		const now = new Date()
		const day = now.toISOString().slice(0, 10)
		const from = new Date(now.getTime() - 12 * 3600 * 1000).toISOString()
		const to = new Date(now.getTime() + 12 * 3600 * 1000).toISOString()
		const response = await api('get', `/focus?day=${day}&from=${from}&to=${to}`, me)
		assert.equal(response.body.summary.seconds, 0)
		assert.equal(new Date(response.body.summary.running.startedAt).getTime(), startedAt.getTime())
	})

	it('sums my own week day by day', async () => {
		const { me, mate, board, card } = await setup()
		const write = await card('Write', { assignees: [me._id] })
		const entry = (user, startedAt, seconds) => TimeEntry.create({ task: write._id, board: board._id, user: user._id, startedAt: new Date(startedAt), endedAt: new Date(new Date(startedAt).getTime() + seconds * 1000), seconds })
		await entry(me, '2026-12-12T08:00:00Z', 3600)
		await entry(me, '2026-12-13T08:00:00Z', 1200)
		await entry(mate, '2026-12-13T09:00:00Z', 900)
		await card('Friday', { assignees: [me._id], completed: true, completedAt: new Date('2026-12-12T10:00:00Z') })
		await card('Saturday 1', { assignees: [me._id], completed: true, completedAt: new Date('2026-12-13T10:00:00Z') })
		await card('Saturday 2', { assignees: [me._id], completed: true, completedAt: new Date('2026-12-13T11:00:00Z') })
		await card('Mate', { assignees: [mate._id], completed: true, completedAt: new Date('2026-12-13T11:00:00Z') })
		const days = '2026-12-12,2026-12-13'
		const bounds = ['2026-12-11T22:00:00.000Z', FROM, TO].join(',')
		const response = await api('get', `/focus/week?days=${days}&bounds=${bounds}`, me)
		assert.equal(response.status, 200)
		assert.deepEqual(response.body.days, [
			{ day: '2026-12-12', done: 1, seconds: 3600 },
			{ day: '2026-12-13', done: 2, seconds: 1200 },
		])
		assert.equal((await api('get', `/focus/week?days=${days}&bounds=${FROM},${TO}`, me)).status, 400)
		assert.equal((await api('get', `/focus/week?days=${days}&bounds=${TO},${FROM},${TO}`, me)).status, 400)
	})

	it('refuses a request without a proper day', async () => {
		const { me } = await setup()
		assert.equal((await api('get', '/focus', me)).status, 400)
		assert.equal((await api('get', `/focus?day=${DAY}&from=${TO}&to=${FROM}`, me)).status, 400)
		assert.equal((await api('get', `/focus?day=${DAY}&from=2026-12-01T00:00:00Z&to=${TO}`, me)).status, 400)
	})
})
