// Card descriptions on the board. The board loads cards without their descriptions (the
// open card fetches its own); `hasDescription` keeps the badge, and the board's search
// asks the server for the descriptions' text when it is used.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }

/** The words of a rich-text description, without markup. */
export const descriptionText = (html) => String(html || '')
	.replace(/<(br|\/p|\/li|\/h\d|\/blockquote)[^>]*>/gi, ' ')
	.replace(/<[^>]*>/g, '')
	.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => ENTITIES[name])
	.replace(/\s+/g, ' ')
	.trim()

/** Whether the card has a description: from the board (light cards) or its own text. */
export const hasDescription = (task) => task.hasDescription ?? Boolean(descriptionText(task.description))

/** Changes whenever a card is added, removed or edited: the latest edit and the card count. */
export const cardsVersion = (columns) => {
	let latest = ''
	let count = 0
	for (const column of columns) {
		for (const task of column.tasks || []) {
			count += 1
			if (task.updatedAt && task.updatedAt > latest) latest = task.updatedAt
		}
	}
	return `${count}:${latest}`
}

/**
 * Card fields as the board keeps them: a description becomes `hasDescription`, so the
 * board never holds text that can go stale (the open card keeps its own).
 */
export const withoutDescription = (fields) => {
	// Always a copy: callers add to it, and the fields they were given go to the server as they are.
	if (!('description' in fields)) return { ...fields }
	const { description, ...rest } = fields
	return { ...rest, hasDescription: Boolean(descriptionText(description)) }
}
