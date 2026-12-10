// A board from a spreadsheet (CSV): KanbanHub's own CSV export, or one from Trello, Jira,
// Asana or a hand-made sheet. One row is one card; a "List" or "Status" column sorts the
// cards into lists. Only the card title column is required.

const LIST_FALLBACK = 'Cards'
const LABEL_COLORS = ['blue', 'green', 'yellow', 'orange', 'red', 'purple', 'sky', 'lime', 'pink', 'gray']

// Header names, lower case, that mean each field. Several "Labels" columns are merged.
const FIELDS = {
	title: ['card', 'title', 'name', 'summary', 'task', 'card name', 'task name', 'название', 'назва', 'задача', 'карточка', 'картка'],
	list: ['list', 'list name', 'status', 'column', 'stage', 'section', 'section/column', 'state', 'список', 'статус', 'колонка'],
	description: ['description', 'card description', 'desc', 'notes', 'details', 'описание', 'опис'],
	labels: ['labels', 'label', 'tags', 'tag', 'метки', 'мітки', 'теги'],
	due: ['due date', 'due', 'deadline', 'due on', 'срок', 'термін', 'дедлайн'],
	start: ['start date', 'start', 'start on', 'начало', 'початок'],
	priority: ['priority', 'приоритет', 'пріоритет'],
	completed: ['completed', 'done', 'complete', 'выполнено', 'виконано'],
	archived: ['archived', 'closed', 'в архиве', 'в архіві'],
}

const PRIORITIES = [
	['urgent', ['urgent', 'highest', 'critical', 'blocker', 'срочный', 'срочно', 'терміновий', 'терміново']],
	['high', ['high', 'высокий', 'високий']],
	['medium', ['medium', 'normal', 'средний', 'середній']],
	['low', ['low', 'lowest', 'minor', 'trivial', 'низкий', 'низький']],
]

const YES = new Set(['yes', 'true', '1', 'y', 'x', 'done', 'да', 'так', '✓'])

const clip = (value, length) => String(value ?? '').trim().slice(0, length)
const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

/** Plain text as description HTML: blank lines make paragraphs, single breaks stay. */
const textToHtml = (text) => String(text || '')
	.replace(/\r\n?/g, '\n')
	.split(/\n{2,}/)
	.map((part) => part.trim())
	.filter(Boolean)
	.map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
	.join('')
	.slice(0, 20000)

/** The separator used most in the first line: comma, semicolon (Excel in many languages) or tab. */
const detectSeparator = (text) => {
	const firstLine = text.slice(0, text.search(/\r?\n|$/))
	const counts = [',', ';', '\t'].map((separator) => [separator, firstLine.split(separator).length - 1])
	return counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : ','
}

/** Rows of cells, with quoted cells that hold separators, quotes ("") and line breaks. */
export const parseCsv = (input) => {
	const text = String(input || '').replace(/^\uFEFF/, '')
	const separator = detectSeparator(text)
	const rows = []
	let row = []
	let cell = ''
	let quoted = false
	for (let index = 0; index < text.length; index += 1) {
		const char = text[index]
		if (quoted) {
			if (char === '"' && text[index + 1] === '"') {
				cell += '"'
				index += 1
			} else if (char === '"') quoted = false
			else cell += char
		} else if (char === '"' && cell === '') quoted = true
		else if (char === separator) {
			row.push(cell)
			cell = ''
		} else if (char === '\n' || char === '\r') {
			if (char === '\r' && text[index + 1] === '\n') index += 1
			row.push(cell)
			rows.push(row)
			row = []
			cell = ''
		} else cell += char
	}
	if (cell !== '' || row.length) {
		row.push(cell)
		rows.push(row)
	}
	return rows.filter((cells) => cells.some((value) => value.trim()))
}

/** Calendar dates as YYYY-MM-DD from ISO dates and times, 31.12.2026 and 2026/12/31. */
const dateOf = (value) => {
	const text = String(value || '').trim()
	let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(text)
	if (match) return validDate(match[1], match[2], match[3])
	match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(text)
	if (match) return validDate(match[3], match[2], match[1])
	return null
}
const validDate = (year, month, day) => {
	const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
	if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return null
	return date.toISOString().slice(0, 10)
}

const priorityOf = (value) => {
	const text = String(value || '').trim().toLowerCase()
	return PRIORITIES.find(([, words]) => words.includes(text))?.[0] || 'none'
}

/** "Bug (red), UI" or "bug; ui" → ['Bug', 'UI']: Trello adds the colour in brackets. */
const labelsOf = (values) => [...new Set(values
	.flatMap((value) => String(value || '').split(/[,;]/))
	.map((label) => clip(label.replace(/\s*\([^)]*\)\s*$/, ''), 40))
	.filter(Boolean))].slice(0, 20)

/**
 * The board in a CSV file, in the shape the other importers produce (before the size
 * checks), or null when no column holds card titles.
 */
export const csvToBoard = (text, fileName = '') => {
	const [header = [], ...rows] = parseCsv(text)
	const names = header.map((cell) => cell.trim().toLowerCase())
	const indexes = (field) => names.flatMap((name, index) => (FIELDS[field].includes(name) ? [index] : []))
	const columnOf = Object.fromEntries(Object.keys(FIELDS).map((field) => [field, indexes(field)]))
	if (!columnOf.title.length) return null
	const read = (row, field) => row[columnOf[field][0]] ?? ''

	const lists = new Map()
	const allLabels = new Set()
	for (const row of rows) {
		const title = clip(read(row, 'title'), 200)
		if (!title) continue
		const listTitle = clip(read(row, 'list'), 60) || LIST_FALLBACK
		if (!lists.has(listTitle)) lists.set(listTitle, [])
		const labels = labelsOf(columnOf.labels.map((index) => row[index]))
		labels.forEach((label) => allLabels.add(label))
		lists.get(listTitle).push({
			title,
			description: textToHtml(read(row, 'description')),
			dueDate: dateOf(read(row, 'due')),
			startDate: dateOf(read(row, 'start')),
			priority: priorityOf(read(row, 'priority')),
			labels,
			checklist: [],
			completed: YES.has(String(read(row, 'completed')).trim().toLowerCase()),
			archived: YES.has(String(read(row, 'archived')).trim().toLowerCase()),
			comments: [],
		})
	}

	return {
		source: 'csv',
		name: clip(String(fileName).replace(/\.[^.]+$/, ''), 100) || 'Board',
		description: '',
		labels: [...allLabels].map((name, index) => ({ name, color: LABEL_COLORS[index % LABEL_COLORS.length] })),
		columns: [...lists].map(([title, cards]) => ({ title, color: null, wipLimit: null, archived: false, cards })),
	}
}
