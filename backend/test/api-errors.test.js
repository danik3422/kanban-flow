import assert from 'node:assert/strict'
import request from 'supertest'
import { describe, it } from 'node:test'

import { app } from '../index.js'

// Whatever goes wrong, the API answers in JSON and never shows its internals.
describe('API errors', () => {
	it('answers a body that is not JSON with 400 and no stack trace', async () => {
		const response = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json')
		assert.equal(response.status, 400)
		assert.match(response.headers['content-type'], /application\/json/)
		assert.equal(response.body.message, 'The request body is not valid JSON')
		assert.doesNotMatch(response.text, /node_modules|SyntaxError|at /)
	})

	it('answers a body that is too large with 413', async () => {
		const response = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(300 * 1024) }))
		assert.equal(response.status, 413)
		assert.equal(response.body.message, 'The request is too large')
	})

	it('answers an unknown API address with a JSON 404', async () => {
		for (const method of ['get', 'post', 'delete']) {
			const response = await request(app)[method]('/api/does-not-exist')
			assert.equal(response.status, 404, method)
			assert.deepEqual(response.body, { message: 'Not found' })
		}
	})
})

describe('proxy trust', () => {
	it('trusts no proxy unless TRUST_PROXY says so, so X-Forwarded-For cannot dodge rate limits', async () => {
		const { spawnSync } = await import('node:child_process')
		const trustOf = (extraEnv) => spawnSync(process.execPath, ['-e', "import('./config/env.js').then(({ env }) => console.log(env.trustProxy))"], {
			cwd: new URL('..', import.meta.url),
			env: { PATH: process.env.PATH, NODE_ENV: 'production', JWT_SECRET: 'q8Vt3mZ0pK7xR2wN5yL9cB4hJ6fD1sA0eG3uT7iO', ...extraEnv },
			encoding: 'utf8',
		}).stdout.trim()
		assert.equal(trustOf({}), '0')
		assert.equal(trustOf({ TRUST_PROXY: '1' }), '1')
	})
})
