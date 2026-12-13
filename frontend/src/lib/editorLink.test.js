import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normalizeLink } from './editorLink.js'

describe('editor link field', () => {
	it('keeps web addresses as typed', () => {
		assert.equal(normalizeLink('https://example.com/a?b=1'), 'https://example.com/a?b=1')
		assert.equal(normalizeLink(' http://example.com '), 'http://example.com')
	})

	it('adds https to a bare address', () => {
		assert.equal(normalizeLink('example.com/page'), 'https://example.com/page')
		assert.equal(normalizeLink('www.example.org'), 'https://www.example.org')
	})

	it('turns an email address into a mail link', () => {
		assert.equal(normalizeLink('team@example.com'), 'mailto:team@example.com')
		assert.equal(normalizeLink('mailto:team@example.com'), 'mailto:team@example.com')
	})

	it('refuses other schemes and things that are not addresses', () => {
		for (const value of ['', '   ', 'javascript:alert(1)', 'data:text/html,x', 'tel:123', 'ftp://example.com', 'just words', 'nodot', 'https://']) {
			assert.equal(normalizeLink(value), null, value)
		}
	})
})
