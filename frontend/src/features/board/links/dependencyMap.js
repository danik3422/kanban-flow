import { blockersOf, cardIndex } from '../model/cardLinks.js'

// The board's links drawn as a map: each chain of "waits for" runs left to right, a card
// sitting one step after the last card it waits for. Separate chains are stacked. Only
// cards with at least one link are on the map.

const idOf = (value) => String(value?._id || value || '')

/** A card that holds at least this many open cards (directly or down the chain) is a bottleneck. */
export const BOTTLENECK_AT = 2

/**
 * { nodes, edges, chains, longest, waiting }:
 * - nodes: { id, task, column, finished, blocked, layer, row, holds } (holds: open cards
 *   that wait for it, directly or further down the chain, while it is open)
 * - edges: { from, to, open } from the card waited for to the card waiting
 * - chains: groups of linked cards, the busiest first; longest: most steps in a chain
 * - waiting: open cards still waiting for an open card
 */
export const dependencyMap = (columns) => {
	const index = cardIndex(columns)
	const edges = []
	const linked = new Set()
	for (const [id, entry] of index) {
		for (const blocker of blockersOf(entry.task, index)) {
			const from = idOf(blocker.task)
			edges.push({ from, to: id, open: !blocker.finished })
			linked.add(from)
			linked.add(id)
		}
	}
	const after = new Map([...linked].map((id) => [id, []]))
	const before = new Map([...linked].map((id) => [id, []]))
	for (const edge of edges) {
		after.get(edge.from).push(edge.to)
		before.get(edge.to).push(edge.from)
	}

	// Layer: one more than the deepest card it waits for. The server refuses circles;
	// a guard keeps a bad record from looping here.
	const layer = new Map()
	const layerOf = (id, depth = 0) => {
		if (layer.has(id)) return layer.get(id)
		if (depth > linked.size) return 0
		const value = before.get(id).length ? Math.max(...before.get(id).map((parent) => layerOf(parent, depth + 1))) + 1 : 0
		layer.set(id, value)
		return value
	}
	for (const id of linked) layerOf(id)

	// Chains: cards joined by any link, either way.
	const chainOf = new Map()
	const chains = []
	for (const start of linked) {
		if (chainOf.has(start)) continue
		const members = []
		const queue = [start]
		chainOf.set(start, chains.length)
		while (queue.length) {
			const current = queue.shift()
			members.push(current)
			for (const next of [...after.get(current), ...before.get(current)]) {
				if (!chainOf.has(next)) {
					chainOf.set(next, chains.length)
					queue.push(next)
				}
			}
		}
		chains.push(members)
	}

	const isOpen = (id) => !index.get(id).finished
	// Open cards further down the chain from an open card.
	const holdsOf = (id) => {
		if (!isOpen(id)) return 0
		const seen = new Set()
		const queue = [...after.get(id)]
		while (queue.length) {
			const current = queue.shift()
			if (seen.has(current)) continue
			seen.add(current)
			queue.push(...after.get(current))
		}
		return [...seen].filter(isOpen).length
	}

	// Rows: chains stacked; inside a chain each layer lists its cards, ordered by the
	// rows of the cards they wait for so lines cross less.
	const nodes = []
	const rowOf = new Map()
	const sizes = chains.map((members) => members.length)
	const ordered = chains.map((members, position) => ({ members, position })).sort((left, right) => sizes[right.position] - sizes[left.position])
	let top = 0
	for (const { members } of ordered) {
		const layers = new Map()
		for (const id of members) {
			const key = layer.get(id)
			if (!layers.has(key)) layers.set(key, [])
			layers.get(key).push(id)
		}
		let height = 0
		for (const key of [...layers.keys()].sort((left, right) => left - right)) {
			const list = layers.get(key)
			const weight = (id) => {
				const parents = before.get(id).filter((parent) => rowOf.has(parent))
				return parents.length ? parents.reduce((sum, parent) => sum + rowOf.get(parent), 0) / parents.length : top
			}
			list.sort((left, right) => weight(left) - weight(right) || index.get(left).task.title.localeCompare(index.get(right).task.title))
			list.forEach((id, offset) => rowOf.set(id, top + offset))
			height = Math.max(height, list.length)
		}
		for (const id of members) {
			const entry = index.get(id)
			nodes.push({
				id,
				task: entry.task,
				column: entry.column,
				finished: entry.finished,
				blocked: !entry.finished && before.get(id).some(isOpen),
				layer: layer.get(id),
				row: rowOf.get(id),
				holds: holdsOf(id),
				waitsFor: before.get(id),
				blocks: after.get(id),
			})
		}
		top += height
	}

	const longest = linked.size ? Math.max(...[...layer.values()]) + 1 : 0
	return {
		nodes,
		edges,
		chains: ordered.map(({ members }) => members),
		longest,
		rows: top,
		layers: longest,
		waiting: nodes.filter((node) => node.blocked).length,
	}
}

/** The cards linked to one, either way along the chain, for highlighting its path. */
export const pathOf = (id, map) => {
	const byId = new Map(map.nodes.map((node) => [node.id, node]))
	const seen = new Set([id])
	for (const direction of ['waitsFor', 'blocks']) {
		const queue = [...(byId.get(id)?.[direction] || [])]
		while (queue.length) {
			const current = queue.shift()
			if (seen.has(current)) continue
			seen.add(current)
			queue.push(...(byId.get(current)?.[direction] || []))
		}
	}
	return seen
}
