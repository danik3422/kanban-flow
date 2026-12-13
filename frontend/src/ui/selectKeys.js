/**
 * Type-ahead for the app's Select: the next option whose label starts with what was
 * typed, searching after the current one and wrapping. Repeating one letter cycles
 * through the options that start with it, as system lists do. -1 when nothing matches.
 */
export const typeaheadIndex = (labels, query, current = -1) => {
	const text = String(query || '').toLocaleLowerCase()
	if (!text || !labels.length) return -1
	const repeated = text.length > 1 && [...text].every((char) => char === text[0])
	const needle = repeated ? text[0] : text
	const start = repeated || text.length === 1 ? current + 1 : Math.max(current, 0)
	for (let step = 0; step < labels.length; step++) {
		const index = (start + step) % labels.length
		if (String(labels[index] ?? '').toLocaleLowerCase().trimStart().startsWith(needle)) return index
	}
	return -1
}

/** Where a key moves the highlight in a list of `count` options; null for other keys. */
export const movedIndex = (key, current, count, page = 8) => {
	if (!count) return null
	const last = count - 1
	switch (key) {
		case 'ArrowDown': return current < 0 ? 0 : Math.min(last, current + 1)
		case 'ArrowUp': return current < 0 ? last : Math.max(0, current - 1)
		case 'Home': return 0
		case 'End': return last
		case 'PageDown': return Math.min(last, Math.max(current, 0) + page)
		case 'PageUp': return Math.max(0, Math.max(current, 0) - page)
		default: return null
	}
}
