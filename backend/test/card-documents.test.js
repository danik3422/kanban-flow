import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { after, before, beforeEach, describe, it } from 'node:test'
import { sessionCookie } from './helpers.js'

import { env } from '../config/env.js'
import { app } from '../index.js'
import Board from '../models/board.model.js'
import BoardMember from '../models/boardMember.model.js'
import Column from '../models/column.model.js'
import Task from '../models/task.model.js'
import TaskActivity from '../models/taskActivity.model.js'
import User from '../models/user.model.js'

// Documents on cards: only real documents get in, only people on the board get them out,
// always as a download, and the file goes when the last card using it does.

let mongoServer
const api = (method, apiPath, user) => request(app)[method](`/api/board${apiPath}`).set('Cookie', sessionCookie(user._id))

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `card-documents-${process.pid}` })
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Task, TaskActivity, User].map((model) => model.deleteMany({})))
})
after(async () => {
	await mongoose.disconnect()
	await mongoServer.stop()
})

const setup = async () => {
	const owner = await User.create({ email: 'owner@example.com', name: 'Owner', emailVerified: true, profileSetup: true })
	const member = await User.create({ email: 'member@example.com', name: 'Member', emailVerified: true, profileSetup: true })
	const stranger = await User.create({ email: 'stranger@example.com', name: 'Stranger', emailVerified: true, profileSetup: true })
	const board = await Board.create({ name: 'Launch', createdBy: owner._id })
	await BoardMember.create({ board: board._id, user: owner._id, role: 'admin' })
	await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
	const todo = await Column.create({ board: board._id, title: 'To do', position: 0 })
	const card = await Task.create({ column: todo._id, title: 'Contract', position: 0 })
	return { owner, member, stranger, todo, card }
}

const PDF = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n')
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('\u0014\u0000[Content_Types].xml word/document.xml')])
const upload = (task, user, name, bytes, type = 'application/octet-stream') => api('post', `/tasks/${task._id}/attachments/file`, user)
	.set('Content-Type', type)
	.set('X-File-Name', encodeURIComponent(name))
	.send(bytes)
const download = (task, attachment, user) => api('get', `/tasks/${task._id}/attachments/${attachment._id}/file`, user)
	.buffer(true)
	.parse((response, done) => {
		const chunks = []
		response.on('data', (chunk) => chunks.push(chunk))
		response.on('end', () => done(null, Buffer.concat(chunks)))
	})
// The document just attached: the newest one on the card.
const documentOf = (response) => response.body.attachments.filter((item) => item.kind === 'file').at(-1)
const fileOnDisk = (key) => path.join(env.filesDir, key.slice('local:'.length))
const exists = (file) => fs.access(file).then(() => true, () => false)

