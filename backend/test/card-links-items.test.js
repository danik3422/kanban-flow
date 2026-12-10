import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { after, before, beforeEach, describe, it } from 'node:test'

import { app } from '../index.js'
import Board from '../models/board.model.js'
import BoardRule from '../models/boardRule.model.js'
import BoardMember from '../models/boardMember.model.js'
import Column from '../models/column.model.js'
import Notification from '../models/notification.model.js'
import SavedFilter from '../models/savedFilter.model.js'
import Task from '../models/task.model.js'
import TaskActivity from '../models/taskActivity.model.js'
import User from '../models/user.model.js'
import { sessionCookie } from './helpers.js'

// Links between cards, checklist items with a person and a date, and saved filters.

let mongoServer
const api = (method, path, user) => request(app)[method](`/api/board${path}`).set('Cookie', sessionCookie(user._id))
const ids = (list) => list.map(String)

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `card-links-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, BoardRule, Column, Notification, SavedFilter, Task, TaskActivity, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const setup = async () => {
	const owner = await User.create({ email: 'owner@example.com', name: 'Owner', emailVerified: true, profileSetup: true })
	const member = await User.create({ email: 'member@example.com', name: 'Member', emailVerified: true, profileSetup: true })
	const outsider = await User.create({ email: 'outsider@example.com', name: 'Outsider', emailVerified: true, profileSetup: true })
	const board = await Board.create({ name: 'Launch', createdBy: owner._id })
	const elsewhere = await Board.create({ name: 'Elsewhere', createdBy: outsider._id })
	await BoardMember.create({ board: board._id, user: owner._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
	await BoardMember.create({ board: elsewhere._id, user: outsider._id, role: 'admin' })
	const todo = await Column.create({ title: 'To do', board: board._id, position: 0 })
	const done = await Column.create({ title: 'Done', board: board._id, position: 1 })
	const theirs = await Column.create({ title: 'Theirs', board: elsewhere._id, position: 0 })
	const card = (title, extra = {}) => Task.create({ title, column: todo._id, position: 0, ...extra })
	const design = await card('Design')
	const build = await card('Build', { assignees: [member._id] })
	const ship = await card('Ship', { assignees: [member._id] })
	const foreign = await Task.create({ title: 'Foreign', column: theirs._id, position: 0 })
	return { owner, member, outsider, board, elsewhere, todo, done, design, build, ship, foreign }
}

describe('links between cards', () => {
	it('saves what a card waits for and records it in the history', async () => {
		const { owner, build, design } = await setup()
		const response = await api('patch', `/tasks/${build._id}`, owner).send({ blockedBy: [String(design._id)] })
		assert.equal(response.status, 200)
		assert.deepEqual(ids(response.body.blockedBy), [String(design._id)])
		const history = await TaskActivity.findOne({ task: build._id, type: 'updated' }).lean()
		assert.deepEqual(history.fields, ['dependencies'])
	})

	it('refuses the card itself, cards on other boards and circles', async () => {
		const { owner, build, design, ship, foreign } = await setup()
		assert.equal((await api('patch', `/tasks/${build._id}`, owner).send({ blockedBy: [String(build._id)] })).status, 400)
		assert.equal((await api('patch', `/tasks/${build._id}`, owner).send({ blockedBy: [String(foreign._id)] })).status, 400)
		// Ship waits for Build, Build waits for Design: Design may not wait for Ship.
		assert.equal((await api('patch', `/tasks/${ship._id}`, owner).send({ blockedBy: [String(build._id)] })).status, 200)
		assert.equal((await api('patch', `/tasks/${build._id}`, owner).send({ blockedBy: [String(design._id)] })).status, 200)
		const circle = await api('patch', `/tasks/${design._id}`, owner).send({ blockedBy: [String(ship._id)] })
		assert.equal(circle.status, 400)
		assert.equal(circle.body.message, 'These cards would wait for each other')
		assert.equal((await Task.findById(design._id).lean()).blockedBy.length, 0)
	})

	it('tells the people on a card when the last card it waits for is finished', async () => {
		const { owner, member, design, build, ship, done } = await setup()
		await Task.updateOne({ _id: ship._id }, { blockedBy: [design._id, build._id] })
		// One of two still open: nobody hears yet.
		await api('patch', `/tasks/${design._id}`, owner).send({ completed: true }).expect(200)
		assert.equal(await Notification.countDocuments({ type: 'task_unblocked' }), 0)
		// Moving the other into the last list finishes it too.
		await api('patch', `/tasks/${build._id}`, owner).send({ column: String(done._id) }).expect(200)
		const notice = await Notification.findOne({ type: 'task_unblocked' }).lean()
		assert.equal(String(notice.user), String(member._id))
		assert.equal(String(notice.task), String(ship._id))
		assert.equal(notice.data.comment, 'Build')
	})

	it('also hears it when the card is dragged into the last list, or a rule moves it there', async () => {
		const { owner, member, design, build, ship, todo, done, board } = await setup()
		await Task.updateOne({ _id: ship._id }, { blockedBy: [design._id] })
		await Task.updateOne({ _id: build._id }, { blockedBy: [ship._id] })
		// A drag: the whole new order of both lists.
		const order = (await Task.find({ column: todo._id }).sort({ position: 1 }).lean()).map((task) => String(task._id))
		await api('patch', `/boards/${board._id}/tasks/reorder`, owner).send({ columns: [
			{ columnId: String(todo._id), taskIds: order.filter((id) => id !== String(design._id)) },
			{ columnId: String(done._id), taskIds: [String(design._id)] },
		] }).expect(200)
		const unblocked = async (taskId) => {
			for (let tries = 0; tries < 50; tries++) {
				const found = await Notification.findOne({ type: 'task_unblocked', task: taskId }).lean()
				if (found) return found
				await new Promise((resolve) => setTimeout(resolve, 20))
			}
			return null
		}
		assert.equal(String((await unblocked(ship._id))?.user), String(member._id))
		// A rule: cards added to Review go straight to Done.
		const review = await Column.create({ title: 'Review', board: board._id, position: 1 })
		await Column.updateOne({ _id: done._id }, { position: 2 })
		await api('post', `/boards/${board._id}/rules`, owner).send({ trigger: { type: 'card_added', column: String(review._id) }, actions: [{ type: 'move', column: String(done._id) }] }).expect(201)
		await api('patch', `/tasks/${ship._id}`, owner).send({ column: String(review._id) }).expect(200)
		assert.equal(String((await unblocked(build._id))?.user), String(member._id))
	})

	it('frees the waiting cards when a card or its list is deleted', async () => {
		const { owner, design, build, ship, board } = await setup()
		await Task.updateOne({ _id: ship._id }, { blockedBy: [design._id, build._id] })
		await api('delete', `/tasks/${design._id}`, owner).expect(200)
		assert.deepEqual(ids((await Task.findById(ship._id).lean()).blockedBy), [String(build._id)])
		const other = await Column.create({ title: 'Later', board: board._id, position: 2 })
		await Task.updateOne({ _id: build._id }, { column: other._id })
		await api('delete', `/columns/${other._id}`, owner).expect(200)
		assert.deepEqual((await Task.findById(ship._id).lean()).blockedBy, [])
	})

	it('keeps links in a copied list and a copied board', async () => {
		const { owner, todo, design, build, ship, board } = await setup()
		const outside = await Task.create({ title: 'Outside', column: (await Column.create({ title: 'Side', board: board._id, position: 2 }))._id, position: 0 })
		await Task.updateOne({ _id: build._id }, { blockedBy: [design._id, outside._id] })
		const list = await api('post', `/columns/${todo._id}/copy`, owner).send({ title: 'To do (copy)' }).expect(201)
		const copies = await Task.find({ column: list.body._id }).lean()
		const copyOf = (title) => copies.find((task) => task.title === title)
		assert.deepEqual(ids(copyOf('Build').blockedBy).sort(), [String(copyOf('Design')._id), String(outside._id)].sort())
		const boardCopy = await api('post', `/boards/${board._id}/copy`, owner).send({ name: 'Launch 2', keepCards: true }).expect(201)
		const columnIds = await Column.find({ board: boardCopy.body._id }).distinct('_id')
		const copied = await Task.find({ column: { $in: columnIds } }).lean()
		const copiedBuild = copied.find((task) => task.title === 'Build' && task.blockedBy.length === 2)
		assert.ok(copiedBuild, 'the copied Build card waits for the copied cards')
		assert.ok(copiedBuild.blockedBy.every((id) => copied.some((task) => String(task._id) === String(id))))
		assert.ok(ship)
	})

	it('carries links and item dates through export and import', async () => {
		const { owner, design, build } = await setup()
		await Task.updateOne({ _id: build._id }, { blockedBy: [design._id], checklist: [{ text: 'Wire it', dueDate: new Date('2026-06-02') }] })
		const file = await api('get', `/boards/${(await Column.findById(design.column)).board}/export`, owner).expect(200)
		const exported = JSON.parse(file.text)
		const imported = await api('post', '/boards/import', owner).send({ ...exported, name: 'Imported', source: 'kanbanhub' }).expect(201)
		const columnIds = await Column.find({ board: imported.body._id }).distinct('_id')
		const tasks = await Task.find({ column: { $in: columnIds } }).lean()
		const newBuild = tasks.find((task) => task.title === 'Build')
		const newDesign = tasks.find((task) => task.title === 'Design')
		assert.deepEqual(ids(newBuild.blockedBy), [String(newDesign._id)])
		assert.equal(newBuild.checklist[0].dueDate.toISOString().slice(0, 10), '2026-06-02')
	})
})

describe('checklist items for people', () => {
	it('gives an item to a board member, tells them, and keeps it when an older app saves', async () => {
		const { owner, member, outsider, design } = await setup()
		const refused = await api('patch', `/tasks/${design._id}`, owner).send({ checklist: [{ text: 'Sketch', assignee: String(outsider._id) }] })
		assert.equal(refused.status, 400)
		const saved = await api('patch', `/tasks/${design._id}`, owner).send({ checklist: [{ text: 'Sketch', assignee: String(member._id), dueDate: '2026-06-01' }] })
		assert.equal(saved.status, 200)
		const item = saved.body.checklist[0]
		assert.equal(String(item.assignee), String(member._id))
		const notice = await Notification.findOne({ type: 'task_item_assigned' }).lean()
		assert.equal(String(notice.user), String(member._id))
		assert.equal(notice.data.comment, 'Sketch')
		// An app that only knows text and ticks: the person and the date stay.
		const older = await api('patch', `/tasks/${design._id}`, owner).send({ checklist: [{ _id: item._id, text: 'Sketch it', completed: true }] })
		assert.equal(String(older.body.checklist[0].assignee), String(member._id))
		assert.equal(older.body.checklist[0].dueDate.slice(0, 10), '2026-06-01')
		assert.equal(await Notification.countDocuments({ type: 'task_item_assigned' }), 1)
	})

	it('changes one item on its own', async () => {
		const { owner, member, outsider, design } = await setup()
		await Task.updateOne({ _id: design._id }, { checklist: [{ text: 'One' }, { text: 'Two' }] })
		const [one, two] = (await Task.findById(design._id).lean()).checklist
		const ticked = await api('patch', `/tasks/${design._id}/checklist/${two._id}`, member).send({ completed: true, assignee: String(member._id) })
		assert.equal(ticked.status, 200)
		assert.deepEqual(ticked.body.checklist.map((item) => item.completed), [false, true])
		assert.equal(String(ticked.body.checklist[1].assignee), String(member._id))
		assert.equal((await api('patch', `/tasks/${design._id}/checklist/${one._id}`, outsider).send({ completed: true })).status, 404)
		assert.equal((await api('patch', `/tasks/${design._id}/checklist/${one._id}`, owner).send({ assignee: String(outsider._id) })).status, 400)
		assert.equal((await api('patch', `/tasks/${design._id}/checklist/${new mongoose.Types.ObjectId()}`, owner).send({ completed: true })).status, 404)
		assert.equal((await api('patch', `/tasks/${design._id}/checklist/${one._id}`, owner).send({})).status, 400)
	})

	it('lists my items and blocked cards in My tasks', async () => {
		const { owner, member, design, build } = await setup()
		await Task.updateOne({ _id: design._id }, { checklist: [{ text: 'Mine', assignee: member._id, dueDate: new Date('2026-06-01') }, { text: 'Not mine', assignee: owner._id }] })
		await Task.updateOne({ _id: build._id }, { blockedBy: [design._id] })
		const response = await api('get', '/my-tasks', member).expect(200)
		const byTitle = Object.fromEntries(response.body.map((task) => [task.title, task]))
		assert.equal(byTitle.Design.assigned, false)
		assert.deepEqual(byTitle.Design.myItems.map((item) => item.text), ['Mine'])
		assert.equal(byTitle.Build.assigned, true)
		assert.equal(byTitle.Build.isBlocked, true)
		assert.equal(byTitle.Design.isBlocked, false)
		// Search finds a card by its item.
		const found = await api('get', '/my-tasks?search=mine', member).expect(200)
		assert.deepEqual(found.body.map((task) => task.title), ['Design'])
	})

	it('counts my open items with my tasks in the boards overview', async () => {
		const { member, design, board } = await setup()
		await Task.updateOne({ _id: design._id }, { checklist: [{ text: 'Mine', assignee: member._id }, { text: 'Done', assignee: member._id, completed: true }] })
		const overview = await api('get', '/boards/overview', member).expect(200)
		const entry = (overview.body.boards || overview.body).find((item) => String(item.boardId) === String(board._id))
		// Two cards (Build, Ship) and one open item.
		assert.equal(entry.myTaskCount, 3)
	})

	it('takes a person who leaves off their items', async () => {
		const { member, design, board } = await setup()
		await Task.updateOne({ _id: design._id }, { checklist: [{ text: 'Mine', assignee: member._id }] })
		await api('post', `/boards/${board._id}/leave`, member).expect(200)
		assert.equal((await Task.findById(design._id).lean()).checklist[0].assignee, null)
	})

	it('starts the checklist over on the next card of a series, with people and moved dates', async () => {
		const { owner, member, design } = await setup()
		await Task.updateOne({ _id: design._id }, {
			dueDate: new Date('2030-01-07T00:00:00Z'),
			repeat: { frequency: 'weekly', interval: 1 },
			checklist: [{ text: 'Report', completed: true, assignee: member._id, dueDate: new Date('2030-01-06T00:00:00Z') }],
		})
		const response = await api('patch', `/tasks/${design._id}`, owner).send({ completed: true }).expect(200)
		const next = await Task.findById(response.body.nextInSeries._id).lean()
		assert.equal(next.checklist[0].completed, false)
		assert.equal(String(next.checklist[0].assignee), String(member._id))
		assert.equal(next.checklist[0].dueDate.toISOString().slice(0, 10), '2030-01-13')
	})
})

describe('saved filters', () => {
	const filter = { text: 'bug', members: [], due: ['overdue'], priority: ['high'], labels: [], blocked: false }

	it('keeps each person\'s filters to themselves and replaces one saved under the same name', async () => {
		const { owner, member, outsider, board } = await setup()
		const created = await api('post', `/boards/${board._id}/saved-filters`, owner).send({ name: 'Urgent bugs', filter })
		assert.equal(created.status, 201)
		const replaced = await api('post', `/boards/${board._id}/saved-filters`, owner).send({ name: 'urgent BUGS', filter: { ...filter, text: 'crash' } })
		assert.equal(replaced.status, 200)
		assert.equal(String(replaced.body._id), String(created.body._id))
		const mine = await api('get', `/boards/${board._id}/saved-filters`, owner).expect(200)
		assert.deepEqual(mine.body.map((saved) => [saved.name, saved.filter.text]), [['urgent BUGS', 'crash']])
		assert.deepEqual((await api('get', `/boards/${board._id}/saved-filters`, member).expect(200)).body, [])
		assert.equal((await api('get', `/boards/${board._id}/saved-filters`, outsider)).status, 404)
		assert.equal((await api('delete', `/boards/${board._id}/saved-filters/${created.body._id}`, member)).status, 404)
		assert.equal((await api('delete', `/boards/${board._id}/saved-filters/${created.body._id}`, owner)).status, 200)
	})

	it('stops at 20 filters, refuses bad ones, and forgets them when the person leaves', async () => {
		const { member, board } = await setup()
		for (let index = 0; index < 20; index += 1) {
			await api('post', `/boards/${board._id}/saved-filters`, member).send({ name: `Filter ${index}`, filter }).expect(201)
		}
		const over = await api('post', `/boards/${board._id}/saved-filters`, member).send({ name: 'One more', filter })
		assert.equal(over.status, 400)
		assert.equal(over.body.message, 'You can save up to 20 filters on a board')
		assert.equal((await api('post', `/boards/${board._id}/saved-filters`, member).send({ name: '', filter })).status, 400)
		assert.equal((await api('post', `/boards/${board._id}/saved-filters`, member).send({ name: 'Bad', filter: { ...filter, due: ['someday'] } })).status, 400)
		await api('post', `/boards/${board._id}/leave`, member).expect(200)
		assert.equal(await SavedFilter.countDocuments({ user: member._id }), 0)
	})
})
