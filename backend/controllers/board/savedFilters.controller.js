import SavedFilter from '../../models/savedFilter.model.js'
import { ensureBoardAccess } from '../../services/boardAccess.service.js'

// Saved card filters: a person's own named filters on a board, on every device.

export const MAX_SAVED_FILTERS = 20
// A fixed sentence, so the web app can translate it.
export const savedFilterLimitMessage = `You can save up to ${MAX_SAVED_FILTERS} filters on a board`

const boardFor = async (req, res) => {
	const { board, allowed } = await ensureBoardAccess(req.user._id, req.params.id)
	if (!board || !allowed) {
		res.status(404).json({ message: 'Board not found' })
		return null
	}
	return board
}

const shape = (saved) => ({ _id: saved._id, name: saved.name, filter: saved.filter, createdAt: saved.createdAt })

/** GET /boards/:id/saved-filters: mine on this board, oldest first. */
export const getSavedFilters = async (req, res) => {
	try {
		const board = await boardFor(req, res)
		if (!board) return undefined
		const saved = await SavedFilter.find({ user: req.user._id, board: board._id }).sort({ createdAt: 1 }).lean()
		return res.status(200).json(saved.map(shape))
	} catch (error) {
		console.error('Saved filters fetch failed:', error)
		return res.status(500).json({ message: 'Could not load your saved filters' })
	}
}

/** POST /boards/:id/saved-filters { name, filter }: a name already used is replaced. */
export const saveFilter = async (req, res) => {
	try {
		const board = await boardFor(req, res)
		if (!board) return undefined
		const { name, filter } = req.body
		const mine = await SavedFilter.find({ user: req.user._id, board: board._id })
		const sameName = mine.find((saved) => saved.name.toLocaleLowerCase() === name.toLocaleLowerCase())
		if (sameName) {
			sameName.filter = filter
			sameName.name = name
			await sameName.save()
			return res.status(200).json(shape(sameName))
		}
		if (mine.length >= MAX_SAVED_FILTERS) {
			return res.status(400).json({ message: savedFilterLimitMessage })
		}
		const saved = await SavedFilter.create({ user: req.user._id, board: board._id, name, filter })
		return res.status(201).json(shape(saved))
	} catch (error) {
		console.error('Saving a filter failed:', error)
		return res.status(500).json({ message: 'Could not save the filter' })
	}
}

/** DELETE /boards/:id/saved-filters/:filterId */
export const deleteSavedFilter = async (req, res) => {
	try {
		const board = await boardFor(req, res)
		if (!board) return undefined
		const { deletedCount } = await SavedFilter.deleteOne({ _id: req.params.filterId, user: req.user._id, board: board._id })
		if (!deletedCount) return res.status(404).json({ message: 'Filter not found' })
		return res.status(200).json({ message: 'Filter deleted' })
	} catch (error) {
		console.error('Deleting a filter failed:', error)
		return res.status(500).json({ message: 'Could not delete the filter' })
	}
}