describe('card documents', () => {
	it('attach a PDF with its name and size, kept outside the public uploads folder', async () => {
		const { member, card } = await setup()
		const response = await upload(card, member, 'Договор за май.pdf', PDF, 'application/pdf')
		assert.equal(response.status, 201)
		const file = documentOf(response)
		assert.equal(file.name, 'Договор за май.pdf')
		assert.equal(file.size, PDF.length)
		assert.match(file.key, /^local:cards\/[a-f0-9]{24}\/[a-f0-9]{24}\.pdf$/)
		assert.ok(await exists(fileOnDisk(file.key)))
		assert.ok(!fileOnDisk(file.key).startsWith(env.uploadsDir), 'not where /uploads serves files from')
		assert.equal((await request(app).get(`/uploads/${file.key.slice('local:'.length)}`)).status, 404)
		assert.equal(await TaskActivity.countDocuments({ task: card._id, type: 'attachment_added' }), 1)
	})

	it('hand the file to people on the board as a download only', async () => {
		const { owner, member, stranger, card } = await setup()
		const file = documentOf(await upload(card, member, 'Brief "final".docx', DOCX))
		const response = await download(card, file, owner)
		assert.equal(response.status, 200)
		assert.deepEqual(response.body, DOCX)
		assert.equal(response.headers['content-type'], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
		assert.equal(response.headers['content-disposition'], `attachment; filename="Brief final.docx"; filename*=UTF-8''Brief%20final.docx`)
		assert.equal(response.headers['x-content-type-options'], 'nosniff')
		assert.match(response.headers['content-security-policy'], /sandbox/)
		assert.match(response.headers['cache-control'], /no-store/)
		assert.equal((await download(card, file, stranger)).status, 404, 'not for people off the board')
		assert.equal((await request(app).get(`/api/board/tasks/${card._id}/attachments/${file._id}/file`)).status, 401, 'not without signing in')
	})

	it('let only real documents in', async () => {
		const { member, stranger, card } = await setup()
		const refused = async (name, bytes) => (await upload(card, member, name, bytes)).status
		assert.equal(await refused('setup.exe', Buffer.from('MZ\u0090\u0000')), 400, 'programs')
		assert.equal(await refused('page.html', Buffer.from('<script>alert(1)</script>')), 400, 'web pages')
		assert.equal(await refused('drawing.svg', Buffer.from('<svg onload="alert(1)"/>')), 400, 'SVG')
		assert.equal(await refused('invoice.pdf', Buffer.from('<html><script>alert(1)</script></html>')), 400, 'a web page renamed to .pdf')
		assert.equal(await refused('report.docx', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])), 400, 'a plain zip renamed to .docx')
		assert.equal(await refused('notes.txt', Buffer.from([0x68, 0x00, 0x69])), 400, 'binary data called text')
		assert.equal(await refused('empty.pdf', Buffer.alloc(0)), 400)
		assert.equal(await refused('big.pdf', Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)])), 413)
		assert.equal((await upload(card, stranger, 'a.pdf', PDF)).status, 404, 'not on someone else’s card')
		assert.equal((await upload(card, member, 'Заметки.txt', Buffer.from('Привет, мир\n'))).status, 201, 'UTF-8 text is fine')
		assert.equal((await upload(card, member, 'Таблица.csv', Buffer.from('a;b\n1;2\n'))).status, 201)
		assert.equal((await Task.findById(card._id)).attachments.length, 2)
	})

	it('keep names harmless', async () => {
		const { member, card } = await setup()
		const file = documentOf(await upload(card, member, '../../etc/passwd<x>.pdf', PDF))
		assert.equal(file.name, 'etc passwdx.pdf')
		const cyrillic = documentOf(await upload(card, member, 'Отчёт (итог).pdf', PDF))
		const sent = await download(card, cyrillic, member)
		assert.equal(sent.headers['content-disposition'], `attachment; filename="_____ (____).pdf"; filename*=UTF-8''${encodeURIComponent('Отчёт')}%20%28${encodeURIComponent('итог')}%29.pdf`, 'non-ASCII names keep their letters in filename*')
		assert.equal((await upload(card, member, '%E0%A4%A.pdf', PDF).set('X-File-Name', '%E0%A4%A.pdf')).status, 400, 'a broken encoded name')
	})

	it('remove the file with the attachment, or with the last card that uses it', async () => {
		const { owner, member, card } = await setup()
		const first = documentOf(await upload(card, member, 'One.pdf', PDF))
		assert.equal((await api('delete', `/tasks/${card._id}/attachments/${first._id}`, member)).status, 200)
		assert.equal(await exists(fileOnDisk(first.key)), false, 'gone with its attachment')

		const second = documentOf(await upload(card, member, 'Two.pdf', PDF))
		const copy = await api('post', `/tasks/${card._id}/copy`, owner).send({ title: 'Contract copy' })
		assert.equal(copy.status, 201)
		const copied = copy.body.attachments.find((item) => item.kind === 'file')
		assert.equal(copied.key, second.key, 'the copy shares the file')
		assert.equal((await download({ _id: copy.body._id }, copied, owner)).status, 200)
		assert.equal((await api('delete', `/tasks/${card._id}`, owner)).status, 200)
		assert.ok(await exists(fileOnDisk(second.key)), 'the copy still uses it')
		assert.equal((await api('delete', `/tasks/${copy.body._id}`, owner)).status, 200)
		for (let attempt = 0; attempt < 50 && await exists(fileOnDisk(second.key)); attempt++) await new Promise((resolve) => setTimeout(resolve, 20))
		assert.equal(await exists(fileOnDisk(second.key)), false, 'gone with the last card')
	})

	it('say so when the stored file has gone missing', async () => {
		const { owner, member, card } = await setup()
		const file = documentOf(await upload(card, member, 'Lost.pdf', PDF))
		await fs.rm(fileOnDisk(file.key))
		assert.equal((await download(card, file, owner)).status, 404)
	})
})
