import { checkDocument, deleteDocument, DOCUMENT_TYPES, extensionOf, openDocument, safeFileName, saveDocument } from '../../services/documentStorage.service.js'
import { deleteImage, saveImage } from '../../services/fileStorage.service.js'
import TaskActivity from '../../models/taskActivity.model.js'
import { getCardAccess } from '../../services/boardAccess.service.js'
import { emitTask } from '../../services/taskEvents.service.js'
import Task from '../../models/task.model.js'

// Card attachments: links, uploaded pictures and documents.

const MAX_ATTACHMENTS = 50

const addAttachmentRecord = async (access, userId, attachment) => {
	if (access.task.attachments.length >= MAX_ATTACHMENTS) {
		const error = new Error('A card can have up to 50 attachments')
		error.statusCode = 400
		throw error
	}
	access.task.attachments.push({ ...attachment, addedBy: userId })
	await access.task.save()
	await TaskActivity.create({ task: access.task._id, board: access.board._id, user: userId, type: 'attachment_added', message: attachment.name || attachment.url })
	return emitTask(access.board._id, access.task._id)
}

export const addLinkAttachment = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const task = await addAttachmentRecord(access, req.user._id, { kind: 'link', url: req.body.url, name: req.body.name || '' })
		return res.status(201).json(task)
	} catch (error) {
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Attachment failed:', error)
		return res.status(500).json({ message: 'Could not attach the link' })
	}
}

export const addImageAttachment = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const url = await saveImage({ dataUrl: req.body.image, folder: `cards/${access.task._id}`, maxBytes: 6 * 1024 * 1024 })
		const task = await addAttachmentRecord(access, req.user._id, { kind: 'image', url, name: req.body.name || '' })
		return res.status(201).json(task)
	} catch (error) {
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Image upload failed:', error)
		return res.status(500).json({ message: 'Could not upload the image' })
	}
}

/**
 * POST /tasks/:id/attachments/file: the document's bytes as the body, its name in the
 * X-File-Name header (URI-encoded). Only known document types pass, checked by their
 * first bytes as well as their extension.
 */
export const addFileAttachment = async (req, res) => {
	let key = null
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		let name = ''
		try {
			name = decodeURIComponent(String(req.get('x-file-name') || ''))
		} catch {
			return res.status(400).json({ message: 'The file name is not valid.' })
		}
		const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
		const { ext } = checkDocument(name, bytes)
		key = await saveDocument({ bytes, ext, folder: `cards/${access.task._id}` })
		const task = await addAttachmentRecord(access, req.user._id, { kind: 'file', key, size: bytes.length, name: safeFileName(name, ext) })
		key = null
		return res.status(201).json(task)
	} catch (error) {
		if (key) void deleteDocument(key)
		if (error.statusCode) return res.status(error.statusCode).json({ message: error.message })
		console.error('Document upload failed:', error)
		return res.status(500).json({ message: 'Could not attach the file' })
	}
}

/** RFC 6266 header: the name as plain ASCII for old clients and in full as UTF-8. */
const dispositionFor = (name) => {
	const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
	const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

/**
 * GET /tasks/:id/attachments/:attachmentId/file: a document, for people on the board.
 * Always a download, never shown inside the app: its own type, no sniffing, and a
 * sandbox in case a browser opens it anyway.
 */
export const downloadAttachment = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const attachment = access.task.attachments.id(req.params.attachmentId)
		if (!attachment || attachment.kind !== 'file' || !attachment.key) return res.status(404).json({ message: 'Attachment not found' })
		const type = DOCUMENT_TYPES[extensionOf(attachment.key)]
		if (!type) return res.status(404).json({ message: 'Attachment not found' })
		const stream = await openDocument(attachment.key)
		res.set({
			'Content-Type': type.mime,
			'Content-Disposition': dispositionFor(attachment.name || `document.${extensionOf(attachment.key)}`),
			'X-Content-Type-Options': 'nosniff',
			'Content-Security-Policy': "default-src 'none'; sandbox",
			'Cache-Control': 'private, no-store',
			...(attachment.size && { 'Content-Length': String(attachment.size) }),
		})
		stream.on('error', (error) => {
			console.error('Document download failed:', error?.message || error)
			res.destroy(error)
		})
		return stream.pipe(res)
	} catch (error) {
		if (error.statusCode === 404 || error.code === 'ENOENT') return res.status(404).json({ message: 'The file is no longer available' })
		console.error('Document download failed:', error)
		return res.status(500).json({ message: 'Could not download the file' })
	}
}

export const deleteAttachment = async (req, res) => {
	try {
		const access = await getCardAccess(req.params.id, req.user._id)
		if (!access) return res.status(404).json({ message: 'Task not found' })
		const attachment = access.task.attachments.id(req.params.attachmentId)
		if (!attachment) return res.status(404).json({ message: 'Attachment not found' })
		const own = attachment.addedBy?.toString() === req.user._id.toString()
		if (!own && !access.isManager) return res.status(403).json({ message: 'You can remove only what you attached' })
		const removed = attachment.kind === 'image' ? attachment.url : ''
		const removedKey = attachment.kind === 'file' ? attachment.key : ''
		// A picture shown as the cover goes from the cover too.
		if (removed && access.task.cover?.url === removed) access.task.cover = null
		attachment.deleteOne()
		await access.task.save()
		// The file goes too, unless a copied card still shows it.
		if (removed && !(await Task.exists({ 'attachments.url': removed }).setOptions({ withArchived: true }))) deleteImage(removed)
		if (removedKey && !(await Task.exists({ 'attachments.key': removedKey }).setOptions({ withArchived: true }))) deleteDocument(removedKey)
		const task = await emitTask(access.board._id, access.task._id)
		return res.status(200).json(task)
	} catch (error) {
		console.error('Attachment removal failed:', error)
		return res.status(500).json({ message: 'Could not remove the attachment' })
	}
}
