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
	await mongoose.connect(mongoServer.getUri(), { dbName: `card-templates-${process.pid}` })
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
	const other = await User.create({ email: 'other@example.com', name: 'Other', emailVerified: true, profileSetup: true })
	const board = await Board.create({ name: 'Support', createdBy: owner._id, labels: [{ name: 'bug', color: 'red' }, { name: 'ui', color: 'blue' }] })
	const elsewhere = await Board.create({ name: 'Elsewhere', createdBy: other._id })
	await BoardMember.create({ board: board._id, user: owner._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
	const inbox = await Column.create({ title: 'Inbox', board: board._id, position: 0 })
	const foreignList = await Column.create({ title: 'Theirs', board: elsewhere._id, position: 0 })
	const card = await Task.create({
		title: 'Bug report',
		description: '<p>Steps to reproduce</p>',
		labels: ['bug', 'ui'],
		checklist: [{ text: 'Reproduce', completed: true }, { text: 'Fix' }],
		priority: 'high',
		estimateMinutes: 60,
		dueDate: new Date('2026-05-01'),
		assignees: [owner._id],
		column: inbox._id,
		position: 0,
	})
	const foreignCard = await Task.create({ title: 'Not yours', column: foreignList._id, position: 0 })
	return { owner, member, other, board, inbox, card, foreignCard }
}

describe('card templates', () => {
	it('a member saves a card as a template, without dates, people or ticks', async () => {
		const { member, board, card } = await setup()
		const response = await api('post', `/boards/${board._id}/card-templates`, member).send({ taskId: card._id, name: 'Bug' })
		assert.equal(response.status, 201)
		const [template] = response.body
		assert.equal(template.name, 'Bug')
		assert.equal(template.title, 'Bug report')
		assert.equal(template.description, '<p>Steps to reproduce</p>')
		assert.deepEqual(template.labels, ['bug', 'ui'])
		assert.deepEqual(template.checklist.map((item) => item.text), ['Reproduce', 'Fix'])
		assert.equal(template.checklist[0].completed, undefined)
		assert.equal(template.priority, 'high')
		assert.equal(template.estimateMinutes, 60)
		assert.equal(template.dueDate, undefined)
		assert.equal(template.assignees, undefined)

		const listed = await api('get', `/boards/${board._id}/card-templates`, member)
		assert.equal(listed.status, 200)
		assert.equal(listed.body.length, 1)
	})

	it('templates stay out of the board list and board updates', async () => {
		const { owner, board, card } = await setup()
		await api('post', `/boards/${board._id}/card-templates`, owner).send({ taskId: card._id, name: 'Bug' })
		const boards = await api('get', '/boards', owner)
		assert.equal(boards.status, 200)
		assert.equal(boards.body[0].cardTemplates, undefined)
		const updated = await api('patch', `/boards/${board._id}`, owner).send({ name: 'Support desk' })
		assert.equal(updated.status, 200)
		assert.equal(updated.body.cardTemplates, undefined)
	})

	it('only cards of the same board can become its templates', async () => {
		const { owner, board, foreignCard } = await setup()
		const response = await api('post', `/boards/${board._id}/card-templates`, owner).send({ taskId: foreignCard._id, name: 'Stolen' })
		assert.equal(response.status, 404)
		assert.equal((await Board.findById(board._id)).cardTemplates.length, 0)
	})

	it('people outside the board cannot read or add templates', async () => {
		const { other, board, card } = await setup()
		assert.equal((await api('get', `/boards/${board._id}/card-templates`, other)).status, 404)
		assert.equal((await api('post', `/boards/${board._id}/card-templates`, other).send({ taskId: card._id, name: 'X' })).status, 404)
	})

	it('the person who saved it or an admin deletes it; other members cannot', async () => {
		const { owner, member, board, card } = await setup()
		const saved = await api('post', `/boards/${board._id}/card-templates`, owner).send({ taskId: card._id, name: 'Bug' })
		const templateId = saved.body[0]._id
		assert.equal((await api('delete', `/boards/${board._id}/card-templates/${templateId}`, member)).status, 403)
		const mine = await api('post', `/boards/${board._id}/card-templates`, member).send({ taskId: card._id, name: 'Mine' })
		const mineId = mine.body[1]._id
		assert.equal((await api('delete', `/boards/${board._id}/card-templates/${mineId}`, member)).status, 200)
		const removed = await api('delete', `/boards/${board._id}/card-templates/${templateId}`, owner)
		assert.equal(removed.status, 200)
		assert.deepEqual(removed.body, [])
	})

	it('a board holds up to 30 templates', async () => {
		const { owner, board, card } = await setup()
		await Board.updateOne({ _id: board._id }, { cardTemplates: Array.from({ length: 30 }, (_, index) => ({ name: `T${index}`, title: 'Card' })) })
		const response = await api('post', `/boards/${board._id}/card-templates`, owner).send({ taskId: card._id, name: 'One more' })
		assert.equal(response.status, 400)
		assert.equal(response.body.message, 'A board can have up to 30 card templates')
	})

	it('a new card takes everything from the template, estimate included', async () => {
		const { member, inbox } = await setup()
		const response = await api('post', `/columns/${inbox._id}/task`, member).send({
			title: 'Bug report', description: '<p>Steps</p>', labels: ['bug'], checklist: [{ text: 'Fix' }], priority: 'high', estimateMinutes: 60,
		})
		assert.equal(response.status, 201)
		assert.equal(response.body.estimateMinutes, 60)
		assert.deepEqual(response.body.checklist.map((item) => [item.text, item.completed]), [['Fix', false]])
	})

	it('templates follow label renames and deletes', async () => {
		const { owner, board, card } = await setup()
		await api('post', `/boards/${board._id}/card-templates`, owner).send({ taskId: card._id, name: 'Bug' })
		const fresh = await Board.findById(board._id)
		const bug = fresh.labels.find((label) => label.name === 'bug')
		const ui = fresh.labels.find((label) => label.name === 'ui')
		assert.equal((await api('patch', `/boards/${board._id}/labels/${bug._id}`, owner).send({ name: 'defect' })).status, 200)
		assert.equal((await api('delete', `/boards/${board._id}/labels/${ui._id}`, owner)).status, 200)
		assert.deepEqual((await Board.findById(board._id)).cardTemplates[0].labels, ['defect'])
	})

	it('travel with a copied board and through a board file', async () => {
		const { owner, board, card } = await setup()
		await api('post', `/boards/${board._id}/card-templates`, owner).send({ taskId: card._id, name: 'Bug' })
		const copy = await api('post', `/boards/${board._id}/copy`, owner).send({ name: 'Support 2' })
		assert.equal(copy.status, 201)
		assert.equal((await Board.findById(copy.body._id)).cardTemplates[0].name, 'Bug')

		const file = JSON.parse((await api('get', `/boards/${board._id}/export`, owner)).text)
		assert.equal(file.cardTemplates[0].title, 'Bug report')
		const imported = await api('post', '/boards/import', owner).send({
			name: 'Back', source: 'kanbanhub', labels: file.labels, columns: [{ title: 'Inbox', cards: [] }], cardTemplates: file.cardTemplates,
		})
		assert.equal(imported.status, 201)
		const back = await Board.findById(imported.body._id)
		assert.deepEqual(back.cardTemplates[0].labels, ['bug', 'ui'])
		assert.equal(back.cardTemplates[0].createdBy.toString(), owner._id.toString())
	})
})
