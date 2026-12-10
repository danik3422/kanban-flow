import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { csvToBoard, parseCsv } from './csvBoard.js'

describe('reading CSV', () => {
	it('keeps separators, quotes and line breaks inside quoted cells', () => {
		assert.deepEqual(parseCsv('a,b\r\n"1, 2","say ""hi""\nthere"\n'), [['a', 'b'], ['1, 2', 'say "hi"\nthere']])
	})

	it('finds semicolons and tabs, and drops the byte order mark and blank lines', () => {
		assert.deepEqual(parseCsv('﻿Title;List\n\nA;B\n'), [['Title', 'List'], ['A', 'B']])
		assert.deepEqual(parseCsv('Title\tList\nA\tB'), [['Title', 'List'], ['A', 'B']])
	})
})

describe('a board from CSV', () => {
	it('reads KanbanHub\'s own CSV export', () => {
		const text = '﻿List,Card,Description,Labels,Members,Start date,Due date,Priority,Completed,Checklist,Archived,Created\r\n'
			+ 'To do,Write docs,"First line\nsecond\n\nNew paragraph","docs, urgent",Ann,2026-03-01,2026-03-05,high,,1/2,,2026-02-01\r\n'
			+ 'Done,Ship,,,,,,,yes,,yes,2026-02-01\r\n'
		const board = csvToBoard(text, 'launch.csv')
		assert.equal(board.source, 'csv')
		assert.equal(board.name, 'launch')
		assert.deepEqual(board.columns.map((column) => column.title), ['To do', 'Done'])
		const [docs] = board.columns[0].cards
		assert.equal(docs.title, 'Write docs')
		assert.equal(docs.description, '<p>First line<br>second</p><p>New paragraph</p>')
		assert.deepEqual(docs.labels, ['docs', 'urgent'])
		assert.equal(docs.startDate, '2026-03-01')
		assert.equal(docs.dueDate, '2026-03-05')
		assert.equal(docs.priority, 'high')
		const [ship] = board.columns[1].cards
		assert.equal(ship.completed, true)
		assert.equal(ship.archived, true)
		assert.deepEqual(board.labels.map((label) => label.name), ['docs', 'urgent'])
	})

	it('reads a Jira-style export with several label columns', () => {
		const text = 'Summary,Status,Priority,Labels,Labels,Due Date\nLogin fails,In Progress,Highest,bug,auth,31.12.2026\nDark mode,Backlog,Low,,,\n'
		const board = csvToBoard(text, 'jira.csv')
		assert.deepEqual(board.columns.map((column) => column.title), ['In Progress', 'Backlog'])
		const [login] = board.columns[0].cards
		assert.equal(login.priority, 'urgent')
		assert.deepEqual(login.labels, ['bug', 'auth'])
		assert.equal(login.dueDate, '2026-12-31')
	})

	it('puts everything in one list without a list column, and strips Trello label colours', () => {
		const board = csvToBoard('Name,Labels\nIdea,Bug (red); UI (blue)\n', 'ideas.csv')
		assert.equal(board.columns.length, 1)
		assert.deepEqual(board.columns[0].cards[0].labels, ['Bug', 'UI'])
	})

	it('skips rows without a title and impossible dates', () => {
		const board = csvToBoard('Title,Due\nReal,2026-02-30\n,2026-01-01\n', 'x.csv')
		assert.equal(board.columns[0].cards.length, 1)
		assert.equal(board.columns[0].cards[0].dueDate, null)
	})

	it('reads Russian and Ukrainian headers', () => {
		const board = csvToBoard('Название;Статус;Срок\nКупить хлеб;Сегодня;2026-05-01\n', 'дела.csv')
		assert.equal(board.columns[0].title, 'Сегодня')
		assert.equal(board.columns[0].cards[0].dueDate, '2026-05-01')
	})

	it('gives up without a title column', () => {
		assert.equal(csvToBoard('Foo,Bar\n1,2\n', 'x.csv'), null)
	})
})
