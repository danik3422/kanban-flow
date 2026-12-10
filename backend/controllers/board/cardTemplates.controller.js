import { getBoardWithRole, getCardAccess } from '../../services/boardAccess.service.js'

// Card templates: saved from a card, used from "Add a card" in any list of the board.
// They are read when the template menu opens, so they are not part of the board list.

export const MAX_CARD_TEMPLATES = 30
// A fixed sentence, so the web app can translate it.
export const cardTemplateLimitMessage = `A board can have up to ${MAX_CARD_TEMPLATES} card templates`
const MANAGER_ROLES = new Set(['owner', 'admin'])

/** GET /boards/:id/card-templates */
export const getCardTemplates = async (req, res) => {
	try {
		const access = await getBoardWithRole(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Board not found' })
		return res.status(200).json(access.board.cardTemplates)
	} catch (error) {
		console.error('Card templates fetch failed:', error)
		return res.status(500).json({ message: 'Could not load the templates' })
	}
}

/** POST /boards/:id/card-templates { taskId, name }: the card as it is now, without dates or people. */
export const createCardTemplate = async (req, res) => {
	try {
		const access = await getBoardWithRole(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Board not found' })
		const { board } = access
		const card = await getCardAccess(req.body.taskId, req.user._id)
		if (!card || card.board._id.toString() !== board._id.toString()) return res.status(404).json({ message: 'Task not found' })
		if (board.cardTemplates.length >= MAX_CARD_TEMPLATES) return res.status(400).json({ message: cardTemplateLimitMessage })
		const { task } = card
		board.cardTemplates.push({
			name: req.body.name,
			title: task.title,
			description: task.description || '',
			labels: task.labels || [],
			checklist: (task.checklist || []).map(({ text }) => ({ text })),
			priority: task.priority || 'none',
			estimateMinutes: task.estimateMinutes || 0,
			createdBy: req.user._id,
		})
		await board.save()
		return res.status(201).json(board.cardTemplates)
	} catch (error) {
		console.error('Card template creation failed:', error)
		return res.status(500).json({ message: 'Could not save the template' })
	}
}

/** DELETE /boards/:id/card-templates/:templateId: by whoever saved it, or a board admin. */
export const deleteCardTemplate = async (req, res) => {
	try {
		const access = await getBoardWithRole(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Board not found' })
		const { board, role } = access
		const template = board.cardTemplates.id(req.params.templateId)
		if (!template) return res.status(404).json({ message: 'Template not found' })
		if (!MANAGER_ROLES.has(role) && template.createdBy?.toString() !== req.user._id.toString()) {
			return res.status(403).json({ message: 'Only board admins can delete this template' })
		}
		template.deleteOne()
		await board.save()
		return res.status(200).json(board.cardTemplates)
	} catch (error) {
		console.error('Card template deletion failed:', error)
		return res.status(500).json({ message: 'Could not delete the template' })
	}
}
