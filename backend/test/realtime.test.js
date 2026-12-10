import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { io as connect } from 'socket.io-client'
import { after, before, beforeEach, describe, it } from 'node:test'

import request from 'supertest'

import { app, httpServer } from '../index.js'
import { emitBoardEvent, revokeUserBoardAccess } from '../lib/realtime.js'
import Board from '../models/board.model.js'
import BoardMember from '../models/boardMember.model.js'
import Column from '../models/column.model.js'
import Session from '../models/session.model.js'
import Task from '../models/task.model.js'
import User from '../models/user.model.js'
import { recordPendingSession, sessionCookie } from './helpers.js'

// Live updates reach only the people on a board, and stop the moment they leave it.

let mongoServer
let url
const sockets = []

before(async () => {
	mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
	await mongoose.connect(mongoServer.getUri(), { dbName: `realtime-${process.pid}` })
	await new Promise((resolve) => httpServer.listen(0, resolve))
	url = `http://127.0.0.1:${httpServer.address().port}`
})
beforeEach(async () => {
	await Promise.all([Board, BoardMember, Column, Session, Task, User].map((model) => model.deleteMany({})))
})
after(async () => {
	for (const socket of sockets) socket.close()
	await new Promise((resolve) => httpServer.close(resolve))
	await mongoose.disconnect()
	await mongoServer.stop()
})

const userNamed = (name) => User.create({ email: `${name}@example.com`, name, emailVerified: true, profileSetup: true })

/** A connected socket for the user, with a real session behind its cookie. */
const socketFor = async (user) => {
	const cookie = sessionCookie(user._id)[0]
	await recordPendingSession(cookie)
	const socket = connect(url, { extraHeaders: { cookie }, transports: ['websocket'], reconnection: false })
	sockets.push(socket)
	await new Promise((resolve, reject) => {
		socket.once('connect', resolve)
		socket.once('connect_error', reject)
	})
	return socket
}

/** Events of one kind the socket receives, collected for a moment. */
const collect = (socket, event) => {
	const received = []
	socket.on(event, (payload) => received.push(payload))
	return received
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 150))

describe('live updates', () => {
	it('reach members of the board and nobody else', async () => {
		const owner = await userNamed('owner')
		const member = await userNamed('member')
		const outsider = await userNamed('outsider')
		const board = await Board.create({ name: 'Launch', createdBy: owner._id })
		await BoardMember.create({ board: board._id, user: member._id, role: 'member' })

		const [ownerSocket, memberSocket, outsiderSocket] = await Promise.all([owner, member, outsider].map(socketFor))
		const got = [ownerSocket, memberSocket, outsiderSocket].map((socket) => collect(socket, 'task:updated'))
		for (const socket of [ownerSocket, memberSocket, outsiderSocket]) socket.emit('join-board', board._id.toString())
		await settle()

		emitBoardEvent(board._id.toString(), 'task:updated', { title: 'Secret plan' })
		await settle()
		assert.deepEqual(got.map((events) => events.length), [1, 1, 0], 'the outsider asked to join but hears nothing')
	})

	it('stop for a member removed from the board', async () => {
		const owner = await userNamed('owner')
		const member = await userNamed('member')
		const board = await Board.create({ name: 'Launch', createdBy: owner._id })
		await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
		const socket = await socketFor(member)
		const got = collect(socket, 'task:updated')
		const revoked = collect(socket, 'board:access-revoked')
		socket.emit('join-board', board._id.toString())
		await settle()

		await BoardMember.deleteOne({ board: board._id, user: member._id })
		revokeUserBoardAccess(member._id, board._id, { reason: 'removed-from-board' })
		await settle()
		emitBoardEvent(board._id.toString(), 'task:updated', { title: 'After removal' })
		await settle()
		assert.equal(revoked.length, 1)
		assert.equal(got.length, 0)
	})

	it('refuse a connection without a valid session', async () => {
		const socket = connect(url, { transports: ['websocket'], reconnection: false })
		sockets.push(socket)
		const error = await new Promise((resolve) => socket.once('connect_error', resolve))
		assert.match(error.message, /Unauthorized/)
	})
	it('send a list\'s new order as card ids, not whole cards', async () => {
		const owner = await userNamed('owner')
		const member = await userNamed('member')
		const board = await Board.create({ name: 'Launch', createdBy: owner._id })
		await BoardMember.create({ board: board._id, user: member._id, role: 'member' })
		const todo = await Column.create({ board: board._id, title: 'To do', position: 0 })
		const [first, second] = await Task.create([{ column: todo._id, title: 'First', position: 0, description: '<p>long text</p>' }, { column: todo._id, title: 'Second', position: 1 }])
		const socket = await socketFor(member)
		const orders = collect(socket, 'column:tasks-reordered')
		socket.emit('join-board', board._id.toString())
		await settle()
		const moved = await request(app).patch(`/api/board/tasks/${second._id}`).set('Cookie', sessionCookie(owner._id)).send({ position: 0 })
		assert.equal(moved.status, 200)
		await settle()
		assert.equal(orders.length, 1)
		assert.deepEqual(orders[0].taskIds, [second._id.toString(), first._id.toString()])
		assert.equal(orders[0].tasks, undefined, 'no card contents travel with the order')
	})
})
