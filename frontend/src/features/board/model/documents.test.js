import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { documentFamily, documentProblem, formatFileSize } from './documents.js'

describe('card documents', () => {
	it('allow known documents up to 10 MB', () => {
		assert.equal(documentProblem({ name: 'Договор.PDF', size: 1000 }), null)
		assert.equal(documentProblem({ name: 'notes.md', size: 10 }), null)
		assert.equal(documentProblem({ name: 'setup.exe', size: 10 }), 'type')
		assert.equal(documentProblem({ name: 'page.html', size: 10 }), 'type')
		assert.equal(documentProblem({ name: 'no-extension', size: 10 }), 'type')
		assert.equal(documentProblem({ name: 'big.pdf', size: 10 * 1024 * 1024 + 1 }), 'size')
		assert.equal(documentProblem({ name: 'empty.pdf', size: 0 }), 'size')
	})

	it('group files for their icon', () => {
		assert.deepEqual(['a.pdf', 'b.docx', 'c.xlsx', 'd.pptx', 'e.txt'].map(documentFamily), ['pdf', 'text', 'sheet', 'slides', 'plain'])
	})

	it('show sizes in the reader’s numbers', () => {
		assert.equal(formatFileSize(300, 'en'), '1 KB')
		assert.equal(formatFileSize(840 * 1024, 'en'), '840 KB')
		assert.equal(formatFileSize(2.45 * 1024 * 1024, 'ru'), '2,5 MB')
	})
})
